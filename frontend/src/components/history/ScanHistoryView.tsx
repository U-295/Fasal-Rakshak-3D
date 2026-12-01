"use client";

import React, { useEffect } from "react";
import {
  Box,
  Calendar,
  FileDown,
  History,
  Loader2,
  Trash2,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export function ScanHistoryView() {
  const scanHistory = usePlantStore((s) => s.scanHistory);
  const isLoadingHistory = usePlantStore((s) => s.isLoadingHistory);
  const isReplayingScanId = usePlantStore((s) => s.isReplayingScanId);
  const isDownloadingPdf = usePlantStore((s) => s.isDownloadingPdf);
  const fetchScanHistory = usePlantStore((s) => s.fetchScanHistory);
  const replayHistoryScan = usePlantStore((s) => s.replayHistoryScan);
  const deleteHistoryScan = usePlantStore((s) => s.deleteHistoryScan);
  const downloadHistoryPdf = usePlantStore((s) => s.downloadHistoryPdf);
  const setActiveTab = usePlantStore((s) => s.setActiveTab);

  useEffect(() => {
    void fetchScanHistory();
  }, [fetchScanHistory]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-1 sm:px-6 lg:px-8 space-y-4">
      <div className="rounded-[24px] border border-white/12 bg-[#183821] p-5 text-[#F4F6F4] shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012]">
            <History className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display-tight text-lg font-bold text-white">
              Persistent Scan History & 3D Digital Twin Replay
            </h1>
            <p className="text-xs text-[#F4F6F4]/70">
              Saved 3D depth maps, vein masks, lesion breakdowns & farmer-friendly PDF reports
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab("studio")}
          className="rounded-full bg-[#112A18] hover:bg-white/10 border border-white/15 px-4 py-2 text-xs font-semibold text-[#F4F6F4] transition-colors cursor-pointer"
        >
          Back to 3D Twin Studio
        </button>
      </div>

      {isLoadingHistory ? (
        <div className="flex items-center justify-center py-16 text-sm text-[#D2F33C]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Loading your saved 3D leaf scans...
        </div>
      ) : scanHistory.length === 0 ? (
        <div className="rounded-[24px] border border-white/12 bg-[#183821]/80 p-10 text-center text-[#F4F6F4]">
          <p className="font-display-tight text-base font-bold text-white">
            No Saved Leaf Scans Yet
          </p>
          <p className="mt-1.5 text-xs text-[#F4F6F4]/70">
            Upload or capture a leaf in 3D Twin Studio — it will automatically save here for full 3D replay and PDF export.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {scanHistory.map((item) => {
            const isReplaying = isReplayingScanId === item.id;
            const dateLabel = new Date(item.created_at).toLocaleString([], {
              dateStyle: "medium",
              timeStyle: "short",
            });

            return (
              <div
                key={item.id}
                className="flex flex-col overflow-hidden rounded-[24px] border border-white/12 bg-[#F4F6F4] text-[#112A18] shadow-xl"
              >
                {/* Thumbnail + Top Badges */}
                <div className="relative h-44 bg-[#112A18] flex items-center justify-center p-3">
                  <img
                    src={`${API_BASE}${item.thumbnail_url}`}
                    alt={item.crop_name}
                    className="h-full w-full object-contain"
                  />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="rounded-full bg-[#D2F33C] px-2.5 py-0.5 font-display text-[11px] font-bold text-[#0D2012]">
                      Health {item.health_score}/100
                    </span>
                    <span className="rounded-full bg-[#183821]/90 px-2.5 py-0.5 font-display text-[11px] font-semibold text-white border border-white/15">
                      {item.confidence.toFixed(1)}%
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => void deleteHistoryScan(item.id)}
                    title="Delete scan record"
                    className="absolute top-3 right-3 rounded-full bg-[#183821]/80 p-1.5 text-white/75 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Details + Actions */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#112A18]/60">
                      <Calendar className="h-3 w-3" />
                      <span>{dateLabel}</span>
                    </div>
                    <h2 className="mt-1 font-display-tight text-base font-bold text-[#112A18]">
                      {item.crop_name}
                    </h2>
                    {item.plant_family && (
                      <span className="mt-1 inline-block rounded-md bg-[#E9F0EA] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#183821] border border-[#DCE2DD]">
                        Family: {item.plant_family}
                      </span>
                    )}
                    <p className="mt-1 text-xs font-semibold text-[#183821]">
                      {item.overall_diagnosis}
                    </p>
                    <p className="text-[11px] text-[#112A18]/65">
                      {item.scientific_name}
                    </p>
                  </div>

                  <div className="mt-4 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => void replayHistoryScan(item.id)}
                      disabled={isReplaying}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-4 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isReplaying ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Box className="h-3.5 w-3.5" />
                      )}
                      <span>Replay in 3D Twin</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void downloadHistoryPdf(item.id)}
                      disabled={isDownloadingPdf}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#112A18] hover:bg-[#183821] px-4 py-2 text-xs font-semibold text-[#F4F6F4] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <FileDown className="h-3.5 w-3.5 text-[#D2F33C]" />
                      <span>Download Simple PDF</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
