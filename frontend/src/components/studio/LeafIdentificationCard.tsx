"use client";

import React from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Database,
  HelpCircle,
  Leaf,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

export function LeafIdentificationCard() {
  const scanData = usePlantStore((s) => s.scanData);
  const isScanning = usePlantStore((s) => s.isScanning);
  const scanStep = usePlantStore((s) => s.scanStep);
  const setScanModalOpen = usePlantStore((s) => s.setScanModalOpen);

  if (isScanning) {
    return (
      <section
        aria-label="Leaf Identification Loading"
        className="rounded-2xl border border-[#D2F33C]/35 bg-[#183821] p-4 text-[#F4F6F4] shadow-md"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#112A18] border border-[#D2F33C]/40">
            <Loader2 className="h-5 w-5 animate-spin text-[#D2F33C]" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D2F33C]">
              Groq Vision &amp; Pinecone RAG
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-white">
              {scanStep || "Analyzing leaf species and condition..."}
            </p>
          </div>
        </div>
        <div className="mt-3 space-y-2 animate-pulse">
          <div className="h-2.5 w-3/4 rounded-full bg-white/10" />
          <div className="grid grid-cols-2 gap-2">
            <div className="h-2 rounded-full bg-white/10" />
            <div className="h-2 rounded-full bg-white/10" />
          </div>
          <div className="h-12 w-full rounded-xl bg-white/10" />
        </div>
      </section>
    );
  }

  const isLeaf = scanData.is_leaf !== false;
  const speciesConf =
    typeof scanData.leaf_confidence === "number"
      ? scanData.leaf_confidence
      : Math.min(1, Math.max(0, scanData.confidence / 100));
  const isLowConfidence = isLeaf && speciesConf < 0.65;
  const isRejectedOrUnclear = !isLeaf || isLowConfidence;

  const isHealthy =
    !isRejectedOrUnclear &&
    (scanData.health_status === "Healthy" ||
      (Boolean(scanData.is_healthy) && scanData.lesions.length === 0));

  const diagnosisConf = isRejectedOrUnclear
    ? 0
    : typeof scanData.condition_confidence === "number" && scanData.condition_confidence > 0
    ? scanData.condition_confidence
    : Math.min(1, Math.max(0, scanData.confidence / 100));

  const speciesPct = Math.round(speciesConf * 100);
  const diagnosisPct = Math.round(diagnosisConf * 100);

  const detectedLeafType = !isLeaf
    ? "Not a Leaf"
    : scanData.leaf_type || scanData.crop_name || "Unknown Crop";

  const localName = isLeaf ? (scanData.local_name || "").trim() : "";

  const detectedCondition = isRejectedOrUnclear
    ? !isLeaf
      ? "No plant leaf detected"
      : "Species confidence below 65% threshold"
    : isHealthy
    ? "None (Healthy Foliage)"
    : scanData.condition && scanData.condition !== "None"
    ? scanData.condition
    : scanData.overall_diagnosis;

  const recommendedAction =
    (scanData.recommended_action || "").trim() ||
    (isRejectedOrUnclear
      ? "Please retake a clearer, well-lit close-up photo of a single leaf against a plain background."
      : isHealthy
      ? "Foliage appears healthy with no active disease detected. Continue routine morning scouting and balanced irrigation."
      : "Inspect the identified condition below and follow the ICAR/CIBRC verified treatment steps.");

  // Badge styling: Green for Healthy, Amber/Red for Diseased, Gray for Not a Leaf / Low Confidence
  const badgeConfig = isRejectedOrUnclear
    ? {
        label: !isLeaf ? "Not a Leaf" : "Low Confidence",
        classes: "bg-slate-600/80 text-slate-100 border-slate-400/40",
        Icon: HelpCircle,
      }
    : isHealthy
    ? {
        label: "Healthy",
        classes: "bg-emerald-500/20 text-emerald-300 border-emerald-400/45",
        Icon: CheckCircle2,
      }
    : {
        label: "Diseased",
        classes: "bg-[#FF5A36]/20 text-[#FF8C73] border-[#FF5A36]/50",
        Icon: AlertTriangle,
      };

  const BadgeIcon = badgeConfig.Icon;
  const topCitation = scanData.rag_citations?.[0];

  return (
    <section
      aria-label="Leaf Identification Display Box"
      className="rounded-2xl border border-[#183821]/20 bg-white p-4 text-[#112A18] shadow-sm"
    >
      {/* Header: Leaf Icon + Detected Leaf Type + Local Name + Health Status Badge */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              isRejectedOrUnclear
                ? "bg-slate-100 text-slate-600 border-slate-300"
                : isHealthy
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-[#112A18] text-[#D2F33C] border-[#112A18]"
            }`}
          >
            <Leaf className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#112A18]/55">
              Detected Leaf Type
            </span>
            <h2 className="font-display-tight text-base sm:text-lg font-extrabold text-[#112A18] leading-tight break-words">
              {detectedLeafType}
            </h2>
            {localName ? (
              <p className="mt-0.5 text-xs font-semibold text-[#183821]/75">
                Local Name: <span className="text-[#112A18]">{localName}</span>
              </p>
            ) : (
              <p className="mt-0.5 text-xs font-medium text-[#112A18]/55">
                {isRejectedOrUnclear ? "Clearer leaf image required" : scanData.scientific_name}
              </p>
            )}
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${
            isRejectedOrUnclear
              ? "bg-slate-200 text-slate-800 border-slate-300"
              : isHealthy
              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
              : "bg-red-100 text-red-800 border-red-300"
          }`}
        >
          <BadgeIcon className="h-3.5 w-3.5" />
          <span>{badgeConfig.label}</span>
        </span>
      </div>

      {/* Confidence Progress Bars */}
      <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl bg-[#F4F6F4] p-3 border border-[#DCE2DD]">
        <div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#112A18]/80">
            <span>Species Confidence</span>
            <span className="font-bold text-[#112A18]">{speciesPct}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#DCE2DD]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isRejectedOrUnclear
                  ? "bg-slate-500"
                  : speciesPct >= 80
                  ? "bg-[#183821]"
                  : "bg-amber-500"
              }`}
              style={{ width: `${Math.max(4, speciesPct)}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#112A18]/80">
            <span>Diagnosis Confidence</span>
            <span className="font-bold text-[#112A18]">
              {isRejectedOrUnclear ? "N/A" : `${diagnosisPct}%`}
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#DCE2DD]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isRejectedOrUnclear
                  ? "bg-slate-400"
                  : isHealthy
                  ? "bg-emerald-600"
                  : diagnosisPct >= 80
                  ? "bg-[#FF5A36]"
                  : "bg-amber-500"
              }`}
              style={{ width: `${isRejectedOrUnclear ? 0 : Math.max(4, diagnosisPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Detected Condition & Pinecone-Grounded Recommended Action */}
      <div className="mt-3 space-y-2.5 rounded-xl border border-[#DCE2DD] bg-[#F8FAF8] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE2DD] pb-2">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#112A18]/55">
              Detected Condition
            </span>
            <p className="text-xs sm:text-sm font-bold text-[#112A18]">
              {detectedCondition}
            </p>
          </div>
          {!isRejectedOrUnclear && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#112A18] px-2.5 py-0.5 text-[10px] font-semibold text-[#D2F33C]">
              {scanData.rag_mode === "pinecone" ? (
                <Database className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>
                {scanData.rag_mode === "pinecone" ? "Pinecone ICAR RAG" : "ICAR Grounded"}
              </span>
            </span>
          )}
        </div>

        <div>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#183821]/75">
            <ShieldCheck className="h-3 w-3 text-[#183821]" />
            <span>
              {isRejectedOrUnclear
                ? "Action Required"
                : "Pinecone-Grounded Recommended Action"}
            </span>
          </span>
          <p className="mt-1 text-xs leading-relaxed text-[#112A18]/85">
            {recommendedAction}
          </p>
          {!isRejectedOrUnclear && topCitation?.source_citation && (
            <p className="mt-1.5 text-[10px] font-medium text-[#112A18]/60">
              Source: {topCitation.source_citation}
            </p>
          )}
        </div>

        {isRejectedOrUnclear && (
          <button
            type="button"
            onClick={() => setScanModalOpen(true)}
            className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#112A18] hover:bg-[#183821] px-4 py-2 text-xs font-bold text-[#D2F33C] transition-colors cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Retake Clearer Leaf Photo</span>
          </button>
        )}
      </div>
    </section>
  );
}
