"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, Loader2 } from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

export function ConfidenceGateCard() {
  const scanData = usePlantStore((s) => s.scanData);
  const isDiagnosisLocked = usePlantStore((s) => s.isDiagnosisLocked);
  const clarificationQuestions = usePlantStore((s) => s.clarificationQuestions);
  const isClarifying = usePlantStore((s) => s.isClarifying);
  const submitClarification = usePlantStore((s) => s.submitClarification);

  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});

  if (scanData.confidence >= 80 || isDiagnosisLocked) {
    return null;
  }

  const questions =
    clarificationQuestions.length > 0
      ? clarificationQuestions
      : scanData.clarification_questions ?? [];

  const allAnswered =
    questions.length > 0 && questions.every((q) => Boolean(selectedAnswers[q.id]));

  const handleConfirm = async () => {
    if (!allAnswered || isClarifying) return;
    const payload = questions.map((q) => ({
      id: q.id,
      question: q.question,
      answer: selectedAnswers[q.id],
    }));
    await submitClarification(payload);
    setSelectedAnswers({});
  };

  return (
    <div
      role="region"
      aria-label="Confidence-Gated Clarification Loop"
      className="mx-4 mt-3 rounded-2xl border border-amber-400/50 bg-gradient-to-br from-[#183821] to-[#112A18] p-3.5 text-[#F4F6F4] shadow-md"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[#0D2012]">
          <AlertTriangle className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <h3 className="font-display text-xs font-bold text-[#D2F33C]">
              Confidence {scanData.confidence.toFixed(1)}% — Verify {questions.length || 2} Field Clues Before Locking Dosage
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold text-amber-200 border border-amber-400/30">
              <Lock className="h-2.5 w-2.5" />
              <span>Dosage Gated</span>
            </span>
          </div>

          <div className="mt-2.5 space-y-2.5">
            {questions.map((q, idx) => (
              <div key={q.id} className="space-y-1.5">
                <p className="text-[11px] font-medium text-[#F4F6F4]/90">
                  {idx + 1}. {q.question}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {q.options.map((opt) => {
                    const active = selectedAnswers[q.id] === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setSelectedAnswers((prev) => ({ ...prev, [q.id]: opt }))
                        }
                        className={`rounded-lg px-2.5 py-1 text-left text-[11px] font-medium border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#D2F33C] text-[#0D2012] border-[#D2F33C] font-semibold"
                            : "bg-white/5 text-[#F4F6F4]/85 border-white/15 hover:bg-white/10"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={!allAnswered || isClarifying}
            onClick={() => void handleConfirm()}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] px-4 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer disabled:opacity-50"
          >
            {isClarifying ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Refining Diagnosis...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Confirm & Lock Diagnosis</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
