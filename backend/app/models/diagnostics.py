from datetime import datetime, timezone
from typing import Any, Literal
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Health check response schema."""

    status: str = Field(default="ok", description="Service health status")
    service: str = Field(default="FasalRakshak-3D API", description="Service name")
    version: str = Field(default="0.2.0", description="API semantic version")
    phase: str = Field(default="phase-2-vision-reconstruction", description="Active build phase")
    timestamp: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat(),
        description="UTC ISO-8601 timestamp",
    )


class WhereWhatInfo(BaseModel):
    pathogen: str
    scientific_name: str
    anatomical_zone: str
    visual_symptoms: str


class WhyHappenedInfo(BaseModel):
    root_trigger: str
    environmental_conditions: str
    transmission_vector: str


class HowToCureInfo(BaseModel):
    organic_remedies: list[str]
    chemical_treatments: list[str]
    pruning_guidance: list[str]


class LesionItem(BaseModel):
    id: str
    label: str
    u: float = Field(ge=0.0, le=1.0)
    v: float = Field(ge=0.0, le=1.0)
    radius: float = Field(ge=0.02, le=0.25)
    severity: Literal["low", "moderate", "severe"]
    where_what: WhereWhatInfo
    why_happened: WhyHappenedInfo
    how_to_cure: HowToCureInfo


class ReconstructionMaps(BaseModel):
    albedo_rgba: str
    depth_map: str
    normal_map: str
    vein_mask: str


class ClarificationQuestion(BaseModel):
    id: str
    question: str
    options: list[str]


class AnalyzeLeafResponse(BaseModel):
    scan_id: str | None = None
    specimen_id: str
    plant_family: str = ""
    crop_name: str
    scientific_name: str
    morphology_notes: str = ""
    overall_diagnosis: str
    is_healthy: bool = False
    confidence: float = Field(ge=0.0, le=100.0)
    health_score: float = Field(ge=0.0, le=100.0)
    lesions: list[LesionItem]
    reconstruction: ReconstructionMaps | None = None
    requires_clarification: bool = False
    clarification_questions: list[ClarificationQuestion] = Field(default_factory=list)
    # Leaf Species Identification & Pinecone-Grounded Recommendation fields
    is_leaf: bool = True
    leaf_type: str = ""
    local_name: str = ""
    leaf_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    health_status: Literal["Healthy", "Diseased", "Unknown"] = "Healthy"
    condition: str = "None"
    condition_confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    recommended_action: str = ""
    rag_citations: list[dict[str, Any]] = Field(default_factory=list)
    rag_mode: str = "local_fallback"
    dosage_card: dict[str, Any] | None = None
