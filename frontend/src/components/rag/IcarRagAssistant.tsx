"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  CloudRain,
  Database,
  FileUp,
  FlaskConical,
  Leaf,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Sprout,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

const PROMPT_CHIPS = [
  "Exact CIBRC ml/L & L/acre dosage?",
  "How many PHI days before harvest?",
  "Organic bio-control alternative?",
  "Should I spray today given the 24h forecast?",
];

function renderFormattedLine(line: string, idx: number) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return (
    <p key={idx} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
      {parts.map((part, i) =>
        part.startsWith("**") && part.endsWith("**") ? (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </p>
  );
}

export function IcarRagAssistant() {
  const scanData = usePlantStore((s) => s.scanData);
  const weatherGuardrail = usePlantStore((s) => s.weatherGuardrail);
  const isLoadingWeather = usePlantStore((s) => s.isLoadingWeather);
  const fetchWeatherGuardrail = usePlantStore((s) => s.fetchWeatherGuardrail);
  const ragStatus = usePlantStore((s) => s.ragStatus);
  const isSeedingRag = usePlantStore((s) => s.isSeedingRag);
  const isIngestingRag = usePlantStore((s) => s.isIngestingRag);
  const ragIngestMessage = usePlantStore((s) => s.ragIngestMessage);
  const seedIcarProtocols = usePlantStore((s) => s.seedIcarProtocols);
  const ingestIcarDocument = usePlantStore((s) => s.ingestIcarDocument);
  const activeDosageCard = usePlantStore((s) => s.activeDosageCard);
  const ragMessages = usePlantStore((s) => s.ragMessages);
  const isRagChatLoading = usePlantStore((s) => s.isRagChatLoading);
  const sendRagMessage = usePlantStore((s) => s.sendRagMessage);
  const setActiveTab = usePlantStore((s) => s.setActiveTab);

  const [inputValue, setInputValue] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const handleSend = async (text?: string) => {
    const q = (text ?? inputValue).trim();
    if (!q || isRagChatLoading) return;
    if (!text) setInputValue("");
    await sendRagMessage(q);
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await ingestIcarDocument(file);
    e.target.value = "";
  };

  const riskLevel = weatherGuardrail?.risk_level ?? "SAFE";
  const isWashout = riskLevel === "DO_NOT_SPRAY";
  const isCaution = riskLevel === "CAUTION";

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-6 pt-1 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:min-h-[calc(100vh-88px)]">
        {/* LEFT COLUMN (35% -> 4 cols): Guardrails & Pinecone Knowledge Base Control */}
        <div className="flex flex-col gap-4 lg:col-span-4">
          {/* 1. 24-Hour Rain Washout Guardrail Card */}
          <section className="rounded-[24px] border border-white/12 bg-[#183821] p-4 text-[#F4F6F4] shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudRain className="h-4 w-4 text-[#D2F33C]" />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[#F4F6F4]/85">
                  24-Hour Rain Washout Guardrail
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void fetchWeatherGuardrail()}
                disabled={isLoadingWeather}
                title="Refresh hyperlocal forecast"
                className="rounded-full p-1.5 text-[#F4F6F4]/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoadingWeather ? "animate-spin" : ""}`}
                />
              </button>
            </div>

            {/* High-Contrast Status Header */}
            <div
              className={`mt-3 flex items-center justify-between rounded-xl px-3 py-2 font-display text-xs font-bold ${
                isWashout
                  ? "bg-[#FF5A36] text-white"
                  : isCaution
                  ? "bg-amber-400 text-[#0D2012]"
                  : "bg-[#D2F33C] text-[#0D2012]"
              }`}
            >
              <span className="flex items-center gap-1.5">
                {isWashout ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {isWashout
                    ? "SPRAY WASHOUT WARNING"
                    : isCaution
                    ? "CAUTION · SHORT DRY WINDOW"
                    : "SAFE TO SPRAY"}
                </span>
              </span>
              <span className="text-[11px] opacity-85">
                {weatherGuardrail
                  ? `${weatherGuardrail.latitude.toFixed(2)}°, ${weatherGuardrail.longitude.toFixed(2)}°`
                  : "Locating..."}
              </span>
            </div>

            {/* Key Metrics */}
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#112A18]/80 px-3 py-2 border border-white/10">
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F6F4]/60">
                  Max Rain Prob (24h)
                </span>
                <span className="font-display text-base font-bold text-white">
                  {weatherGuardrail?.max_rain_prob_24h ?? 0}%
                </span>
              </div>
              <div className="rounded-xl bg-[#112A18]/80 px-3 py-2 border border-white/10">
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F6F4]/60">
                  Total Rain (24h)
                </span>
                <span className="font-display text-base font-bold text-white">
                  {weatherGuardrail?.total_rain_mm_24h ?? 0} mm
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[#F4F6F4]/80">
              {weatherGuardrail?.advisory_message ??
                "Fetching Open-Meteo 24-hour hyperlocal precipitation forecast..."}
            </p>

            {/* 24-Hour Mini Bar Chart */}
            <div className="mt-3 rounded-xl bg-[#112A18]/75 p-2.5 border border-white/10">
              <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#F4F6F4]/60">
                <span>Now</span>
                <span>Hourly Rain Probability (%)</span>
                <span>+24h</span>
              </div>
              <div className="flex h-12 items-end gap-0.5">
                {(weatherGuardrail?.hourly_24h ?? Array.from({ length: 24 }, (_, i) => ({ hour_label: `${i}`, prob: 8, mm: 0 }))).map(
                  (pt, idx) => {
                    const heightPct = Math.max(8, Math.min(100, pt.prob));
                    const barColor =
                      pt.prob >= 60
                        ? "bg-[#FF5A36]"
                        : pt.prob >= 35
                        ? "bg-amber-400"
                        : "bg-[#D2F33C]";
                    return (
                      <div
                        key={idx}
                        title={`${pt.hour_label}: ${pt.prob}% (${pt.mm} mm)`}
                        className="flex-1 flex flex-col justify-end h-full"
                      >
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t-sm transition-all ${barColor} opacity-85 hover:opacity-100`}
                        />
                      </div>
                    );
                  }
                )}
              </div>
            </div>
          </section>

          {/* 2. Pinecone Vector Store Card */}
          <section className="rounded-[24px] border border-white/12 bg-[#183821] p-4 text-[#F4F6F4] shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#D2F33C]" />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[#F4F6F4]/85">
                  Pinecone ICAR Vector Store
                </h2>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  ragStatus?.rag_mode === "pinecone"
                    ? "bg-[#D2F33C]/20 text-[#D2F33C] border border-[#D2F33C]/40"
                    : "bg-white/10 text-[#F4F6F4]/80 border border-white/15"
                }`}
              >
                {ragStatus?.rag_mode === "pinecone" ? "Pinecone Live" : "Local Fallback"}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-[#112A18]/80 px-3 py-2 border border-white/10">
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F6F4]/60">
                  Index Name
                </span>
                <span className="truncate block font-mono text-xs font-semibold text-white">
                  {ragStatus?.index_name ?? "fasalrakshak-icar"}
                </span>
              </div>
              <div className="rounded-xl bg-[#112A18]/80 px-3 py-2 border border-white/10">
                <span className="block text-[10px] uppercase tracking-wider text-[#F4F6F4]/60">
                  Indexed Vectors
                </span>
                <span className="font-display text-sm font-bold text-[#D2F33C]">
                  {ragStatus?.vector_count ?? 13}
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void seedIcarProtocols()}
                disabled={isSeedingRag}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-3 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSeedingRag ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>Seed ICAR Manuals</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isIngestingRag}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#112A18] hover:bg-white/10 border border-white/15 px-3 py-2 text-xs font-semibold text-[#F4F6F4] transition-colors cursor-pointer disabled:opacity-60"
              >
                {isIngestingRag ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileUp className="h-3.5 w-3.5 text-[#D2F33C]" />
                )}
                <span>+ Upload ICAR / KVK PDF</span>
              </button>
            </div>

            {ragIngestMessage && (
              <p className="mt-2 rounded-lg bg-[#112A18]/90 px-2.5 py-1.5 text-[11px] text-[#D2F33C] border border-[#D2F33C]/25">
                {ragIngestMessage}
              </p>
            )}
          </section>

          {/* 3. Active Safe-Dosage & PHI Card (Off-White Editorial Card) */}
          <section className="rounded-[24px] border border-[#DCE2DD] bg-[#F4F6F4] p-4 text-[#112A18] shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#DCE2DD] pb-2.5">
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#183821]" />
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-[#112A18]">
                  Active Safe-Dosage & PHI Card
                </h2>
              </div>
              {activeDosageCard && (
                <span className="rounded-full bg-[#112A18] px-2.5 py-0.5 font-display text-[11px] font-bold text-[#D2F33C]">
                  PHI: {activeDosageCard.phi_days} Days
                </span>
              )}
            </div>

            {activeDosageCard ? (
              <div className="mt-3 space-y-2.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#112A18]/60">
                    CIBRC Verified Formulation
                  </span>
                  <p className="font-semibold text-sm text-[#112A18]">
                    {activeDosageCard.chemical}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-white p-2.5 border border-[#DCE2DD]">
                    <span className="block text-[10px] font-semibold uppercase text-[#112A18]/60">
                      Dilution (ml/L)
                    </span>
                    <span className="font-display font-bold text-[#112A18]">
                      {activeDosageCard.dilution_ml_per_liter}
                    </span>
                  </div>
                  <div className="rounded-xl bg-white p-2.5 border border-[#DCE2DD]">
                    <span className="block text-[10px] font-semibold uppercase text-[#112A18]/60">
                      Spray Volume
                    </span>
                    <span className="font-display font-bold text-[#112A18]">
                      {activeDosageCard.spray_volume_liters_per_acre}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl bg-[#E9F0EA] p-2.5 border border-[#DCE2DD]">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#183821]">
                    <Sprout className="h-3 w-3" />
                    <span>Organic Alternative</span>
                  </span>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#112A18]/85">
                    {activeDosageCard.organic_alternative}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-[#112A18]/70">
                Query the assistant or scan a leaf to hydrate verified CIBRC ml/L dilution and PHI safety limits.
              </p>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (65% -> 8 cols): Grounded Agronomist Chat Interface */}
        <section className="flex flex-col overflow-hidden rounded-[24px] border border-white/12 bg-[#F4F6F4] text-[#112A18] shadow-xl lg:col-span-8 lg:h-[calc(100vh-88px)]">
          {/* Context Banner */}
          <div className="shrink-0 bg-[#112A18] px-5 py-3.5 text-[#F4F6F4] border-b border-white/12">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012]">
                  <BookOpenCheck className="h-4 w-4" />
                </span>
                <div>
                  <h1 className="font-display-tight text-sm sm:text-base font-bold text-white">
                    ICAR & CIBRC Grounded Agronomist
                  </h1>
                  <p className="text-[11px] text-[#D2F33C] flex items-center gap-1.5">
                    <Leaf className="h-3 w-3" />
                    <span>
                      Context: {scanData.crop_name} — {scanData.scientific_name}
                    </span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("studio")}
                className="rounded-full bg-[#183821] hover:bg-white/15 px-3 py-1.5 text-xs font-semibold text-[#F4F6F4] border border-white/15 transition-colors cursor-pointer"
              >
                Back to 3D Twin
              </button>
            </div>

            {/* One-Click Prompt Chips */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {PROMPT_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void handleSend(chip)}
                  disabled={isRagChatLoading}
                  className="rounded-full bg-[#183821] hover:bg-[#D2F33C] hover:text-[#0D2012] px-3 py-1 text-[11px] font-medium text-[#F4F6F4]/90 border border-white/12 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>

          {/* Scrollable Message Feed */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {ragMessages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? "bg-[#112A18] text-[#F4F6F4] rounded-br-sm"
                        : "bg-white text-[#112A18] border border-[#DCE2DD] rounded-bl-sm"
                    }`}
                  >
                    <div className="space-y-1">
                      {msg.content.split("\n").map((line, lIdx) => renderFormattedLine(line, lIdx))}
                    </div>

                    {/* Embedded Verified Dosage Summary */}
                    {!isUser && msg.dosageCard && (
                      <div className="mt-3 rounded-xl bg-[#F4F6F4] p-3 border border-[#DCE2DD] text-xs">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className="inline-flex items-center gap-1 font-display font-bold text-[#112A18]">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#183821]" />
                            <span>Verified CIBRC Dosage Summary</span>
                          </span>
                          <span className="rounded-full bg-[#D2F33C] px-2 py-0.5 text-[10px] font-bold text-[#0D2012]">
                            PHI {msg.dosageCard.phi_days}d · Rain-fast {msg.dosageCard.rain_fastness_hours}h
                          </span>
                        </div>
                        <p className="text-[#112A18]/85">
                          <strong>{msg.dosageCard.chemical}</strong> —{" "}
                          {msg.dosageCard.dilution_ml_per_liter} in{" "}
                          {msg.dosageCard.spray_volume_liters_per_acre}
                        </p>
                      </div>
                    )}

                    {/* Inline ICAR / CIBRC Source Citation Pills */}
                    {!isUser && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2 border-t border-[#DCE2DD]/70">
                        {msg.citations.slice(0, 3).map((cit) => (
                          <span
                            key={cit.id}
                            className="inline-flex items-center gap-1 rounded-full bg-[#E9F0EA] px-2.5 py-0.5 text-[10px] font-semibold text-[#183821] border border-[#DCE2DD]"
                          >
                            <span>{cit.source_citation}</span>
                            <span className="opacity-65">({Math.round(cit.score * 100)}%)</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[10px] text-[#112A18]/50">
                    {isUser ? "You" : "ICAR Assistant"} · {msg.timestamp}
                  </span>
                </div>
              );
            })}

            {isRagChatLoading && (
              <div className="flex items-center gap-2 text-xs text-[#112A18]/70">
                <Loader2 className="h-4 w-4 animate-spin text-[#183821]" />
                <span>Retrieving ICAR / CIBRC protocols & checking 24h rain guardrail...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="shrink-0 border-t border-[#DCE2DD] bg-white p-3 sm:p-4 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask about CIBRC ml/L dosage, PHI days, organic bio-controls, or rain washout..."
              className="flex-1 rounded-full bg-[#F4F6F4] px-4 py-2.5 text-xs sm:text-sm text-[#112A18] placeholder:text-[#112A18]/45 border border-[#DCE2DD] focus:outline-none focus:border-[#112A18]"
            />
            <button
              type="submit"
              disabled={!inputValue.trim() || isRagChatLoading}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#112A18] hover:bg-[#183821] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#D2F33C] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Ask ICAR</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
