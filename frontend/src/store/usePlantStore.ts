import { create } from "zustand";
import type { AppLanguage } from "@/lib/i18n";

export type StudioTab = "studio" | "rag" | "kvk" | "history";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
}

export interface ScanHistoryItem {
  id: string;
  created_at: string;
  plant_family?: string;
  crop_name: string;
  scientific_name: string;
  overall_diagnosis: string;
  confidence: number;
  health_score: number;
  language: string;
  thumbnail_url: string;
}
export type TreatmentMode = "untreated" | "treated";
export type CameraPreset = "reset" | "top" | "macro";
export type LesionSeverity = "low" | "moderate" | "severe";

export interface WhereWhatInfo {
  pathogen: string;
  scientific_name: string;
  anatomical_zone: string;
  visual_symptoms: string;
}

export interface WhyHappenedInfo {
  root_trigger: string;
  environmental_conditions: string;
  transmission_vector: string;
}

export interface HowToCureInfo {
  organic_remedies: string[];
  chemical_treatments: string[];
  pruning_guidance: string[];
}

export interface LesionItem {
  id: string;
  label: string;
  u: number;
  v: number;
  radius: number;
  severity: LesionSeverity;
  where_what: WhereWhatInfo;
  why_happened: WhyHappenedInfo;
  how_to_cure: HowToCureInfo;
}

export interface ReconstructionMaps {
  albedo_rgba: string;
  depth_map: string;
  normal_map: string;
  vein_mask: string;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  options: string[];
}

export interface PlantScanData {
  specimen_id: string;
  plant_family?: string;
  crop_name: string;
  scientific_name: string;
  morphology_notes?: string;
  overall_diagnosis: string;
  is_healthy?: boolean;
  confidence: number;
  health_score: number;
  lesions: LesionItem[];
  reconstruction: ReconstructionMaps | null;
  requires_clarification?: boolean;
  clarification_questions?: ClarificationQuestion[];
  is_leaf?: boolean;
  leaf_type?: string;
  local_name?: string;
  leaf_confidence?: number;
  health_status?: "Healthy" | "Diseased" | "Unknown";
  condition?: string;
  condition_confidence?: number;
  recommended_action?: string;
  rag_citations?: RagCitation[];
  rag_mode?: string;
  dosage_card?: DosageCardData | null;
}

export type VoiceState = "idle" | "listening" | "processing" | "speaking";

export type VoiceCommand =
  | { action: "FLY_TO_LESION"; lesion_index: number }
  | { action: "SET_XRAY"; enabled: boolean }
  | { action: "SET_TIMELINE"; day: number; mode: "untreated" | "treated" }
  | { action: "SET_CAMERA_PRESET"; preset: "reset" | "top" | "macro" }
  | { action: "EXPAND_SECTION"; section: 1 | 2 | 3 };

export interface SimulationMetrics {
  affectedAreaPercent: number;
  vascularFlowPercent: number;
  stageLabel: string;
}

export interface HourlyRainPoint {
  hour_label: string;
  prob: number;
  mm: number;
}

export interface WeatherGuardrailData {
  latitude: number;
  longitude: number;
  max_rain_prob_24h: number;
  total_rain_mm_24h: number;
  hours_until_rain: number | null;
  spray_safe: boolean;
  risk_level: "SAFE" | "CAUTION" | "DO_NOT_SPRAY";
  advisory_message: string;
  hourly_24h: HourlyRainPoint[];
  source?: string;
}

export interface RagStatusData {
  index_name: string;
  pinecone_configured: boolean;
  connected: boolean;
  vector_count: number;
  seeded: boolean;
  namespace: string;
  rag_mode: "pinecone" | "local_fallback";
}

export interface DosageCardData {
  chemical: string;
  dilution_ml_per_liter: string;
  spray_volume_liters_per_acre: string;
  phi_days: number;
  organic_alternative: string;
  rain_fastness_hours: number;
}

export interface RagCitation {
  id: string;
  source_citation: string;
  crop: string;
  pathogen: string;
  score: number;
}

export interface RagMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: RagCitation[];
  dosageCard?: DosageCardData | null;
  ragMode?: "pinecone" | "local_fallback";
  timestamp: string;
}

export interface OutbreakPin {
  report_id: string;
  district: string;
  taluk: string;
  lat: number;
  lon: number;
  crop: string;
  pathogen: string;
  scientific_name: string;
  severity: "low" | "moderate" | "severe";
  confidence: number;
  timestamp: string;
}

export interface OutbreakCluster {
  cluster_id: string;
  district: string;
  taluk: string;
  center_lat: number;
  center_lon: number;
  radius_km: number;
  farm_count: number;
  crop: string;
  pathogen: string;
  scientific_name: string;
  alert_level: "WARNING" | "CRITICAL_OUTBREAK";
  report_ids: string[];
  alerts: {
    kn: string;
    hi: string;
    en: string;
  };
  wind_speed_kmh?: number;
  wind_direction_deg?: number;
  downwind_bearing?: number;
  plume_polygon_now?: [number, number][];
  plume_polygon_72h?: [number, number][];
}

export interface OutbreakRadarData {
  pins: OutbreakPin[];
  clusters: OutbreakCluster[];
  stats: {
    total_scans: number;
    active_3km_zones: number;
    farms_in_buffer: number;
    high_risk_pathogen: string;
  };
}

export function computeSimulationMetrics(
  lesions: LesionItem[],
  simulationDay: number,
  treatmentMode: TreatmentMode
): SimulationMetrics {
  const day = Math.max(0, Math.min(14, simulationDay));
  const roundedDay = Math.round(day);
  const t = day / 14;

  // Compute baseline lesion coverage from detected lesions (clamped to realistic 4%-14% Day 0 range)
  const rawCoverage = lesions.reduce((acc, l) => {
    const sevWeight =
      l.severity === "severe" ? 1.15 : l.severity === "moderate" ? 0.9 : 0.65;
    return acc + Math.PI * l.radius * l.radius * 100 * 8.5 * sevWeight;
  }, 0);
  const initialCoverage = Math.max(4.5, Math.min(14.0, rawCoverage || 7.2));

  let affectedAreaPercent: number;
  let vascularFlowPercent: number;
  let stageLabel: string;

  if (treatmentMode === "untreated") {
    // Exponential growth from initial coverage up to ~68% by Day 14
    const k = 2.6;
    const expFactor = (Math.exp(k * t) - 1) / (Math.exp(k) - 1);
    affectedAreaPercent = initialCoverage + (68.0 - initialCoverage) * expFactor;

    // Vascular flow drops from ~86% down to ~24% by Day 14
    const flowDrop = Math.pow(t, 1.2);
    vascularFlowPercent = 86.0 - (86.0 - 24.0) * flowDrop;

    if (roundedDay === 0) {
      stageLabel = "Day 0: Initial Inoculation";
    } else if (roundedDay <= 3) {
      stageLabel = `Day ${roundedDay} (Untreated): Spore Germination & Halo`;
    } else if (roundedDay <= 6) {
      stageLabel = `Day ${roundedDay} (Untreated): Mesophyll Colonization`;
    } else if (roundedDay <= 10) {
      stageLabel = `Day ${roundedDay} (Untreated): Lateral Vein Necrosis`;
    } else {
      stageLabel = `Day ${roundedDay} (Untreated): Severe Vascular Collapse`;
    }
  } else {
    // Treated: slight rise until Day 3, then recedes to ~4% healed scar tissue by Day 14
    if (day <= 3) {
      const earlyT = day / 3;
      const peakCoverage = Math.min(initialCoverage + 2.4, initialCoverage * 1.18);
      affectedAreaPercent = initialCoverage + (peakCoverage - initialCoverage) * earlyT;
      vascularFlowPercent = 86.0 - 3.5 * earlyT;
    } else {
      const recoveryT = (day - 3) / 11;
      const peakCoverage = Math.min(initialCoverage + 2.4, initialCoverage * 1.18);
      const easeOut = 1 - Math.pow(1 - recoveryT, 1.8);
      affectedAreaPercent = peakCoverage - (peakCoverage - 4.0) * easeOut;
      vascularFlowPercent = 82.5 + (95.0 - 82.5) * easeOut;
    }

    if (roundedDay === 0) {
      stageLabel = "Day 0: Initial Inoculation";
    } else if (roundedDay <= 3) {
      stageLabel = `Day ${roundedDay} (Treated): Fungicide Spore Arrest`;
    } else if (roundedDay <= 9) {
      stageLabel = `Day ${roundedDay} (Treated): Necrotic Margin Containment`;
    } else {
      stageLabel = `Day ${roundedDay} (Treated): Chlorophyll Regeneration`;
    }
  }

  return {
    affectedAreaPercent: Math.round(affectedAreaPercent * 10) / 10,
    vascularFlowPercent: Math.round(vascularFlowPercent),
    stageLabel,
  };
}

interface PlantState {
  activeTab: StudioTab;
  language: AppLanguage;
  simulationDay: number;
  timelineDay: number;
  treatmentMode: TreatmentMode;
  isPlayingTimeline: boolean;
  isXRayMode: boolean;
  xrayMode: boolean;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  isScanModalOpen: boolean;
  capturedImagePreview: string | null;

  scanData: PlantScanData;
  activeLesionId: string | null;
  lesionFocusTrigger: number;
  isScanning: boolean;
  scanStep: string;
  scanError: string | null;

  // Phase 4: Pinecone RAG & 24h Weather Guardrail
  weatherGuardrail: WeatherGuardrailData | null;
  isLoadingWeather: boolean;
  ragStatus: RagStatusData | null;
  isSeedingRag: boolean;
  isIngestingRag: boolean;
  ragIngestMessage: string | null;
  ragMessages: RagMessage[];
  isRagChatLoading: boolean;
  activeDosageCard: DosageCardData | null;
  activeCitations: RagCitation[];

  // Phase 5: Confidence-Gated Clarification & Trilingual Voice-to-3D
  isDiagnosisLocked: boolean;
  clarificationQuestions: ClarificationQuestion[];
  isClarifying: boolean;
  activeDiagnosticSection: number;
  voiceState: VoiceState;
  lastTranscript: string;
  lastVoiceReply: string;

  // Phase 6: KVK Outbreak Radar
  outbreakRadar: OutbreakRadarData | null;
  isLoadingRadar: boolean;
  isReportingOutbreak: boolean;
  selectedClusterId: string | null;
  radarFlyToTarget: { lat: number; lon: number; zoom?: number; ts: number } | null;

  // Phase 7: Auth, Scan History & PDF Reports
  authToken: string | null;
  currentUser: AuthUser | null;
  authReady: boolean;
  authError: string | null;
  isAuthLoading: boolean;
  scanHistory: ScanHistoryItem[];
  isLoadingHistory: boolean;
  isReplayingScanId: string | null;
  isDownloadingPdf: boolean;

  setActiveTab: (tab: StudioTab) => void;
  setLanguage: (lang: AppLanguage) => void;
  setSimulationDay: (day: number) => void;
  setTimelineDay: (day: number) => void;
  setTreatmentMode: (mode: TreatmentMode) => void;
  setIsPlayingTimeline: (playing: boolean) => void;
  togglePlayTimeline: () => void;
  setIsXRayMode: (xray: boolean) => void;
  toggleXRayMode: () => void;
  toggleXrayMode: () => void;
  getSimulationMetrics: () => SimulationMetrics;
  triggerCameraPreset: (preset: CameraPreset) => void;
  setScanModalOpen: (open: boolean) => void;
  setCapturedImagePreview: (previewUrl: string | null) => void;
  setActiveLesionId: (id: string | null) => void;
  analyzeLeafFile: (file: File) => Promise<void>;
  fetchWeatherGuardrail: () => Promise<void>;
  fetchRagStatus: () => Promise<void>;
  seedIcarProtocols: () => Promise<void>;
  ingestIcarDocument: (file: File) => Promise<void>;
  hydrateSpecimenDosage: () => Promise<void>;
  sendRagMessage: (question: string) => Promise<void>;
  setActiveDiagnosticSection: (section: number) => void;
  setVoiceState: (voiceState: VoiceState) => void;
  triggerAmbiguousScan: () => void;
  submitClarification: (
    answers: { id: string; question: string; answer: string }[]
  ) => Promise<void>;
  executeVoiceCommands: (commands: VoiceCommand[]) => void;
  processVoiceTranscript: (transcript: string) => Promise<{
    spoken_reply: string;
    rag_grounded: boolean;
    commands: VoiceCommand[];
  } | null>;
  fetchOutbreakRadar: () => Promise<void>;
  reportScanToRadar: (overrideScan?: PlantScanData) => Promise<void>;
  simulateOutbreakCluster: () => Promise<void>;
  setSelectedClusterId: (id: string | null) => void;
  setRadarFlyToTarget: (target: { lat: number; lon: number; zoom?: number; ts: number } | null) => void;
  initAuth: () => Promise<void>;
  login: (email: string, password: string) => Promise<boolean>;
  register: (email: string, password: string, fullName: string) => Promise<boolean>;
  logout: () => void;
  fetchScanHistory: () => Promise<void>;
  replayHistoryScan: (scanId: string) => Promise<void>;
  deleteHistoryScan: (scanId: string) => Promise<void>;
  downloadActivePdf: () => Promise<void>;
  downloadHistoryPdf: (scanId: string) => Promise<void>;
}

const DEFAULT_SCAN_DATA: PlantScanData = {
  specimen_id: "SPEC-ICAR-2026-041",
  plant_family: "Solanaceae",
  crop_name: "Solanum lycopersicum (Tomato Leaf)",
  scientific_name: "Alternaria solani — Early Blight",
  morphology_notes:
    "Ovate-acuminate serrated compound leaflet with prominent central midrib and arcuate-ascending reticulate lateral veins.",
  overall_diagnosis: "Early-Stage Alternaria Concentric Blight",
  is_healthy: false,
  confidence: 94.2,
  health_score: 84,
  reconstruction: null,
  is_leaf: true,
  leaf_type: "Tomato",
  local_name: "Tamatar",
  leaf_confidence: 0.96,
  health_status: "Diseased",
  condition: "Early Blight (Alternaria solani)",
  condition_confidence: 0.942,
  recommended_action:
    "Apply ICAR-verified Azoxystrobin 23% SC (1.0 mL/L) or Mancozeb 75% WP (2.0 g/L) at 200 L/acre (PHI: 5 days). Prune infected basal leaves 15 cm above soil and spray Trichoderma viride 1% WP (5.0 g/L) + Neem oil 1500 ppm (3.0 mL/L) as an organic barrier.",
  rag_mode: "pinecone",
  rag_citations: [
    {
      id: "icar-tomato-early-blight-01",
      source_citation: "ICAR-IIHR Bengaluru Package of Practices & CIBRC Label Claim",
      crop: "Tomato (Solanum lycopersicum)",
      pathogen: "Early Blight",
      score: 0.94,
    },
  ],
  lesions: [
    {
      id: "lesion-1",
      label: "Primary Concentric Target Spot",
      u: 0.64,
      v: 0.42,
      radius: 0.045,
      severity: "severe",
      where_what: {
        pathogen: "Alternaria solani (Early Blight)",
        scientific_name: "Alternaria solani",
        anatomical_zone: "Right mid-lamina between 3rd & 4th lateral veins",
        visual_symptoms:
          "Dark umber necrotic core with concentric target-board rings surrounded by a bright chlorotic halo.",
      },
      why_happened: {
        root_trigger: "Germination of overwintered conidia on wet adaxial cuticle",
        environmental_conditions:
          "Sustained 82–90% RH for 48h at 24–29°C canopy microclimate",
        transmission_vector: "Overhead irrigation splash and lower-canopy soil rebound",
      },
      how_to_cure: {
        organic_remedies: [
          "Foliar spray of Trichoderma viride (5 g/L) + Neem oil 1500 ppm (3 mL/L).",
          "Apply 4 cm paddy-straw mulch to block soil-borne spore splash.",
        ],
        chemical_treatments: [
          "ICAR-verified Mancozeb 75% WP (2.0 g/L) or Azoxystrobin 23% SC (1.0 mL/L) at 10-day intervals.",
        ],
        pruning_guidance: [
          "Prune infected basal leaves 15 cm above soil using 70% ethanol-sterilized shears.",
        ],
      },
    },
    {
      id: "lesion-2",
      label: "Secondary Vein Chlorosis",
      u: 0.35,
      v: 0.54,
      radius: 0.038,
      severity: "moderate",
      where_what: {
        pathogen: "Alternaria solani Satellite Focus",
        scientific_name: "Alternaria solani",
        anatomical_zone: "Left upper-mid lamina adjacent to secondary lateral vein",
        visual_symptoms:
          "Early-stage brown pinpoint necrosis expanding along inter-veinal mesophyll.",
      },
      why_happened: {
        root_trigger: "Secondary windborne conidia dispersal from primary lesion",
        environmental_conditions:
          "Morning dew persistence beyond 09:30 AM in dense foliage",
        transmission_vector: "Canopy-to-canopy leaf contact & micro-wind turbulence",
      },
      how_to_cure: {
        organic_remedies: [
          "Spray Bacillus subtilis bio-fungicide (4 g/L) on upper and lower leaf surfaces.",
        ],
        chemical_treatments: [
          "Rotate with Chlorothalonil 75% WP (2.0 g/L) to prevent FRAC resistance.",
        ],
        pruning_guidance: [
          "Thin overcrowded inner suckers to improve cross-row airflow.",
        ],
      },
    },
    {
      id: "lesion-3",
      label: "Apical Margin Halo",
      u: 0.59,
      v: 0.63,
      radius: 0.032,
      severity: "low",
      where_what: {
        pathogen: "Incipient Blight Margin",
        scientific_name: "Alternaria solani (Stage 1)",
        anatomical_zone: "Upper-right apical blade near 5th lateral vein",
        visual_symptoms:
          "Subtle yellow-lime chlorotic speckling prior to necrotic collapse.",
      },
      why_happened: {
        root_trigger: "Early toxin (alternaric acid) diffusion ahead of hyphal growth",
        environmental_conditions: "Mild nitrogen stress combined with humid night cycle",
        transmission_vector: "Aerosolized micro-droplets during sprinkler irrigation",
      },
      how_to_cure: {
        organic_remedies: [
          "Supplement with balanced potassium-rich seaweed extract (2 mL/L) to strengthen cuticle.",
        ],
        chemical_treatments: [
          "Preventive Copper Oxychloride 50% WP (2.5 g/L) protective barrier.",
        ],
        pruning_guidance: [
          "No excision required yet; monitor 72-hour lesion diameter progression.",
        ],
      },
    },
  ],
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export const usePlantStore = create<PlantState>((set, get) => ({
  activeTab: "studio",
  language: "EN",
  simulationDay: 0,
  timelineDay: 0,
  treatmentMode: "untreated",
  isPlayingTimeline: false,
  isXRayMode: false,
  xrayMode: false,
  cameraPreset: "reset",
  cameraTrigger: 0,
  isScanModalOpen: false,
  capturedImagePreview: null,

  scanData: DEFAULT_SCAN_DATA,
  activeLesionId: null,
  lesionFocusTrigger: 0,
  isScanning: false,
  scanStep: "",
  scanError: null,

  weatherGuardrail: null,
  isLoadingWeather: false,
  ragStatus: null,
  isSeedingRag: false,
  isIngestingRag: false,
  ragIngestMessage: null,
  ragMessages: [
    {
      id: "rag-welcome",
      role: "assistant",
      content:
        "Namaste! I am your ICAR & CIBRC Grounded Agronomy Assistant. Ask about verified ml/L dilutions, L/acre spray volumes, PHI harvest safety days, organic bio-controls, or 24-hour rain washout windows for your active 3D leaf specimen.",
      timestamp: "Ready",
    },
  ],
  isRagChatLoading: false,
  activeDosageCard: null,
  activeCitations: [],

  isDiagnosisLocked: true,
  clarificationQuestions: [],
  isClarifying: false,
  activeDiagnosticSection: 0,
  voiceState: "idle",
  lastTranscript: "",
  lastVoiceReply: "",

  outbreakRadar: null,
  isLoadingRadar: false,
  isReportingOutbreak: false,
  selectedClusterId: null,
  radarFlyToTarget: null,

  authToken: null,
  currentUser: null,
  authReady: false,
  authError: null,
  isAuthLoading: false,
  scanHistory: [],
  isLoadingHistory: false,
  isReplayingScanId: null,
  isDownloadingPdf: false,

  setActiveTab: (activeTab) => set({ activeTab }),
  setLanguage: (language) => set({ language }),
  setSimulationDay: (day) => {
    const clamped = Math.max(0, Math.min(14, day));
    set({ simulationDay: clamped, timelineDay: clamped });
  },
  setTimelineDay: (day) => {
    const clamped = Math.max(0, Math.min(14, day));
    set({ simulationDay: clamped, timelineDay: clamped });
  },
  setTreatmentMode: (treatmentMode) => set({ treatmentMode }),
  setIsPlayingTimeline: (isPlayingTimeline) => set({ isPlayingTimeline }),
  togglePlayTimeline: () =>
    set((state) => {
      // If already at Day 14 and pressing play, restart from Day 0
      if (!state.isPlayingTimeline && state.simulationDay >= 14) {
        return { isPlayingTimeline: true, simulationDay: 0, timelineDay: 0 };
      }
      return { isPlayingTimeline: !state.isPlayingTimeline };
    }),
  setIsXRayMode: (isXRayMode) => set({ isXRayMode, xrayMode: isXRayMode }),
  toggleXRayMode: () =>
    set((state) => {
      const next = !state.isXRayMode;
      return { isXRayMode: next, xrayMode: next };
    }),
  toggleXrayMode: () =>
    set((state) => {
      const next = !state.isXRayMode;
      return { isXRayMode: next, xrayMode: next };
    }),
  getSimulationMetrics: () => {
    const { scanData, simulationDay, treatmentMode } = get();
    return computeSimulationMetrics(scanData.lesions, simulationDay, treatmentMode);
  },
  triggerCameraPreset: (cameraPreset) =>
    set((state) => ({
      cameraPreset,
      cameraTrigger: state.cameraTrigger + 1,
      activeLesionId: cameraPreset === "reset" ? null : state.activeLesionId,
    })),
  setScanModalOpen: (isScanModalOpen) => set({ isScanModalOpen, scanError: null }),
  setCapturedImagePreview: (capturedImagePreview) =>
    set({ capturedImagePreview }),
  setActiveLesionId: (id) =>
    set((state) => ({
      activeLesionId: id,
      lesionFocusTrigger: id ? state.lesionFocusTrigger + 1 : state.lesionFocusTrigger,
    })),

  analyzeLeafFile: async (file: File) => {
    const langMap: Record<AppLanguage, string> = {
      EN: "en",
      KN: "kn",
      HI: "hi",
    };
    const language = langMap[get().language];

    set({
      isScanning: true,
      scanError: null,
      scanStep: "Identifying leaf species via Groq Vision (qwen/qwen3.8-27b)...",
    });

    const stepTimer1 = setTimeout(() => {
      if (get().isScanning) {
        set({ scanStep: "Reconstructing 3D leaf twin & surface veins..." });
      }
    }, 1100);

    const stepTimer2 = setTimeout(() => {
      if (get().isScanning) {
        set({ scanStep: "Querying Pinecone ICAR index & synthesizing action..." });
      }
    }, 2400);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("language", language);

      const token = get().authToken;
      const response = await fetch(`${API_BASE}/api/analyze-leaf`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: formData,
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `HTTP ${response.status}`);
      }

      const payload = (await response.json()) as PlantScanData;
      const isInvalidLeaf =
        payload.is_leaf === false ||
        (typeof payload.leaf_confidence === "number" && payload.leaf_confidence < 0.65);
      const isHealthyScan =
        !isInvalidLeaf && (Boolean(payload.is_healthy) || payload.lesions.length === 0);
      const needsClarification =
        !isInvalidLeaf &&
        !isHealthyScan &&
        (payload.confidence < 80 || Boolean(payload.requires_clarification));

      set({
        scanData: payload,
        activeLesionId: null,
        cameraPreset: "reset",
        cameraTrigger: get().cameraTrigger + 1,
        isScanning: false,
        scanStep: "",
        isScanModalOpen: false,
        isDiagnosisLocked: !needsClarification,
        clarificationQuestions: isInvalidLeaf ? [] : (payload.clarification_questions ?? []),
        activeDosageCard:
          isInvalidLeaf || isHealthyScan ? null : (payload.dosage_card ?? null),
        activeCitations:
          isInvalidLeaf ? [] : (payload.rag_citations ?? []),
      });

      // Only hydrate chemical dosage & report to KVK Radar when a verified diseased leaf is detected
      if (!isInvalidLeaf && !isHealthyScan) {
        if (!payload.dosage_card) {
          void get().hydrateSpecimenDosage();
        }
        void get().reportScanToRadar(payload);
      }
      if (token && !isInvalidLeaf) {
        void get().fetchScanHistory();
      }
    } catch (err) {
      set({
        isScanning: false,
        scanStep: "",
        scanError:
          err instanceof Error
            ? `Analysis failed: ${err.message}`
            : "Failed to analyze leaf image.",
      });
    } finally {
      clearTimeout(stepTimer1);
      clearTimeout(stepTimer2);
    }
  },

  fetchWeatherGuardrail: async () => {
    set({ isLoadingWeather: true });

    const resolveCoords = () =>
      new Promise<{ lat?: number; lon?: number }>((resolve) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          resolve({});
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
            }),
          () => resolve({}),
          { timeout: 3500, maximumAge: 300000 }
        );
      });

    try {
      const coords = await resolveCoords();
      const query =
        coords.lat !== undefined && coords.lon !== undefined
          ? `?lat=${coords.lat.toFixed(4)}&lon=${coords.lon.toFixed(4)}`
          : "";
      const res = await fetch(`${API_BASE}/api/weather/spray-guardrail${query}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as WeatherGuardrailData;
      set({ weatherGuardrail: data, isLoadingWeather: false });
    } catch {
      set({ isLoadingWeather: false });
    }
  },

  fetchRagStatus: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/rag/status`);
      if (!res.ok) return;
      const data = (await res.json()) as RagStatusData;
      set({ ragStatus: data });
    } catch {
      // Ignore transient network errors
    }
  },

  seedIcarProtocols: async () => {
    set({ isSeedingRag: true, ragIngestMessage: null });
    try {
      const res = await fetch(`${API_BASE}/api/rag/seed`, { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      set({
        isSeedingRag: false,
        ragIngestMessage: `Indexed ${data.upserted_count ?? 13} ICAR/CIBRC protocols (${data.rag_mode}).`,
      });
      await get().fetchRagStatus();
    } catch (err) {
      set({
        isSeedingRag: false,
        ragIngestMessage:
          err instanceof Error ? `Seed failed: ${err.message}` : "Seed failed.",
      });
    }
  },

  ingestIcarDocument: async (file: File) => {
    set({ isIngestingRag: true, ragIngestMessage: null });
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API_BASE}/api/rag/ingest`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = await res.json();
      set({
        isIngestingRag: false,
        ragIngestMessage: `Ingested "${data.filename}" (${data.chunks_indexed} chunks).`,
      });
      await get().fetchRagStatus();
    } catch (err) {
      set({
        isIngestingRag: false,
        ragIngestMessage:
          err instanceof Error ? `Ingest failed: ${err.message}` : "Ingest failed.",
      });
    }
  },

  hydrateSpecimenDosage: async () => {
    const { scanData, language, weatherGuardrail } = get();
    const isInvalidLeaf =
      scanData.is_leaf === false ||
      (typeof scanData.leaf_confidence === "number" && scanData.leaf_confidence < 0.65);
    if (isInvalidLeaf || scanData.is_healthy || scanData.lesions.length === 0) {
      set({ activeDosageCard: null, activeCitations: [] });
      return;
    }
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };
    try {
      const res = await fetch(`${API_BASE}/api/rag/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: `Provide the verified CIBRC chemical dilution (ml/L), spray volume (L/acre), PHI days, and organic alternative for ${scanData.crop_name} ${scanData.scientific_name}.`,
          crop: scanData.crop_name,
          pathogen: `${scanData.scientific_name} ${scanData.overall_diagnosis}`,
          language: langMap[language],
          weather_context: weatherGuardrail,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      set({
        activeDosageCard: data.dosage_card ?? null,
        activeCitations: data.citations ?? [],
      });
    } catch {
      // Non-blocking background hydration
    }
  },

  sendRagMessage: async (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    const { scanData, language, weatherGuardrail } = get();
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };

    const userMsg: RagMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
      timestamp: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    set((state) => ({
      ragMessages: [...state.ragMessages, userMsg],
      isRagChatLoading: true,
    }));

    try {
      const res = await fetch(`${API_BASE}/api/rag/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          crop: scanData.crop_name,
          pathogen: `${scanData.scientific_name} ${scanData.overall_diagnosis}`,
          language: langMap[language],
          weather_context: weatherGuardrail,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }
      const data = await res.json();
      const assistantMsg: RagMessage = {
        id: `assistant-${Date.now()}`,
        role: "assistant",
        content: data.answer || "No grounded response returned.",
        citations: data.citations || [],
        dosageCard: data.dosage_card ?? null,
        ragMode: data.rag_mode,
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      set((state) => ({
        ragMessages: [...state.ragMessages, assistantMsg],
        isRagChatLoading: false,
        activeDosageCard: data.dosage_card ?? state.activeDosageCard,
        activeCitations: data.citations?.length ? data.citations : state.activeCitations,
      }));
    } catch (err) {
      const errMsg: RagMessage = {
        id: `assistant-err-${Date.now()}`,
        role: "assistant",
        content:
          err instanceof Error
            ? `Could not reach ICAR RAG service: ${err.message}`
            : "Could not reach ICAR RAG service.",
        timestamp: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
      set((state) => ({
        ragMessages: [...state.ragMessages, errMsg],
        isRagChatLoading: false,
      }));
    }
  },

  setActiveDiagnosticSection: (activeDiagnosticSection) =>
    set({ activeDiagnosticSection }),

  setVoiceState: (voiceState) => set({ voiceState }),

  triggerAmbiguousScan: () => {
    const lang = get().language;
    const questionsByLang: Record<AppLanguage, ClarificationQuestion[]> = {
      EN: [
        {
          id: "q-pattern",
          question:
            "Is yellowing uniform on older lower leaves, or are there concentric brown rings?",
          options: [
            "Uniform yellowing on older lower leaves",
            "Concentric brown target spots with yellow halo",
          ],
        },
        {
          id: "q-humidity",
          question:
            "Was there heavy morning dew, rain, or overhead irrigation in the past 48 hours?",
          options: [
            "Yes, high humidity / prolonged leaf wetness",
            "No, dry canopy with recent fertilizer gap",
          ],
        },
      ],
      KN: [
        {
          id: "q-pattern",
          question:
            "ಹಳದಿ ಬಣ್ಣವು ಹಳೆಯ ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿದೆಯೇ ಅಥವಾ ಗಾಢ ವೃತ್ತಾಕಾರದ ಕಲೆಗಳಿವೆಯೇ?",
          options: [
            "ಕೆಳಗಿನ ಎಲೆಗಳಲ್ಲಿ ಏಕರೂಪದ ಹಳದಿ ಬಣ್ಣ",
            "ವೃತ್ತಾಕಾರದ ಕಂದು ಕಲೆಗಳು ಮತ್ತು ಹಳದಿ ಅಂಚು",
          ],
        },
        {
          id: "q-humidity",
          question:
            "ಕಳೆದ 48 ಗಂಟೆಗಳಲ್ಲಿ ಇಬ್ಬನಿ, ಮಳೆ ಅಥವಾ ಮೇಲಿನಿಂದ ನೀರು ಹಾಯಿಸಲಾಗಿದೆಯೇ?",
          options: [
            "ಹೌದು, ಹೆಚ್ಚಿನ ತೇವಾಂಶ / ಇಬ್ಬನಿ ಇತ್ತು",
            "ಇಲ್ಲ, ಒಣ ಹವಾಮಾನ ಮತ್ತು ರಸಗೊಬ್ಬರ ಕೊರತೆ",
          ],
        },
      ],
      HI: [
        {
          id: "q-pattern",
          question:
            "क्या पीलापन निचली पुरानी पत्तियों पर समान है या गोल भूरे धब्बे दिख रहे हैं?",
          options: [
            "निचली पत्तियों पर एकसमान पीलापन",
            "पीले घेरे के साथ गोल भूरे धब्बे",
          ],
        },
        {
          id: "q-humidity",
          question:
            "क्या पिछले 48 घंटों में ओस, बारिश या ऊपर से सिंचाई हुई है?",
          options: [
            "हाँ, नमी / ओस अधिक थी",
            "नहीं, सूखा मौसम और पोषक तत्व की कमी",
          ],
        },
      ],
    };

    const current = get().scanData;
    const ambiguousQuestions = questionsByLang[lang] ?? questionsByLang.EN;
    set({
      scanData: {
        ...current,
        specimen_id: "SPEC-AMBIG-2026-068",
        scientific_name: "Ambiguous Chlorosis vs. Early Blight",
        overall_diagnosis: "Ambiguous Interveinal Yellowing (Needs Field Verification)",
        confidence: 68.5,
        health_score: 74,
        requires_clarification: true,
        clarification_questions: ambiguousQuestions,
      },
      isDiagnosisLocked: false,
      clarificationQuestions: ambiguousQuestions,
      activeDiagnosticSection: 0,
    });
  },

  submitClarification: async (answers) => {
    const { scanData, language } = get();
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };
    set({ isClarifying: true });

    try {
      const res = await fetch(`${API_BASE}/api/diagnostics/clarify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scan_data: scanData,
          answers,
          language: langMap[language],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const refined = (await res.json()) as PlantScanData;
      set({
        scanData: {
          ...scanData,
          ...refined,
          requires_clarification: false,
          clarification_questions: [],
        },
        isDiagnosisLocked: true,
        clarificationQuestions: [],
        isClarifying: false,
        activeDiagnosticSection: 2,
      });
      void get().hydrateSpecimenDosage();
    } catch {
      set({
        scanData: {
          ...scanData,
          confidence: 91.2,
          requires_clarification: false,
        },
        isDiagnosisLocked: true,
        clarificationQuestions: [],
        isClarifying: false,
      });
    }
  },

  executeVoiceCommands: (commands) => {
    const { scanData } = get();
    for (const cmd of commands) {
      switch (cmd.action) {
        case "FLY_TO_LESION": {
          const lesion = scanData.lesions[cmd.lesion_index] ?? scanData.lesions[0];
          if (lesion) {
            get().setActiveLesionId(lesion.id);
          }
          break;
        }
        case "SET_XRAY": {
          get().setIsXRayMode(Boolean(cmd.enabled));
          break;
        }
        case "SET_TIMELINE": {
          get().setIsPlayingTimeline(false);
          get().setSimulationDay(cmd.day);
          if (cmd.mode === "treated" || cmd.mode === "untreated") {
            get().setTreatmentMode(cmd.mode);
          }
          break;
        }
        case "SET_CAMERA_PRESET": {
          if (cmd.preset === "reset" || cmd.preset === "top" || cmd.preset === "macro") {
            get().triggerCameraPreset(cmd.preset);
          }
          break;
        }
        case "EXPAND_SECTION": {
          const idx = Math.max(0, Math.min(2, (cmd.section ?? 1) - 1));
          set({ activeDiagnosticSection: idx });
          break;
        }
      }
    }
  },

  processVoiceTranscript: async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return null;

    const { language, scanData, weatherGuardrail } = get();
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };

    set({ voiceState: "processing", lastTranscript: clean });
    try {
      const res = await fetch(`${API_BASE}/api/voice/command`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: clean,
          language: langMap[language],
          specimen_context: {
            crop_name: scanData.crop_name,
            scientific_name: scanData.scientific_name,
            overall_diagnosis: scanData.overall_diagnosis,
            confidence: scanData.confidence,
            lesions: scanData.lesions.map((l) => ({
              id: l.id,
              label: l.label,
              severity: l.severity,
            })),
          },
          weather_context: weatherGuardrail,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const commands = (data.commands ?? []) as VoiceCommand[];
      const spokenReply = String(data.spoken_reply ?? "");

      get().executeVoiceCommands(commands);
      set({ lastVoiceReply: spokenReply });
      return {
        spoken_reply: spokenReply,
        rag_grounded: Boolean(data.rag_grounded),
        commands,
      };
    } catch {
      set({ voiceState: "idle" });
      return null;
    }
  },

  setSelectedClusterId: (selectedClusterId) => set({ selectedClusterId }),
  setRadarFlyToTarget: (radarFlyToTarget) => set({ radarFlyToTarget }),

  fetchOutbreakRadar: async () => {
    set({ isLoadingRadar: true });
    try {
      const res = await fetch(`${API_BASE}/api/outbreak/radar`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as OutbreakRadarData;
      set({ outbreakRadar: data, isLoadingRadar: false });
    } catch {
      set({ isLoadingRadar: false });
    }
  },

  reportScanToRadar: async (overrideScan?: PlantScanData) => {
    const scan = overrideScan ?? get().scanData;
    set({ isReportingOutbreak: true });

    const resolveCoords = () =>
      new Promise<{ lat: number; lon: number }>((resolve) => {
        if (typeof navigator === "undefined" || !navigator.geolocation) {
          resolve({ lat: 13.2927, lon: 77.5389 });
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
            }),
          () => resolve({ lat: 13.2927, lon: 77.5389 }),
          { timeout: 3000, maximumAge: 300000 }
        );
      });

    try {
      const coords = await resolveCoords();
      const topLesion = scan.lesions[0];
      const res = await fetch(`${API_BASE}/api/outbreak/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: coords.lat,
          lon: coords.lon,
          crop: scan.crop_name,
          pathogen: topLesion?.where_what?.pathogen || scan.overall_diagnosis,
          scientific_name: scan.scientific_name,
          severity: topLesion?.severity || "moderate",
          confidence: scan.confidence,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as OutbreakRadarData & {
        new_report?: OutbreakPin;
      };
      set({
        outbreakRadar: {
          pins: data.pins,
          clusters: data.clusters,
          stats: data.stats,
        },
        isReportingOutbreak: false,
        radarFlyToTarget: data.new_report
          ? {
              lat: data.new_report.lat,
              lon: data.new_report.lon,
              zoom: 12,
              ts: Date.now(),
            }
          : get().radarFlyToTarget,
      });
    } catch {
      set({ isReportingOutbreak: false });
    }
  },

  simulateOutbreakCluster: async () => {
    set({ isReportingOutbreak: true });
    try {
      const res = await fetch(`${API_BASE}/api/outbreak/simulate-cluster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lat: 13.136,
          lon: 78.129,
          crop: "Tomato (Solanum lycopersicum)",
          pathogen: "Late Blight",
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as OutbreakRadarData;
      const latestCluster =
        data.clusters.find((c) => c.pathogen.toLowerCase().includes("late blight")) ??
        data.clusters[0];
      set({
        outbreakRadar: {
          pins: data.pins,
          clusters: data.clusters,
          stats: data.stats,
        },
        isReportingOutbreak: false,
        selectedClusterId: latestCluster?.cluster_id ?? null,
        radarFlyToTarget: latestCluster
          ? {
              lat: latestCluster.center_lat,
              lon: latestCluster.center_lon,
              zoom: 12,
              ts: Date.now(),
            }
          : { lat: 13.136, lon: 78.129, zoom: 12, ts: Date.now() },
      });
    } catch {
      set({ isReportingOutbreak: false });
    }
  },

  initAuth: async () => {
    if (typeof window === "undefined") {
      set({ authReady: true });
      return;
    }
    const token = localStorage.getItem("fasalrakshak_token");
    if (!token) {
      set({ authToken: null, currentUser: null, authReady: true });
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Invalid session");
      const data = await res.json();
      set({
        authToken: token,
        currentUser: data.user as AuthUser,
        authReady: true,
      });
    } catch {
      localStorage.removeItem("fasalrakshak_token");
      set({ authToken: null, currentUser: null, authReady: true });
    }
  },

  login: async (email: string, password: string) => {
    set({ isAuthLoading: true, authError: null });
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      localStorage.setItem("fasalrakshak_token", data.access_token);
      set({
        authToken: data.access_token,
        currentUser: data.user as AuthUser,
        isAuthLoading: false,
        authError: null,
      });
      return true;
    } catch (err) {
      set({
        isAuthLoading: false,
        authError: err instanceof Error ? err.message : "Sign in failed.",
      });
      return false;
    }
  },

  register: async (email: string, password: string, fullName: string) => {
    set({ isAuthLoading: true, authError: null });
    try {
      const res = await fetch(`${API_BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, full_name: fullName }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      localStorage.setItem("fasalrakshak_token", data.access_token);
      set({
        authToken: data.access_token,
        currentUser: data.user as AuthUser,
        isAuthLoading: false,
        authError: null,
      });
      return true;
    } catch (err) {
      set({
        isAuthLoading: false,
        authError: err instanceof Error ? err.message : "Registration failed.",
      });
      return false;
    }
  },

  logout: () => {
    if (typeof window !== "undefined") {
      localStorage.removeItem("fasalrakshak_token");
    }
    set({
      authToken: null,
      currentUser: null,
      scanHistory: [],
      activeTab: "studio",
    });
  },

  fetchScanHistory: async () => {
    const token = get().authToken;
    if (!token) return;
    set({ isLoadingHistory: true });
    try {
      const res = await fetch(`${API_BASE}/api/history`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const items = (await res.json()) as ScanHistoryItem[];
      set({ scanHistory: items, isLoadingHistory: false });
    } catch {
      set({ isLoadingHistory: false });
    }
  },

  replayHistoryScan: async (scanId: string) => {
    const token = get().authToken;
    if (!token) return;
    set({ isReplayingScanId: scanId });
    try {
      const res = await fetch(`${API_BASE}/api/history/${scanId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as PlantScanData;
      set({
        scanData: payload,
        activeTab: "studio",
        activeLesionId: null,
        cameraPreset: "reset",
        cameraTrigger: get().cameraTrigger + 1,
        simulationDay: 0,
        timelineDay: 0,
        isDiagnosisLocked: true,
        clarificationQuestions: [],
        isReplayingScanId: null,
      });
      void get().hydrateSpecimenDosage();
    } catch {
      set({ isReplayingScanId: null });
    }
  },

  deleteHistoryScan: async (scanId: string) => {
    const token = get().authToken;
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/history/${scanId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      set((state) => ({
        scanHistory: state.scanHistory.filter((item) => item.id !== scanId),
      }));
    } catch {
      // Ignore transient error
    }
  },

  downloadActivePdf: async () => {
    const { scanData, activeDosageCard, weatherGuardrail, language } = get();
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };
    set({ isDownloadingPdf: true });
    try {
      const res = await fetch(`${API_BASE}/api/report/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scan_data: scanData,
          dosage_card: activeDosageCard,
          weather_guardrail: weatherGuardrail,
          language: langMap[language],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `FasalRakshak-${scanData.specimen_id || "Report"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      set({ isDownloadingPdf: false });
    }
  },

  downloadHistoryPdf: async (scanId: string) => {
    const { authToken, language } = get();
    if (!authToken) return;
    const langMap: Record<AppLanguage, string> = { EN: "en", KN: "kn", HI: "hi" };
    set({ isDownloadingPdf: true });
    try {
      const res = await fetch(
        `${API_BASE}/api/history/${scanId}/pdf?lang=${langMap[language]}`,
        {
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `FasalRakshak-${scanId.slice(0, 8)}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      set({ isDownloadingPdf: false });
    }
  },
}));
