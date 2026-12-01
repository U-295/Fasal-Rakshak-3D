"use client";

import React from "react";
import {
  Camera,
  ChevronDown,
  FileDown,
  FlaskConical,
  Loader2,
  Lock,
  Microscope,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Crosshair,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";
import { UI_COPY } from "@/lib/i18n";
import { ConfidenceGateCard } from "@/components/diagnostics/ConfidenceGateCard";
import { LeafIdentificationCard } from "@/components/studio/LeafIdentificationCard";

export function DiagnosticPanel() {
  const language = usePlantStore((s) => s.language);
  const scanData = usePlantStore((s) => s.scanData);
  const activeLesionId = usePlantStore((s) => s.activeLesionId);
  const setActiveLesionId = usePlantStore((s) => s.setActiveLesionId);
  const timelineDay = usePlantStore((s) => s.timelineDay);
  const treatmentMode = usePlantStore((s) => s.treatmentMode);
  const capturedImagePreview = usePlantStore((s) => s.capturedImagePreview);
  const setScanModalOpen = usePlantStore((s) => s.setScanModalOpen);
  const activeDosageCard = usePlantStore((s) => s.activeDosageCard);
  const weatherGuardrail = usePlantStore((s) => s.weatherGuardrail);
  const isDiagnosisLocked = usePlantStore((s) => s.isDiagnosisLocked);
  const triggerAmbiguousScan = usePlantStore((s) => s.triggerAmbiguousScan);
  const openSection = usePlantStore((s) => s.activeDiagnosticSection);
  const setOpenSection = usePlantStore((s) => s.setActiveDiagnosticSection);
  const isDownloadingPdf = usePlantStore((s) => s.isDownloadingPdf);
  const downloadActivePdf = usePlantStore((s) => s.downloadActivePdf);

  const copy = UI_COPY[language];

  const lesions = scanData.lesions;
  const isRejectedOrUnclear =
    scanData.is_leaf === false ||
    (typeof scanData.leaf_confidence === "number" && scanData.leaf_confidence < 0.65);
  const isHealthy =
    !isRejectedOrUnclear && (Boolean(scanData.is_healthy) || lesions.length === 0);
  const activeLesion =
    lesions.find((l) => l.id === activeLesionId) ?? lesions[0] ?? null;

  // Dynamic health score simulation reflecting Day 0..14 and Untreated/Treated state
  const simulatedHealthScore = isRejectedOrUnclear
    ? 0
    : isHealthy
    ? Math.max(94, Math.round(scanData.health_score))
    : treatmentMode === "treated"
    ? Math.min(96, Math.round(scanData.health_score + (timelineDay / 14) * 11))
    : Math.max(24, Math.round(scanData.health_score - (timelineDay / 14) * 44));

  const sections = isRejectedOrUnclear
    ? []
    : isHealthy
    ? [
        {
          title: "01. Specimen Status",
          content: (
            <div className="space-y-2 text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
              <p>
                Uniform chlorophyll density and intact cuticle with zero necrotic or chlorotic lesions detected.
              </p>
              {scanData.morphology_notes && (
                <p className="text-xs text-[#112A18]/75">
                  <strong className="text-[#112A18]">Morphology:</strong> {scanData.morphology_notes}
                </p>
              )}
            </div>
          ),
        },
        {
          title: "02. Field Conditions",
          content: (
            <p className="text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
              Current foliar health indicates balanced irrigation and low fungal spore pressure.
            </p>
          ),
        },
        {
          title: "03. Preventive Care Protocol",
          content: (
            <p className="text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
              Continue routine morning scouting, avoid late-evening overhead watering, and maintain balanced NPK nutrition (no chemical spray required).
            </p>
          ),
        },
      ]
    : activeLesion
    ? [
        {
          title: copy.diagnostics.whereTitle,
          content: (
            <div className="space-y-2 text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-[#112A18] px-2.5 py-0.5 text-xs font-semibold text-[#D2F33C]">
                  {activeLesion.where_what.pathogen}
                </span>
                <span className="rounded-md border border-[#DCE2DD] bg-white px-2 py-0.5 text-[11px] font-medium text-[#112A18]/75">
                  {activeLesion.where_what.scientific_name}
                </span>
              </div>
              <p className="font-medium text-[#112A18]">
                Zone: {activeLesion.where_what.anatomical_zone}
              </p>
              <p>{activeLesion.where_what.visual_symptoms}</p>
              {scanData.morphology_notes && (
                <p className="text-xs text-[#112A18]/75 pt-1 border-t border-[#DCE2DD]/60">
                  <strong className="text-[#112A18]">Botanical Morphology:</strong>{" "}
                  {scanData.morphology_notes}
                </p>
              )}
            </div>
          ),
        },
        {
          title: copy.diagnostics.whyTitle,
          content: (
            <div className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
              <p>
                <strong className="text-[#112A18]">Trigger:</strong>{" "}
                {activeLesion.why_happened.root_trigger}
              </p>
              <p>
                <strong className="text-[#112A18]">Environment:</strong>{" "}
                {activeLesion.why_happened.environmental_conditions}
              </p>
              <p>
                <strong className="text-[#112A18]">Vector:</strong>{" "}
                {activeLesion.why_happened.transmission_vector}
              </p>
            </div>
          ),
        },
        {
          title: copy.diagnostics.cureTitle,
          content:
            scanData.confidence < 80 && !isDiagnosisLocked ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-50 p-3 text-xs text-amber-950">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold">Chemical Dosage Temporarily Locked</p>
                  <p className="mt-0.5 text-amber-900/80">
                    Scan confidence is {scanData.confidence.toFixed(1)}% (&lt;80%). Answer the 2 field clues above and click{" "}
                    <strong>Confirm &amp; Lock Diagnosis</strong> to unlock verified ICAR/CIBRC chemical dosages.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Compact ICAR Safe-Dosage & 24h Rain Guardrail Pills */}
                {(activeDosageCard || weatherGuardrail) && (
                  <div className="flex flex-wrap items-center gap-1.5 pb-1">
                    {activeDosageCard && (
                      <>
                        <span className="rounded-md bg-[#112A18] px-2 py-0.5 text-[11px] font-semibold text-[#D2F33C]">
                          Dilution: {activeDosageCard.dilution_ml_per_liter}
                        </span>
                        <span className="rounded-md bg-white border border-[#DCE2DD] px-2 py-0.5 text-[11px] font-semibold text-[#112A18]">
                          Volume: {activeDosageCard.spray_volume_liters_per_acre}
                        </span>
                        <span className="rounded-md bg-white border border-[#DCE2DD] px-2 py-0.5 text-[11px] font-semibold text-[#112A18]">
                          PHI: {activeDosageCard.phi_days} Days
                        </span>
                      </>
                    )}
                    {weatherGuardrail && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                          weatherGuardrail.risk_level === "DO_NOT_SPRAY"
                            ? "bg-[#FF5A36] text-white"
                            : weatherGuardrail.risk_level === "CAUTION"
                            ? "bg-amber-400 text-[#0D2012]"
                            : "bg-[#D2F33C] text-[#0D2012]"
                        }`}
                      >
                        24h Rain Guardrail:{" "}
                        {weatherGuardrail.risk_level === "DO_NOT_SPRAY"
                          ? "WASHOUT WARNING"
                          : weatherGuardrail.risk_level === "CAUTION"
                          ? "CAUTION"
                          : "SAFE TO SPRAY"}
                      </span>
                    )}
                  </div>
                )}

                <ul className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-[#112A18]/85">
                  {activeLesion.how_to_cure.organic_remedies.map((step, i) => (
                    <li key={`org-${i}`} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#183821]" />
                      <span>
                        <strong>Organic:</strong> {step}
                      </span>
                    </li>
                  ))}
                  {activeLesion.how_to_cure.chemical_treatments.map((step, i) => (
                    <li key={`chem-${i}`} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#183821]" />
                      <span>
                        <strong>ICAR Spray:</strong> {step}
                      </span>
                    </li>
                  ))}
                  {activeLesion.how_to_cure.pruning_guidance.map((step, i) => (
                    <li key={`prune-${i}`} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#183821]" />
                      <span>
                        <strong>Pruning:</strong> {step}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ),
        },
      ]
    : [];

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-[24px] border border-white/12 bg-[#F4F6F4] shadow-xl">
      {/* Dark-Green Header Card */}
      <div className="shrink-0 bg-[#112A18] p-4 sm:p-5 text-[#F4F6F4] border-b border-white/12">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#183821] px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#D2F33C] border border-white/12">
                  <Microscope className="h-3 w-3" />
                  {scanData.specimen_id}
                </span>
                {scanData.plant_family && (
                  <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#F4F6F4] border border-white/15">
                    Family: {scanData.plant_family}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={triggerAmbiguousScan}
                className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 hover:bg-amber-400/25 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200 border border-amber-400/30 transition-colors cursor-pointer"
              >
                <FlaskConical className="h-3 w-3" />
                <span>Test &lt;80% Ambiguous Scan</span>
              </button>
            </div>
            <h1 className="mt-2 font-display-tight text-lg sm:text-xl font-bold text-white leading-tight">
              {scanData.crop_name}
            </h1>
            <p className="mt-0.5 text-xs font-medium text-[#F4F6F4]/70">
              {scanData.scientific_name}
            </p>
          </div>
        </div>

        {/* Metrics Row */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[#183821] p-3 border border-white/12">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#F4F6F4]/65">
              {copy.diagnostics.healthScore}
            </span>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="font-display text-xl font-bold text-[#D2F33C]">
                {simulatedHealthScore}
              </span>
              <span className="text-xs text-[#F4F6F4]/60">/ 100</span>
            </div>
          </div>

          <div className="rounded-2xl bg-[#183821] p-3 border border-white/12">
            <span className="text-[10px] font-medium uppercase tracking-wider text-[#F4F6F4]/65">
              {copy.diagnostics.confidence}
            </span>
            <div className="mt-0.5 flex items-center gap-1.5">
              <span className="font-display text-xl font-bold text-white">
                {scanData.confidence.toFixed(1)}%
              </span>
              <ShieldAlert className="h-4 w-4 text-[#D2F33C]" />
            </div>
          </div>
        </div>

        {/* Upload / Live Camera Trigger + Direct PDF Export */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScanModalOpen(true)}
            className="flex flex-1 min-w-[155px] items-center justify-center gap-1.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-3.5 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>{copy.diagnostics.uploadTrigger}</span>
          </button>

          <button
            type="button"
            onClick={() => void downloadActivePdf()}
            disabled={isDownloadingPdf}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#183821] hover:bg-white/15 border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#F4F6F4] transition-colors cursor-pointer disabled:opacity-60"
          >
            {isDownloadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D2F33C]" />
            ) : (
              <FileDown className="h-3.5 w-3.5 text-[#D2F33C]" />
            )}
            <span>Download Simple PDF</span>
          </button>

          {capturedImagePreview && (
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full border-2 border-[#D2F33C]">
              <img
                src={capturedImagePreview}
                alt="Captured leaf preview"
                className="h-full w-full object-cover"
              />
            </div>
          )}
        </div>
      </div>

      {/* Confidence-Gated Clarification Loop (<80% Confidence) */}
      <ConfidenceGateCard />

      {/* Light Editorial Hairline Accordion Card */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#F4F6F4] p-4 sm:p-5 text-[#112A18] space-y-3.5">
        {/* Prominent Leaf Identification Display Box */}
        <LeafIdentificationCard />

        {/* Healthy Specimen Badge OR Lesion Selector Pills */}
        {!isRejectedOrUnclear && (isHealthy ? (
          <div className="flex items-center justify-between rounded-xl bg-[#112A18] px-3.5 py-2.5 text-xs font-bold text-[#D2F33C] border border-[#D2F33C]/40 shadow-sm">
            <span className="flex items-center gap-2 tracking-wide">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>HEALTHY SPECIMEN — NO PATHOGEN DETECTED</span>
            </span>
          </div>
        ) : (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-display-tight text-[11px] font-bold text-[#112A18]/60 flex items-center gap-1">
                <Crosshair className="h-3.5 w-3.5" />
                3D Lesion Focus
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#183821]">
                <Sparkles className="h-3.5 w-3.5" />
                ICAR Verified
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {lesions.map((lesion, idx) => {
                const isSelected =
                  activeLesionId === lesion.id ||
                  (!activeLesionId && idx === 0);
                return (
                  <button
                    key={lesion.id}
                    type="button"
                    onClick={() => setActiveLesionId(lesion.id)}
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold border transition-all cursor-pointer ${
                      isSelected
                        ? "bg-[#112A18] text-[#D2F33C] border-[#112A18]"
                        : "bg-white text-[#112A18]/75 border-[#DCE2DD] hover:border-[#112A18]/40"
                    }`}
                  >
                    Lesion #{idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {sections.length > 0 && (
          <div className="divide-y divide-[#DCE2DD] border-y border-[#DCE2DD]">
            {sections.map((section, idx) => {
              const isOpen = openSection === idx;
              return (
                <div key={section.title} className="py-0.5">
                  <button
                    type="button"
                    onClick={() => setOpenSection(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:text-[#183821] cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-bold tracking-tight text-[#112A18]">
                      {section.title}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#112A18]/60 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#112A18]" : ""
                      }`}
                    />
                  </button>
                  {isOpen && <div className="pb-3.5 pt-0.5">{section.content}</div>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
