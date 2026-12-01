from __future__ import annotations

import hashlib
import io
import json
import math
import os
import re
import time
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from groq import Groq
from pinecone import Pinecone, ServerlessSpec
from pypdf import PdfReader

load_dotenv()

DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "icar_protocols.json"
PINECONE_NAMESPACE = "icar-cibrc-v1"
EMBED_MODEL = "multilingual-e5-large"
EMBED_DIM = 1024

_LOCAL_CUSTOM_CHUNKS: list[dict[str, Any]] = []
_LOCAL_SEEDED = True


def _load_seed_protocols() -> list[dict[str, Any]]:
    if not DATA_PATH.exists():
        return []
    with DATA_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def _protocol_to_text(rec: dict[str, Any]) -> str:
    return (
        f"Crop: {rec.get('crop', '')}\n"
        f"Pathogen: {rec.get('pathogen', '')} ({rec.get('scientific_name', '')})\n"
        f"Category: {rec.get('category', '')}\n"
        f"CIBRC Chemical: {rec.get('cibrc_chemical', '')}\n"
        f"Dilution: {rec.get('dilution_ml_per_liter', '')}\n"
        f"Spray Volume: {rec.get('spray_volume_liters_per_acre', '')}\n"
        f"PHI Safety Days: {rec.get('phi_days', 0)} days\n"
        f"Rain Fastness: {rec.get('rain_fastness_hours', 4)} hours\n"
        f"Organic Alternative: {rec.get('organic_alternative', '')}\n"
        f"Pruning & Cultural Notes: {rec.get('pruning_and_cultural_notes', '')}\n"
        f"Source: {rec.get('source_citation', '')}"
    )


def _deterministic_local_embedding(text: str, dim: int = EMBED_DIM) -> list[float]:
    """Deterministic 1024-dim fallback embedding when Pinecone inference is unavailable."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    if not tokens:
        vec[0] = 1.0
        return vec
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] % 2 == 0) else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


def _embed_texts(texts: list[str], input_type: str = "passage") -> list[list[float]]:
    """Generate 1024-dim embeddings via Pinecone's built-in multilingual-e5-large model."""
    if not texts:
        return []

    api_key = os.getenv("PINECONE_API_KEY", "").strip()
    if api_key:
        try:
            pc = Pinecone(api_key=api_key)
            res = pc.inference.embed(
                model=EMBED_MODEL,
                inputs=texts,
                parameters={"input_type": input_type, "truncate": "END"},
            )
            vectors: list[list[float]] = []
            for item in res:
                vals = item["values"] if isinstance(item, dict) else getattr(item, "values", None)
                if vals is not None:
                    vectors.append(list(vals))
            if len(vectors) == len(texts):
                return vectors
        except Exception:
            pass

    return [_deterministic_local_embedding(t, EMBED_DIM) for t in texts]


def _get_pinecone_index(recreate_if_dim_mismatch: bool = False):
    """Return (Pinecone index handle, index_name) or (None, index_name) if unconfigured."""
    api_key = os.getenv("PINECONE_API_KEY", "").strip()
    index_name = os.getenv("PINECONE_INDEX_NAME", "fasalrakshak-icar").strip() or "fasalrakshak-icar"
    if not api_key:
        return None, index_name

    pc = Pinecone(api_key=api_key)
    cloud = os.getenv("PINECONE_CLOUD", "aws").strip() or "aws"
    region = os.getenv("PINECONE_REGION", "us-east-1").strip() or "us-east-1"

    existing = [idx.name for idx in pc.list_indexes()]
    if index_name in existing and recreate_if_dim_mismatch:
        desc = pc.describe_index(index_name)
        current_dim = int(
            desc.get("dimension", 0) if isinstance(desc, dict) else getattr(desc, "dimension", 0)
        )
        if current_dim != EMBED_DIM:
            pc.delete_index(index_name)
            for _ in range(15):
                time.sleep(1)
                if index_name not in [idx.name for idx in pc.list_indexes()]:
                    break
            existing = [idx.name for idx in pc.list_indexes()]

    if index_name not in existing:
        pc.create_index(
            name=index_name,
            dimension=EMBED_DIM,
            metric="cosine",
            spec=ServerlessSpec(cloud=cloud, region=region),
        )
    return pc.Index(index_name), index_name


def get_rag_status() -> dict[str, Any]:
    index_name = os.getenv("PINECONE_INDEX_NAME", "fasalrakshak-icar").strip() or "fasalrakshak-icar"
    api_key = os.getenv("PINECONE_API_KEY", "").strip()
    seed_count = len(_load_seed_protocols()) + len(_LOCAL_CUSTOM_CHUNKS)

    if not api_key:
        return {
            "index_name": index_name,
            "pinecone_configured": False,
            "connected": False,
            "vector_count": seed_count,
            "seeded": _LOCAL_SEEDED,
            "namespace": PINECONE_NAMESPACE,
            "rag_mode": "local_fallback",
        }

    try:
        index, resolved_name = _get_pinecone_index(recreate_if_dim_mismatch=False)
        stats = index.describe_index_stats()
        ns_stats = (stats.get("namespaces") or {}).get(PINECONE_NAMESPACE, {})
        vec_count = int(ns_stats.get("vector_count", stats.get("total_vector_count", 0)))
        return {
            "index_name": resolved_name,
            "pinecone_configured": True,
            "connected": True,
            "vector_count": vec_count,
            "seeded": vec_count > 0,
            "namespace": PINECONE_NAMESPACE,
            "rag_mode": "pinecone",
        }
    except Exception as exc:
        return {
            "index_name": index_name,
            "pinecone_configured": True,
            "connected": False,
            "vector_count": seed_count,
            "seeded": True,
            "namespace": PINECONE_NAMESPACE,
            "rag_mode": "local_fallback",
            "error": str(exc),
        }


def seed_icar_protocols() -> dict[str, Any]:
    global _LOCAL_SEEDED
    protocols = _load_seed_protocols()
    _LOCAL_SEEDED = True

    index, index_name = _get_pinecone_index(recreate_if_dim_mismatch=True)
    if index is None:
        return {
            "status": "seeded_local_fallback",
            "index_name": index_name,
            "namespace": PINECONE_NAMESPACE,
            "upserted_count": len(protocols),
            "rag_mode": "local_fallback",
        }

    texts = [_protocol_to_text(rec) for rec in protocols]
    embeddings = _embed_texts(texts, input_type="passage")

    vectors = []
    for rec, text, embedding in zip(protocols, texts, embeddings):
        vectors.append(
            {
                "id": rec["id"],
                "values": embedding,
                "metadata": {
                    "text": text,
                    "crop": rec.get("crop", ""),
                    "pathogen": rec.get("pathogen", ""),
                    "scientific_name": rec.get("scientific_name", ""),
                    "category": rec.get("category", ""),
                    "cibrc_chemical": rec.get("cibrc_chemical", ""),
                    "dilution_ml_per_liter": rec.get("dilution_ml_per_liter", ""),
                    "spray_volume_liters_per_acre": rec.get("spray_volume_liters_per_acre", ""),
                    "phi_days": int(rec.get("phi_days", 0)),
                    "organic_alternative": rec.get("organic_alternative", ""),
                    "rain_fastness_hours": int(rec.get("rain_fastness_hours", 4)),
                    "source_citation": rec.get("source_citation", ""),
                },
            }
        )

    if vectors:
        index.upsert(vectors=vectors, namespace=PINECONE_NAMESPACE)

    return {
        "status": "seeded_pinecone",
        "index_name": index_name,
        "namespace": PINECONE_NAMESPACE,
        "upserted_count": len(vectors),
        "rag_mode": "pinecone",
    }


def _chunk_text(text: str, chunk_size: int = 600, overlap: int = 100) -> list[str]:
    clean = re.sub(r"\s+", " ", text).strip()
    if not clean:
        return []
    chunks: list[str] = []
    start = 0
    while start < len(clean):
        end = min(len(clean), start + chunk_size)
        chunks.append(clean[start:end])
        if end >= len(clean):
            break
        start += max(1, chunk_size - overlap)
    return chunks


def ingest_custom_document(filename: str, file_bytes: bytes) -> dict[str, Any]:
    lower_name = filename.lower()
    extracted_text = ""

    if lower_name.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(file_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        extracted_text = "\n".join(pages)
    else:
        extracted_text = file_bytes.decode("utf-8", errors="ignore")

    chunks = _chunk_text(extracted_text, chunk_size=600, overlap=100)
    if not chunks:
        return {
            "status": "empty_document",
            "filename": filename,
            "chunks_indexed": 0,
            "rag_mode": "local_fallback",
        }

    slug = re.sub(r"[^a-z0-9]+", "-", filename.lower()).strip("-")[:40] or "manual"
    index, index_name = _get_pinecone_index(recreate_if_dim_mismatch=False)

    if index is None:
        for idx, chunk in enumerate(chunks):
            _LOCAL_CUSTOM_CHUNKS.append(
                {
                    "id": f"custom-{slug}-{idx}",
                    "text": chunk,
                    "crop": "Custom ICAR/KVK Manual",
                    "pathogen": filename,
                    "source_citation": f"Uploaded Manual: {filename} (Chunk {idx + 1})",
                }
            )
        return {
            "status": "indexed_local_fallback",
            "filename": filename,
            "index_name": index_name,
            "chunks_indexed": len(chunks),
            "rag_mode": "local_fallback",
        }

    embeddings = _embed_texts(chunks, input_type="passage")
    vectors = []
    for idx, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
        vectors.append(
            {
                "id": f"custom-{slug}-{idx}",
                "values": embedding,
                "metadata": {
                    "text": chunk,
                    "crop": "Custom ICAR/KVK Manual",
                    "pathogen": filename,
                    "scientific_name": "",
                    "source_citation": f"Uploaded Manual: {filename} (Chunk {idx + 1})",
                },
            }
        )

    for start in range(0, len(vectors), 50):
        index.upsert(vectors=vectors[start : start + 50], namespace=PINECONE_NAMESPACE)

    return {
        "status": "indexed_pinecone",
        "filename": filename,
        "index_name": index_name,
        "chunks_indexed": len(vectors),
        "rag_mode": "pinecone",
    }


def _local_retrieve(
    question: str,
    crop: str | None,
    pathogen: str | None,
    top_k: int = 4,
) -> list[dict[str, Any]]:
    protocols = _load_seed_protocols()
    query_tokens = set(re.findall(r"[a-z0-9]+", f"{question} {crop or ''} {pathogen or ''}".lower()))

    scored: list[tuple[float, dict[str, Any]]] = []
    for rec in protocols:
        text = _protocol_to_text(rec)
        doc_tokens = set(re.findall(r"[a-z0-9]+", text.lower()))
        overlap = len(query_tokens & doc_tokens)
        bonus = 0.0
        if crop and any(w in rec.get("crop", "").lower() for w in crop.lower().split() if len(w) > 2):
            bonus += 3.5
        if pathogen and any(
            w in f"{rec.get('pathogen', '')} {rec.get('scientific_name', '')}".lower()
            for w in pathogen.lower().split()
            if len(w) > 2
        ):
            bonus += 5.5
        raw_score = overlap * 0.45 + bonus
        norm_score = min(0.99, round(0.42 + raw_score * 0.06, 3))
        scored.append(
            (
                raw_score,
                {
                    "id": rec["id"],
                    "score": norm_score,
                    "metadata": {**rec, "text": text},
                },
            )
        )

    for custom in _LOCAL_CUSTOM_CHUNKS:
        doc_tokens = set(re.findall(r"[a-z0-9]+", custom["text"].lower()))
        overlap = len(query_tokens & doc_tokens)
        raw_score = overlap * 0.5
        scored.append(
            (
                raw_score,
                {
                    "id": custom["id"],
                    "score": min(0.96, round(0.4 + raw_score * 0.06, 3)),
                    "metadata": custom,
                },
            )
        )

    scored.sort(key=lambda item: item[0], reverse=True)
    return [item[1] for item in scored[:top_k]]


def _extract_dosage_card(matches: list[dict[str, Any]]) -> dict[str, Any] | None:
    for m in matches:
        meta = m.get("metadata") or {}
        if meta.get("cibrc_chemical") and meta.get("dilution_ml_per_liter"):
            return {
                "chemical": meta["cibrc_chemical"],
                "dilution_ml_per_liter": meta["dilution_ml_per_liter"],
                "spray_volume_liters_per_acre": meta.get("spray_volume_liters_per_acre", "200 L/acre"),
                "phi_days": int(meta.get("phi_days", 7)),
                "organic_alternative": meta.get("organic_alternative", ""),
                "rain_fastness_hours": int(meta.get("rain_fastness_hours", 4)),
            }
    return None


def _build_fallback_answer(
    question: str,
    matches: list[dict[str, Any]],
    dosage_card: dict[str, Any] | None,
    weather_context: dict[str, Any] | None,
    language: str,
) -> str:
    top_meta = matches[0].get("metadata", {}) if matches else {}
    crop_name = top_meta.get("crop", "Crop Specimen")
    pathogen_name = top_meta.get("pathogen", "Foliar Disease")
    sci_name = top_meta.get("scientific_name", "")
    pruning = top_meta.get("pruning_and_cultural_notes", "")
    citation = top_meta.get("source_citation", "ICAR / CIBRC Extension Protocol")

    weather_line = ""
    if weather_context:
        risk = weather_context.get("risk_level", "SAFE")
        adv = weather_context.get("advisory_message", "")
        weather_line = f"\n\n**24h Hyperlocal Spray Guardrail ({risk}):** {adv}"

    if language == "kn":
        header = f"**ICAR / CIBRC ಮಾರ್ಗದರ್ಶಿ — {crop_name} ({pathogen_name})**"
    elif language == "hi":
        header = f"**ICAR / CIBRC परामर्श — {crop_name} ({pathogen_name})**"
    else:
        header = f"**ICAR / CIBRC Grounded Guidance — {crop_name} · {pathogen_name}**"

    if dosage_card:
        body = (
            f"\n- **Verified Chemical:** {dosage_card['chemical']}"
            f"\n- **Dilution:** {dosage_card['dilution_ml_per_liter']}"
            f"\n- **Spray Volume:** {dosage_card['spray_volume_liters_per_acre']}"
            f"\n- **PHI Safety Interval:** {dosage_card['phi_days']} days before harvest (Rain-fastness: {dosage_card['rain_fastness_hours']}h)"
            f"\n- **Organic Alternative:** {dosage_card['organic_alternative']}"
        )
        if pruning:
            body += f"\n- **Pruning & Cultural Practice:** {pruning}"
        body += f"\n- **Reference:** {citation}"
    else:
        body = f"\n{top_meta.get('text', 'Consult your local KVK officer for verified crop-specific dosage.')}"

    return f"{header} {f'({sci_name})' if sci_name else ''}{body}{weather_line}"


def _build_crop_metadata_filter(crop: str | None) -> dict[str, Any] | None:
    """
    Build a Pinecone metadata filter on the `crop` field using canonical crop labels
    present in the ICAR/CIBRC index plus the raw crop label itself.
    """
    if not crop:
        return None
    raw_tokens = [
        t for t in re.findall(r"[a-z0-9]+", crop.lower()) if len(t) >= 3 and t not in {"leaf", "plant", "crop"}
    ]
    if not raw_tokens:
        return None

    candidate_crops: list[str] = []
    seen: set[str] = set()
    for rec in _load_seed_protocols():
        rec_crop = str(rec.get("crop", "")).strip()
        if not rec_crop or rec_crop in seen:
            continue
        rec_lower = rec_crop.lower()
        if any(tok in rec_lower for tok in raw_tokens):
            seen.add(rec_crop)
            candidate_crops.append(rec_crop)

    if crop.strip() and crop.strip() not in seen:
        candidate_crops.append(crop.strip())

    if not candidate_crops:
        return None
    return {"crop": {"$in": candidate_crops}}


def _query_pinecone_with_optional_crop_filter(
    query_text: str,
    crop: str | None = None,
    top_k: int = 4,
) -> tuple[list[dict[str, Any]], str]:
    """
    Query Pinecone index with crop metadata filtering when available, falling back
    to unfiltered semantic search if the filtered query yields zero matches.
    """
    try:
        index, _ = _get_pinecone_index(recreate_if_dim_mismatch=False)
        if index is None:
            return [], "local_fallback"

        q_vec = _embed_texts([query_text], input_type="query")[0]
        crop_filter = _build_crop_metadata_filter(crop)
        raw_matches = []

        if crop_filter is not None:
            try:
                res = index.query(
                    vector=q_vec,
                    top_k=top_k,
                    include_metadata=True,
                    namespace=PINECONE_NAMESPACE,
                    filter=crop_filter,
                )
                raw_matches = res.get("matches", []) if isinstance(res, dict) else getattr(res, "matches", [])
            except Exception:
                raw_matches = []

        if not raw_matches:
            res = index.query(
                vector=q_vec,
                top_k=top_k,
                include_metadata=True,
                namespace=PINECONE_NAMESPACE,
            )
            raw_matches = res.get("matches", []) if isinstance(res, dict) else getattr(res, "matches", [])

        if raw_matches:
            matches: list[dict[str, Any]] = []
            for m in raw_matches:
                m_id = m["id"] if isinstance(m, dict) else m.id
                m_score = m["score"] if isinstance(m, dict) else m.score
                m_meta = m["metadata"] if isinstance(m, dict) else m.metadata
                matches.append({"id": m_id, "score": round(float(m_score), 3), "metadata": m_meta or {}})
            return matches, "pinecone"
    except Exception:
        pass

    return [], "local_fallback"


def query_icar_assistant(
    question: str,
    crop: str | None = None,
    pathogen: str | None = None,
    language: str = "en",
    weather_context: dict[str, Any] | None = None,
) -> dict[str, Any]:
    query_text = f"Crop: {crop or 'General'} | Pathogen: {pathogen or 'General'} | Question: {question}"
    matches, rag_mode = _query_pinecone_with_optional_crop_filter(
        query_text=query_text,
        crop=crop,
        top_k=4,
    )

    if not matches:
        matches = _local_retrieve(question, crop, pathogen, top_k=4)
        rag_mode = "local_fallback"

    dosage_card = _extract_dosage_card(matches)
    citations = [
        {
            "id": m["id"],
            "source_citation": (m.get("metadata") or {}).get("source_citation", "ICAR / CIBRC Manual"),
            "crop": (m.get("metadata") or {}).get("crop", "General"),
            "pathogen": (m.get("metadata") or {}).get("pathogen", "Protocol"),
            "score": m.get("score", 0.0),
        }
        for m in matches
    ]

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    answer = ""
    if groq_key:
        try:
            lang_name = {"en": "English", "kn": "Kannada", "hi": "Hindi"}.get(language.lower(), "English")
            context_blocks = "\n\n---\n\n".join(
                f"[{c['id']}] {m.get('metadata', {}).get('text', '')}"
                for c, m in zip(citations, matches)
            )
            weather_str = json.dumps(weather_context, ensure_ascii=False) if weather_context else "Not provided"
            system_prompt = (
                f"You are FasalRakshak-3D's ICAR-certified Agronomist Assistant. "
                f"Respond strictly in {lang_name}. "
                f"STRICT GROUNDING RULE: Only cite chemical names, ml/L dilutions, L/acre spray volumes, "
                f"and PHI safety days that explicitly appear in the retrieved ICAR/CIBRC chunks. "
                f"Never invent or extrapolate unverified dosages. "
                f"If 24-hour weather context shows high rain risk or DO_NOT_SPRAY, explicitly warn the farmer "
                f"against foliar washout."
            )
            user_prompt = (
                f"Active Specimen Context: Crop={crop or 'Unknown'}, Pathogen={pathogen or 'Unknown'}\n"
                f"24h Hyperlocal Weather Context: {weather_str}\n\n"
                f"Retrieved ICAR / CIBRC Chunks:\n{context_blocks}\n\n"
                f"Farmer Question: {question}"
            )
            groq_client = Groq(api_key=groq_key)
            resp = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                temperature=0.1,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            )
            answer = (resp.choices[0].message.content or "").strip()
        except Exception:
            answer = ""

    if not answer:
        answer = _build_fallback_answer(question, matches, dosage_card, weather_context, language)

    return {
        "answer": answer,
        "citations": citations,
        "dosage_card": dosage_card,
        "rag_mode": rag_mode,
    }


def retrieve_and_synthesize_leaf_action(
    leaf_type: str,
    local_name: str,
    health_status: str,
    condition: str,
    language: str = "en",
) -> dict[str, Any]:
    """
    Query the Pinecone ICAR/CIBRC index using "{leaf_type} {condition}" (with crop metadata
    filtering when matching metadata exists in the index) and synthesize a grounded
    recommended_action with Groq.
    """
    clean_leaf = (leaf_type or "").strip()
    clean_cond = (condition or "None").strip()
    rag_query = f"{clean_leaf} {clean_cond}".strip()

    matches, rag_mode = _query_pinecone_with_optional_crop_filter(
        query_text=rag_query,
        crop=clean_leaf,
        top_k=4,
    )
    if not matches:
        matches = _local_retrieve(
            question=rag_query,
            crop=clean_leaf,
            pathogen=None if clean_cond.lower() in {"none", "healthy", ""} else clean_cond,
            top_k=4,
        )
        rag_mode = "local_fallback"

    is_healthy = health_status == "Healthy" or clean_cond.lower() in {"none", "healthy", ""}
    dosage_card = None if is_healthy else _extract_dosage_card(matches)
    citations = [
        {
            "id": m["id"],
            "source_citation": (m.get("metadata") or {}).get("source_citation", "ICAR / CIBRC Manual"),
            "crop": (m.get("metadata") or {}).get("crop", "General"),
            "pathogen": (m.get("metadata") or {}).get("pathogen", "Protocol"),
            "score": m.get("score", 0.0),
        }
        for m in matches
    ]

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    recommended_action = ""
    if groq_key:
        try:
            lang_name = {"en": "English", "kn": "Kannada", "hi": "Hindi"}.get(language.lower(), "English")
            context_blocks = "\n\n---\n\n".join(
                f"[{c['id']}] {m.get('metadata', {}).get('text', '')}"
                for c, m in zip(citations, matches)
            )
            system_prompt = (
                f"You are FasalRakshak-3D's ICAR-certified Agronomist. Respond strictly in {lang_name}. "
                "Synthesize a concise, practical 'recommended_action' (2 to 4 clear sentences) for the farmer "
                "strictly grounded in the retrieved ICAR/CIBRC guidelines.\n"
                "- If health_status is 'Healthy', confirm the crop appears healthy, advise against unnecessary "
                "chemical sprays, and suggest preventive scouting/sanitation.\n"
                "- If health_status is 'Diseased', include the verified treatment (exact chemical & dilution from context "
                "if available, plus organic alternative and pruning/cultural practice) without inventing unverified dosages."
            )
            user_prompt = (
                f"Detected Crop: {clean_leaf} ({local_name})\n"
                f"Health Status: {health_status}\n"
                f"Detected Condition: {clean_cond}\n"
                f"Pinecone Query Used: {rag_query}\n\n"
                f"Retrieved ICAR / CIBRC Guidelines:\n{context_blocks}"
            )
            groq_client = Groq(api_key=groq_key)
            resp = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                temperature=0.1,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            )
            recommended_action = (resp.choices[0].message.content or "").strip()
        except Exception:
            recommended_action = ""

    if not recommended_action:
        if is_healthy:
            top_notes = (matches[0].get("metadata") or {}).get("pruning_and_cultural_notes", "") if matches else ""
            if language == "hi":
                recommended_action = (
                    f"{clean_leaf} ({local_name}) की पत्ती स्वस्थ दिखती है और किसी रासायनिक छिड़काव की आवश्यकता नहीं है। "
                    "सुबह के समय नियमित निगरानी जारी रखें और संतुलित सिंचाई बनाए रखें।"
                )
            elif language == "kn":
                recommended_action = (
                    f"{clean_leaf} ({local_name}) ಎಲೆ ಆರೋಗ್ಯಕರವಾಗಿದ್ದು ಯಾವುದೇ ರಾಸಾಯನಿಕ ಸಿಂಪಡಣೆಯ ಅಗತ್ಯವಿಲ್ಲ. "
                    "ನಿಯಮಿತವಾಗಿ ಬೆಳಿಗ್ಗೆ ಹೊಲ ಪರಿಶೀಲನೆ ಮತ್ತು ಸಮತೋಲಿತ ನೀರಾವರಿ ಮುಂದುವರಿಸಿ."
                )
            else:
                recommended_action = (
                    f"{clean_leaf} ({local_name}) foliage appears healthy with no active pathogen detected; "
                    "no chemical spray is needed. Continue routine morning scouting and balanced irrigation."
                    + (f" Preventive note: {top_notes}" if top_notes else "")
                )
        elif dosage_card:
            top_meta = matches[0].get("metadata") or {}
            pruning = top_meta.get("pruning_and_cultural_notes", "")
            recommended_action = (
                f"For {clean_cond} in {clean_leaf} ({local_name}), apply {dosage_card['chemical']} at "
                f"{dosage_card['dilution_ml_per_liter']} ({dosage_card['spray_volume_liters_per_acre']}; "
                f"PHI: {dosage_card['phi_days']} days). "
                f"Organic option: {dosage_card['organic_alternative']}"
                + (f" Cultural care: {pruning}" if pruning else "")
            )
        else:
            top_text = (matches[0].get("metadata") or {}).get("text", "") if matches else ""
            recommended_action = (
                f"For {clean_cond} in {clean_leaf} ({local_name}): {top_text[:320]}"
                if top_text
                else f"Consult your local KVK agronomist for verified {clean_leaf} ({clean_cond}) management."
            )

    return {
        "recommended_action": recommended_action,
        "citations": citations,
        "dosage_card": dosage_card,
        "rag_mode": rag_mode,
    }
