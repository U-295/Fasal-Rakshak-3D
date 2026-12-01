"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Check,
  Copy,
  Loader2,
  MapPin,
  Radio,
  Radar,
  ShieldAlert,
  Sparkles,
  UploadCloud,
  Wind,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

const KvkRadarMap = dynamic(
  () => import("./KvkRadarMap").then((m) => m.KvkRadarMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[520px] lg:h-full items-center justify-center rounded-[24px] border border-white/12 bg-[#0C1F12] text-xs text-[#D2F33C]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading District Radar Map...
      </div>
    ),
  }
);

type AlertScript = "kn" | "hi" | "en";

export function KvkWarRoom() {
  const outbreakRadar = usePlantStore((s) => s.outbreakRadar);
  const isLoadingRadar = usePlantStore((s) => s.isLoadingRadar);
  const isReportingOutbreak = usePlantStore((s) => s.isReportingOutbreak);
  const selectedClusterId = usePlantStore((s) => s.selectedClusterId);
  const radarFlyToTarget = usePlantStore((s) => s.radarFlyToTarget);
  const fetchOutbreakRadar = usePlantStore((s) => s.fetchOutbreakRadar);
  const reportScanToRadar = usePlantStore((s) => s.reportScanToRadar);
  const simulateOutbreakCluster = usePlantStore((s) => s.simulateOutbreakCluster);
  const setSelectedClusterId = usePlantStore((s) => s.setSelectedClusterId);
  const setRadarFlyToTarget = usePlantStore((s) => s.setRadarFlyToTarget);

  const [alertScript, setAlertScript] = useState<Record<string, AlertScript>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedPathogen, setSelectedPathogen] = useState<string>("ALL");
  const [forecastHorizon, setForecastHorizon] = useState<"now" | "72h">("now");

  useEffect(() => {
    void fetchOutbreakRadar();
  }, [fetchOutbreakRadar]);

  const stats = outbreakRadar?.stats ?? {
    total_scans: 0,
    active_3km_zones: 0,
    farms_in_buffer: 0,
    high_risk_pathogen: "Loading...",
  };
  const allClusters = outbreakRadar?.clusters ?? [];
  const allPins = outbreakRadar?.pins ?? [];

  const pathogenFilters = useMemo(() => {
    const names = Array.from(new Set(allPins.map((p) => p.pathogen))).filter(Boolean);
    return names;
  }, [allPins]);

  const filteredPins = useMemo(
    () =>
      selectedPathogen === "ALL"
        ? allPins
        : allPins.filter((p) => p.pathogen === selectedPathogen),
    [allPins, selectedPathogen]
  );

  const filteredClusters = useMemo(
    () =>
      selectedPathogen === "ALL"
        ? allClusters
        : allClusters.filter((c) => c.pathogen === selectedPathogen),
    [allClusters, selectedPathogen]
  );

  const handleCopyBroadcast = async (clusterId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(clusterId);
      setTimeout(() => setCopiedId((curr) => (curr === clusterId ? null : curr)), 2200);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-6 pt-1 sm:px-6 lg:px-8 space-y-4">
      {/* Top KPI & Action Strip */}
      <div className="rounded-[24px] border border-white/12 bg-[#183821] p-4 text-[#F4F6F4] shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012]">
              <Radar className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display-tight text-base sm:text-lg font-bold text-white">
                KVK District Outbreak Early-Warning Radar
              </h1>
              <p className="text-xs text-[#F4F6F4]/70">
                Concentric 1 km / 3 km Geofence Clustering · Live Wind Spore Plumes · Zero-Key Satellite
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void reportScanToRadar()}
              disabled={isReportingOutbreak}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#112A18] hover:bg-white/10 border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#F4F6F4] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isReportingOutbreak ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D2F33C]" />
              ) : (
                <UploadCloud className="h-3.5 w-3.5 text-[#D2F33C]" />
              )}
              <span>Log My 3D Scan to Radar</span>
            </button>

            <button
              type="button"
              onClick={() => void simulateOutbreakCluster()}
              disabled={isReportingOutbreak}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-4 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Simulate 3 km Outbreak Trigger</span>
            </button>
          </div>
        </div>

        {/* 4 KPI Stat Cards */}
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl bg-[#112A18] p-3 border border-white/12">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4F6F4]/60">
              Total Anonymized Scans
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-white">
              {stats.total_scans}
            </p>
          </div>
          <div className="rounded-2xl bg-[#112A18] p-3 border border-white/12">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4F6F4]/60">
              Active 3 km Outbreak Zones
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[#FF5A36]">
              {stats.active_3km_zones}
            </p>
          </div>
          <div className="rounded-2xl bg-[#112A18] p-3 border border-white/12">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4F6F4]/60">
              Farms in 3 km Buffer
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[#D2F33C]">
              {stats.farms_in_buffer}
            </p>
          </div>
          <div className="rounded-2xl bg-[#112A18] p-3 border border-white/12">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F4F6F4]/60">
              Top Contagious Pathogen
            </span>
            <p className="mt-1 truncate font-display text-base sm:text-lg font-bold text-white">
              {stats.high_risk_pathogen}
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Pathogen Filters & +72h Wind Spread Projection Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/12 bg-[#183821]/90 px-3.5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedPathogen("ALL")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              selectedPathogen === "ALL"
                ? "bg-[#D2F33C] text-[#0D2012]"
                : "bg-[#112A18] text-[#F4F6F4]/80 border border-white/12 hover:text-white"
            }`}
          >
            All Pathogens
          </button>
          {pathogenFilters.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setSelectedPathogen(p)}
              className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                selectedPathogen === p
                  ? "bg-[#D2F33C] text-[#0D2012]"
                  : "bg-[#112A18] text-[#F4F6F4]/80 border border-white/12 hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Live Radar vs +72h Wind Spread Projection Toggle */}
        <div className="flex items-center rounded-full bg-[#0C1F12] p-1 border border-white/12">
          <button
            type="button"
            onClick={() => setForecastHorizon("now")}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              forecastHorizon === "now"
                ? "bg-[#D2F33C] text-[#0D2012]"
                : "text-[#F4F6F4]/75 hover:text-white"
            }`}
          >
            Live Radar
          </button>
          <button
            type="button"
            onClick={() => setForecastHorizon("72h")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              forecastHorizon === "72h"
                ? "bg-[#FF5A36] text-white"
                : "text-[#F4F6F4]/75 hover:text-white"
            }`}
          >
            <Wind className="h-3 w-3" />
            <span>+72h Wind Spread Projection</span>
          </button>
        </div>
      </div>

      {/* Main 62% / 38% Two-Column Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:h-[calc(100vh-320px)] min-h-[520px]">
        {/* Left Column (~62% -> 7 cols): Interactive District Outbreak Radar */}
        <div className="relative lg:col-span-7 min-h-[520px]">
          <KvkRadarMap
            pins={filteredPins}
            clusters={filteredClusters}
            forecastHorizon={forecastHorizon}
            flyToTarget={radarFlyToTarget}
            onSelectCluster={(id) => setSelectedClusterId(id)}
          />

          {/* Floating Bottom-Left Map Legend */}
          <div className="pointer-events-none absolute bottom-4 left-4 z-[400] rounded-2xl bg-[#112A18]/92 px-3.5 py-2.5 text-[11px] text-[#F4F6F4] backdrop-blur-md border border-white/15 shadow-lg space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full border-2 border-[#FF5A36] bg-[#FF5A36]/30" />
              <span>0–1 km Epicenter</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full border-2 border-dashed border-[#F59E0B] bg-[#F59E0B]/20" />
              <span>1–3 km Buffer</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-[#FF5A36]/35 border border-[#FF5A36]" />
              <span>Downwind Spore Plume ({forecastHorizon === "72h" ? "7.5 km" : "4.5 km"})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[#D2F33C] shadow-[0_0_8px_#D2F33C]" />
              <span>Individual Scan Pin</span>
            </div>
          </div>
        </div>

        {/* Right Column (~38% -> 5 cols): Geo-Fenced Preventive Broadcast Feed */}
        <aside className="flex flex-col overflow-hidden rounded-[24px] border border-white/12 bg-[#F4F6F4] text-[#112A18] shadow-xl lg:col-span-5">
          <div className="shrink-0 bg-[#112A18] px-4 py-3.5 text-[#F4F6F4] border-b border-white/12 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[#D2F33C] animate-pulse" />
              <h2 className="font-display text-xs font-bold uppercase tracking-wider text-white">
                Geo-Fenced Preventive Broadcast Feed
              </h2>
            </div>
            <span className="rounded-full bg-[#183821] px-2.5 py-0.5 text-[10px] font-bold text-[#D2F33C] border border-white/12">
              {filteredClusters.length} Active
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {isLoadingRadar && filteredClusters.length === 0 ? (
              <div className="flex items-center justify-center py-10 text-xs text-[#112A18]/70">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Scanning 3 km geofence clusters...
              </div>
            ) : filteredClusters.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE2DD] bg-white p-4 text-xs text-[#112A18]/75">
                No active 3 km multi-farm clusters for this filter. Select{" "}
                <strong>All Pathogens</strong> or click{" "}
                <strong>Simulate 3 km Outbreak Trigger</strong>.
              </div>
            ) : (
              filteredClusters.map((cluster) => {
                const script: AlertScript = alertScript[cluster.cluster_id] ?? "kn";
                const alertText = cluster.alerts[script] ?? cluster.alerts.en;
                const isSelected = selectedClusterId === cluster.cluster_id;
                const isCritical = cluster.alert_level === "CRITICAL_OUTBREAK";

                return (
                  <div
                    key={cluster.cluster_id}
                    className={`rounded-2xl border bg-white p-3.5 shadow-sm transition-all ${
                      isSelected
                        ? "border-[#112A18] ring-2 ring-[#D2F33C]"
                        : "border-[#DCE2DD]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          isCritical
                            ? "bg-[#FF5A36] text-white"
                            : "bg-[#D2F33C] text-[#0D2012]"
                        }`}
                      >
                        {isCritical ? (
                          <ShieldAlert className="h-3 w-3" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" />
                        )}
                        <span>3.0 KM GEOFENCE · {cluster.farm_count} FARMS</span>
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClusterId(cluster.cluster_id);
                          setRadarFlyToTarget({
                            lat: cluster.center_lat,
                            lon: cluster.center_lon,
                            zoom: 13,
                            ts: Date.now(),
                          });
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#183821] hover:underline cursor-pointer"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>
                          {cluster.taluk}, {cluster.district}
                        </span>
                      </button>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <h3 className="font-display-tight text-sm font-bold text-[#112A18]">
                        {cluster.pathogen} ({cluster.scientific_name})
                      </h3>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E9F0EA] px-2 py-0.5 text-[10px] font-bold text-[#183821]">
                        <Wind className="h-3 w-3" />
                        <span>{Math.round(cluster.wind_speed_kmh ?? 15)} km/h</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-[#112A18]/65">{cluster.crop}</p>

                    {/* Instant Script Toggle (ಕನ್ನಡ | हिंदी | EN) */}
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="inline-flex rounded-full bg-[#E9F0EA] p-0.5 border border-[#DCE2DD]">
                        {(
                          [
                            { code: "kn", label: "ಕನ್ನಡ" },
                            { code: "hi", label: "हिंदी" },
                            { code: "en", label: "EN" },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.code}
                            type="button"
                            onClick={() =>
                              setAlertScript((prev) => ({
                                ...prev,
                                [cluster.cluster_id]: tab.code,
                              }))
                            }
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              script === tab.code
                                ? "bg-[#112A18] text-[#D2F33C]"
                                : "text-[#112A18]/70 hover:text-[#112A18]"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <p className="mt-2 rounded-xl bg-[#F4F6F4] p-2.5 text-xs leading-relaxed text-[#112A18]/90 border border-[#DCE2DD]">
                      {alertText}
                    </p>

                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyBroadcast(cluster.cluster_id, alertText)
                      }
                      className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#112A18] hover:bg-[#183821] px-3 py-1.5 text-xs font-semibold text-[#D2F33C] transition-colors cursor-pointer"
                    >
                      {copiedId === cluster.cluster_id ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copied KVK Broadcast!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy KVK SMS / WhatsApp Broadcast</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
