"use client";

import React from "react";
import {
  Activity,
  AlertTriangle,
  Droplets,
  Eye,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react";
import { computeSimulationMetrics, usePlantStore } from "@/store/usePlantStore";
import { UI_COPY } from "@/lib/i18n";

export function StudioHudControls() {
  const language = usePlantStore((s) => s.language);
  const simulationDay = usePlantStore((s) => s.simulationDay);
  const setSimulationDay = usePlantStore((s) => s.setSimulationDay);
  const treatmentMode = usePlantStore((s) => s.treatmentMode);
  const setTreatmentMode = usePlantStore((s) => s.setTreatmentMode);
  const isPlayingTimeline = usePlantStore((s) => s.isPlayingTimeline);
  const togglePlayTimeline = usePlantStore((s) => s.togglePlayTimeline);
  const setIsPlayingTimeline = usePlantStore((s) => s.setIsPlayingTimeline);
  const isXRayMode = usePlantStore((s) => s.isXRayMode);
  const toggleXRayMode = usePlantStore((s) => s.toggleXRayMode);
  const lesions = usePlantStore((s) => s.scanData.lesions);

  const copy = UI_COPY[language];
  const metrics = computeSimulationMetrics(lesions, simulationDay, treatmentMode);
  const displayDay = Math.round(simulationDay);

  return (
    <div className="pointer-events-auto absolute inset-x-4 bottom-4 z-20 flex flex-col gap-2.5 rounded-2xl bg-[#112A18]/90 p-3.5 text-[#F4F6F4] backdrop-blur-md border border-white/15 shadow-xl">
      {/* Top Row: Stage Label + Live Telemetry Badges */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-3.5 w-3.5 shrink-0 text-[#D2F33C]" />
          <span className="truncate font-semibold text-[#F4F6F4]/95">
            {metrics.stageLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
              metrics.affectedAreaPercent > 25
                ? "bg-rose-500/20 text-rose-200 border-rose-400/30"
                : "bg-[#183821] text-[#D2F33C] border-white/12"
            }`}
          >
            <span>Affected Tissue:</span>
            <span className="font-display font-bold">{metrics.affectedAreaPercent}%</span>
          </span>

          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
              metrics.vascularFlowPercent < 55
                ? "bg-amber-500/20 text-amber-200 border-amber-400/30"
                : "bg-emerald-500/20 text-emerald-200 border-emerald-400/30"
            }`}
          >
            <Droplets className="h-3 w-3" />
            <span>Vascular Flow:</span>
            <span className="font-display font-bold">{metrics.vascularFlowPercent}%</span>
          </span>

          <span className="rounded-full bg-[#183821] px-2.5 py-0.5 font-display text-[11px] font-bold text-[#D2F33C] border border-white/12">
            {copy.hud.dayPrefix} {displayDay} / 14
          </span>
        </div>
      </div>

      {/* Bottom Row: Play/Pause + Slider + Treatment Pill + X-Ray Toggle */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Play/Pause + Day 0 -> Day 14 Timeline Scrubber */}
        <div className="flex flex-1 items-center gap-2.5 min-w-[210px]">
          <button
            type="button"
            onClick={togglePlayTimeline}
            aria-label={isPlayingTimeline ? "Pause timeline simulation" : "Play timeline simulation"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012] shadow-sm transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          >
            {isPlayingTimeline ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
            )}
          </button>

          <span className="text-[11px] font-medium text-[#F4F6F4]/60">0</span>
          <input
            type="range"
            min={0}
            max={14}
            step={0.1}
            value={simulationDay}
            onChange={(e) => {
              if (isPlayingTimeline) setIsPlayingTimeline(false);
              setSimulationDay(Number(e.target.value));
            }}
            aria-label="Disease progression day timeline"
            className="studio-slider w-full"
          />
          <span className="text-[11px] font-medium text-[#F4F6F4]/60">14</span>
        </div>

        {/* Divider */}
        <div className="hidden h-7 w-px bg-white/12 sm:block" />

        {/* Untreated (Amber/Red) / Treated (Electric Lime) Toggle Pill + X-Ray Vascular View */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-full bg-[#0C1F12]/90 p-1 border border-white/12">
            <button
              type="button"
              onClick={() => setTreatmentMode("untreated")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                treatmentMode === "untreated"
                  ? "bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-sm"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>{copy.hud.untreated}</span>
            </button>
            <button
              type="button"
              onClick={() => setTreatmentMode("treated")}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                treatmentMode === "treated"
                  ? "bg-[#D2F33C] text-[#0D2012] shadow-sm"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{copy.hud.treated}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={toggleXRayMode}
            aria-pressed={isXRayMode}
            className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-all cursor-pointer ${
              isXRayMode
                ? "bg-[#22F5B8] text-[#071D15] border-[#22F5B8] shadow-[0_0_16px_rgba(34,245,184,0.35)]"
                : "bg-[#183821] text-[#F4F6F4] border-white/15 hover:border-[#D2F33C]/50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>{copy.hud.xrayView}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
