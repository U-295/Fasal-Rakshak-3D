# FasalRakshak-3D (Crop Doctor 3D)

**Interactive 3D Digital Twin Plant Diagnostics, Grounded ICAR/CIBRC RAG Assistant, Trilingual Voice-to-3D Navigation, and Regional KVK Outbreak Early-Warning Radar.**

FasalRakshak-3D transforms a single smartphone leaf photograph or webcam snapshot into a rotatable, high-resolution 3D botanical digital twin—complete with pinpoint lesion inspection, `Day 0 → Day 14` disease spread vs. treatment simulation, internal X-Ray vascular blockage telemetry, ICAR/CIBRC-grounded dosage guidance with a 24-hour hyperlocal rain washout guardrail, trilingual voice control (`English`, `ಕನ್ನಡ`, `हिंदी`), and district-level 3 km geofence outbreak radar.

---

## Core Capabilities

1. **Photo / Webcam to Interactive 3D Plant Twin**
   - Foreground segmentation via `rembg` (`u2netp`) with automatic border-sampled `cv2.grabCut` fallback, morphological closing (`25×25`), and largest-contour solid interior fill (`alpha = 255`, zero interior holes).
   - Smooth `1024×1024` depth heightfield combining an inward distance-transform botanical arch + central midrib ridge with Gaussian-blurred `Depth Anything V2` monocular depth, plus `Sobel`/`CLAHE` tangent-space `normal_map` and `vein_mask` rendered on a `160×160` Three.js / React Three Fiber mesh.
2. **Multi-Agent Botanical & Pathology Vision Pipeline**
   - **Pre-Analysis Telemetry:** OpenCV foliar color breakdown (`healthy_chlorophyll_pct`, `chlorosis_yellow_pct`, `necrosis_brown_pct`, `powdery_white_pct`), `leaf_aspect_ratio`, `venation_density`, candidate spot centroids, and optional local MobileNetV2 PlantVillage priors.
   - **Agent 1 — Botanical Taxonomist** (`meta-llama/llama-4-scout-17b-16e-instruct`): Identifies `plant_family`, `crop_name`, `scientific_name`, and leaf morphology traits.
   - **Agent 2 — Host-Specific Plant Pathologist** (`meta-llama/llama-4-scout-17b-16e-instruct`): Evaluates healthy chlorophyll status first (`is_healthy: true`, `lesions: []`) or pinpoints `1–5` host-specific `(u, v, radius, severity)` lesions.
   - **Agent 3 — Senior Agronomist Verifier** (`llama-3.3-70b-versatile`): Checks host–pathogen consistency and synthesizes structured `Where & What`, `Why It Happened`, and `How to Cure & Prune` guidance.
3. **3D Pinpoint Directional Arrows & Guided Camera `flyTo` Inspection**
   - Interactive 3D lesion pins anchored directly on the leaf surface; clicking any `Lesion #N` pill smoothly flies the camera to that lesion and opens its diagnostic breakdown.
4. **Interactive `Day 0 → Day 14` Spread vs. Recovery Simulator**
   - Play/Pause timeline scrubber comparing **Untreated** (expanding chlorotic halos & necrotic cores, up to `68%` affected tissue) vs. **Treated** (fungicide spore arrest & chlorophyll regeneration, receding to `4%` healed scar) with live `Affected Tissue %` and `Vascular Flow %` telemetry.
5. **Internal X-Ray Vascular Blockage Mode**
   - Transitions the leaf lamina into a deep scan teal silhouette highlighting the xylem/phloem `vein_mask` in glowing cyan-emerald (`#38F5B8`) with crimson-amber (`#FF3B24`) vascular occlusion nodes at lesion junctions.
6. **Confidence-Gated Clarification Loop (`< 80%` Confidence)**
   - Automatically locks chemical dosage recommendations when scan confidence is `< 80%`, presenting 2 localized field-clue questions to disambiguate look-alike symptoms (e.g., Nitrogen chlorosis vs. Early Blight) before unlocking verified dosages.
7. **Trilingual Voice-to-3D Assistant (`EN | ಕನ್ನಡ | हिंदी`)**
   - Floating hands-free / push-to-talk dock with live 5-bar `AudioContext` mic meter, RMS Voice Activity Detection (1.3s silence auto-stop + 7s max timeout), Groq `whisper-large-v3` transcription (with Web Speech API fallback), `llama-3.3-70b-versatile` command routing (`FLY_TO_LESION`, `SET_XRAY`, `SET_TIMELINE`, `SET_CAMERA_PRESET`, `EXPAND_SECTION`), and trilingual `speechSynthesis` TTS.
8. **Grounded ICAR / CIBRC RAG & 24-Hour Rain Washout Guardrail**
   - `Pinecone` (`1024`-dim `multilingual-e5-large`) vector search over 13 seeded ICAR/CIBRC protocols + custom `.pdf`/`.txt`/`.md` manual ingestion (`pypdf`), paired with live `Open-Meteo` 24-hour precipitation forecasts (`SAFE TO SPRAY` vs. `CAUTION` vs. `SPRAY WASHOUT WARNING`).
9. **District Outbreak Early-Warning Radar (KVK War Room)**
   - Haversine `3.0 km` geofence clustering across anonymized farm coordinates, rendering concentric `0–1 km` quarantine epicenters, `1–3 km` preventive buffers, live Open-Meteo downwind spore dispersion plumes (`4.5 km` live / `7.5 km` `+72h` projection), key-free dark OpenStreetMap + Esri Satellite Field View toggle, and automated Kannada/Hindi/English SMS/WhatsApp broadcasts.
10. **JWT Authentication, SQLite Scan History & Farmer PDF Reports**
    - `bcrypt` + `PyJWT` email/password login gate, SQLite persistence (`fasalrakshak.db` + `/uploads/{user_id}/{scan_id}/`) with one-click **Replay in 3D Twin**, and 1-page A4 simplified farmer-friendly PDF reports (`fpdf2` with Unicode Kannada/Hindi/English support).

---

## System Architecture

```text
+-----------------------------------------------------------------------------+
|                        Next.js 15 + React 19 Frontend                       |
|  AuthScreen -> 3D Twin Studio (R3F/Three.js) | ICAR RAG | KVK Radar | Hist  |
|  Zustand Store (usePlantStore)  +  Trilingual Voice Dock (VAD + TTS)        |
+--------------------------------------+--------------------------------------+
                                       | REST / JSON / FormData / Bearer JWT
                                       v
+-----------------------------------------------------------------------------+
|                         FastAPI Backend (Python)                            |
|                                                                             |
|  [Vision & 3D]  rembg + GrabCut -> Solid Alpha -> Depth Anything V2 + Sobel |
|                 3-Agent Groq Pipeline (Llama-4-Scout-17B -> Llama-3.3-70B)  |
|                                                                             |
|  [RAG & Rain]   Pinecone (multilingual-e5-large, 1024d) + Open-Meteo 24h    |
|  [Voice]        Groq whisper-large-v3 + Llama-3.3-70B Command Router        |
|  [War Room]     Haversine 3km Clustering + Open-Meteo Wind Plumes           |
|  [Persistence]  SQLAlchemy (SQLite) + /uploads PNGs + fpdf2 Farmer PDFs     |
+-----------------------------------------------------------------------------+
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 15 (Turbopack), React 19, TypeScript, Tailwind CSS v4, Zustand, Three.js, React Three Fiber, Drei, Leaflet, Lucide React |
| **Backend** | FastAPI, Uvicorn, Pydantic v2, SQLAlchemy (SQLite), PyJWT, bcrypt, fpdf2, pypdf, httpx |
| **Computer Vision** | OpenCV (`opencv-python-headless`), `rembg` (`u2netp`), `Depth Anything V2 Small`, MobileNetV2 PlantVillage prior (`transformers`, `torch`) |
| **AI & Vector Search** | Groq (`meta-llama/llama-4-scout-17b-16e-instruct`, `llama-3.3-70b-versatile`, `whisper-large-v3`), Pinecone (`multilingual-e5-large`) |
| **Geospatial & Weather** | Open-Meteo Forecast API (24h Rain Guardrail & 10m Wind Vectors), OpenStreetMap Tiles, Esri World Imagery |

---

## Project Structure

```text
nikhil-leafanalysis/
├── .gitignore
├── README.md
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   └── app/
│       ├── main.py                  # FastAPI app, CORS, SQLite init, static /uploads
│       ├── database.py              # SQLAlchemy SQLite engine & session
│       ├── api/routes/
│       │   ├── auth.py              # Register, login, /me
│       │   ├── health.py            # Health check
│       │   ├── history.py           # Scan history list, 3D replay, delete
│       │   ├── outbreak.py          # KVK radar, report, 3km cluster simulation
│       │   ├── rag.py               # Pinecone seed, PDF ingest, chat, 24h rain guardrail
│       │   ├── report.py            # Simplified farmer PDF generation
│       │   ├── scan.py              # /api/analyze-leaf & /api/diagnostics/clarify
│       │   └── voice.py             # Whisper transcribe & 3D voice command router
│       ├── data/
│       │   ├── icar_protocols.json  # 13 verified ICAR / CIBRC extension protocols
│       │   └── outbreak_reports.json# Pre-seeded Karnataka geospatial scan store
│       ├── models/
│       │   ├── db_models.py         # User & ScanRecord SQLAlchemy models
│       │   └── diagnostics.py       # Pydantic request/response schemas
│       └── services/
│           ├── auth_service.py      # bcrypt, PyJWT, demo user seeding
│           ├── diagnostics.py       # Telemetry, local prior, 3-agent Groq pipeline
│           ├── outbreak_service.py  # Haversine 3km clustering & wind spore plumes
│           ├── pdf_service.py       # Simplified EN/KN/HI A4 Farmer PDF builder
│           ├── rag_service.py       # Pinecone Inference + Groq RAG service
│           ├── reconstruction.py    # Solid mask, depth, normal & vein map extractor
│           ├── voice_agent.py       # Whisper STT & trilingual 3D command router
│           └── weather_service.py   # Open-Meteo 24h spray washout guardrail
└── frontend/
    ├── package.json
    └── src/
        ├── app/page.tsx             # Protected app shell & 3D Twin Studio layout
        ├── lib/i18n.ts              # EN / ಕನ್ನಡ / हिंदी UI strings
        ├── store/usePlantStore.ts   # Unified Zustand store
        └── components/
            ├── auth/AuthScreen.tsx
            ├── diagnostics/ConfidenceGateCard.tsx
            ├── history/ScanHistoryView.tsx
            ├── layout/FloatingNavbar.tsx
            ├── rag/IcarRagAssistant.tsx
            ├── studio/              # DiagnosticPanel, ScanLeafModal, StudioHudControls
            ├── three/               # BotanicalLeafMesh, CameraRig, LesionPins, StudioStage
            ├── voice/VoiceAssistantDock.tsx
            └── war-room/            # KvkWarRoom, KvkRadarMap
```

---

## Local Setup Instructions

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# macOS / Linux:
# source venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
# Edit backend/.env to add your GROQ_API_KEY and PINECONE_API_KEY (optional fallbacks work offline)

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Quick Demo Walkthrough

1. **Sign In:** Click **Instant Demo Farmer Login** (`farmer@fasalrakshak.in` / `farmer123`).
2. **3D Twin Studio:** Rotate the 3D leaf, click **Lesion #1 / #2 / #3** to fly the camera to each spot, press **Play** on the `Day 0 → Day 14` timeline, toggle **Untreated** vs. **Treated**, and enable **X-Ray Vascular View**.
3. **Confidence Gate:** Click **Test <80% Ambiguous Scan** in the diagnostic header, answer the 2 field clues, and click **Confirm & Lock Diagnosis** to unlock verified ICAR dosages.
4. **Voice-to-3D:** Expand the bottom-right **Voice Twin** dock and speak or tap *"Show X-Ray view"* / *"X-Ray ತೋರಿಸಿ"* / *"बीमारी कहाँ है?"*.
5. **ICAR RAG Assistant:** Switch to the **ICAR RAG Assistant** tab to inspect the live 24-hour Rain Washout Guardrail, seed Pinecone, upload custom ICAR PDFs, or ask dosage/PHI questions.
6. **KVK War Room:** Switch to **KVK War Room**, toggle **Radar Dark** vs. **Satellite Field View**, inspect **+72h Wind Spread Projection**, and click **Simulate 3 km Outbreak Trigger** to broadcast Kannada/Hindi/English alerts.
7. **Scan History & PDF:** Upload a leaf via **Scan Leaf**, export a **Download Simple PDF** report, and replay any past scan in **Scan History**.

---

## API Endpoints Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health and version check |
| `POST` | `/api/auth/register` | Register a new farmer/agronomist account |
| `POST` | `/api/auth/login` | Authenticate and receive JWT bearer token |
| `GET` | `/api/auth/me` | Validate token and fetch current user |
| `POST` | `/api/analyze-leaf` | Reconstruct 3D leaf maps & run 3-agent diagnostics |
| `POST` | `/api/diagnostics/clarify` | Refine `<80%` confidence diagnosis with field answers |
| `GET` | `/api/history` | List authenticated user's saved scans |
| `GET` | `/api/history/{scan_id}` | Fetch full 3D maps & lesions for 3D Twin replay |
| `DELETE` | `/api/history/{scan_id}` | Delete saved scan record and uploaded PNGs |
| `POST` | `/api/report/pdf` | Generate 1-page simplified EN/KN/HI Farmer PDF |
| `GET` | `/api/history/{scan_id}/pdf` | Download simplified PDF for a saved scan |
| `GET` | `/api/rag/status` | Pinecone index connection and vector count |
| `POST` | `/api/rag/seed` | Seed Pinecone with 13 ICAR/CIBRC protocols |
| `POST` | `/api/rag/ingest` | Upload and index custom `.pdf`/`.txt`/`.md` manuals |
| `POST` | `/api/rag/chat` | Grounded ICAR/CIBRC Q&A with 24h weather context |
| `GET` | `/api/weather/spray-guardrail` | 24-hour Open-Meteo spray washout guardrail |
| `POST` | `/api/voice/transcribe` | Groq `whisper-large-v3` trilingual transcription |
| `POST` | `/api/voice/command` | Trilingual Voice-to-3D & RAG command router |
| `GET` | `/api/outbreak/radar` | Anonymized pins, 3 km clusters, and wind plumes |
| `POST` | `/api/outbreak/report` | Log anonymized scan and recompute 3 km clusters |
| `POST` | `/api/outbreak/simulate-cluster` | Inject 3 neighbor scans within 2.2 km for testing |
