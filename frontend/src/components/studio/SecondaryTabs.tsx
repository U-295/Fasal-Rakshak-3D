"use client";

import React from "react";
import { IcarRagAssistant } from "@/components/rag/IcarRagAssistant";
import { KvkWarRoom } from "@/components/war-room/KvkWarRoom";
import { ScanHistoryView } from "@/components/history/ScanHistoryView";

export function SecondaryTabView({ mode }: { mode: "rag" | "kvk" | "history" }) {
  if (mode === "rag") {
    return <IcarRagAssistant />;
  }
  if (mode === "history") {
    return <ScanHistoryView />;
  }
  return <KvkWarRoom />;
}
