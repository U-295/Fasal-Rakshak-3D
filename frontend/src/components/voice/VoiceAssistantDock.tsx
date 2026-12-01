"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  Send,
  Square,
  Volume2,
  X,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";
import type { AppLanguage } from "@/lib/i18n";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

const MAX_RECORD_MS = 7000;
const SILENCE_HOLD_MS = 1300;
const SPEECH_RMS_THRESHOLD = 0.03;
const SILENCE_RMS_THRESHOLD = 0.02;

const QUICK_CHIPS: Record<AppLanguage, string[]> = {
  EN: [
    "Where is the disease?",
    "Show X-Ray view",
    "Day 14 untreated",
    "Safe spray dosage?",
  ],
  KN: [
    "ರೋಗ ಎಲ್ಲಿದೆ?",
    "X-Ray ತೋರಿಸಿ",
    "ದಿನ 14 ಚಿಕಿತ್ಸೆ ರಹಿತ",
    "ಸುರಕ್ಷಿತ ಔಷಧ ಪ್ರಮಾಣ?",
  ],
  HI: [
    "बीमारी कहाँ है?",
    "एक्स-रे दिखाओ",
    "दिन 14 अनुपचारित",
    "सुरक्षित छिड़काव मात्रा?",
  ],
};

const LANG_LABEL: Record<AppLanguage, string> = {
  EN: "English",
  KN: "ಕನ್ನಡ",
  HI: "हिंदी",
};

const TTS_LOCALE: Record<AppLanguage, string> = {
  EN: "en-IN",
  KN: "kn-IN",
  HI: "hi-IN",
};

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}

export function VoiceAssistantDock() {
  const language = usePlantStore((s) => s.language);
  const voiceState = usePlantStore((s) => s.voiceState);
  const setVoiceState = usePlantStore((s) => s.setVoiceState);
  const lastTranscript = usePlantStore((s) => s.lastTranscript);
  const lastVoiceReply = usePlantStore((s) => s.lastVoiceReply);
  const processVoiceTranscript = usePlantStore((s) => s.processVoiceTranscript);

  const [isExpanded, setIsExpanded] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [audioLevels, setAudioLevels] = useState<number[]>([0.15, 0.2, 0.15, 0.2, 0.15]);
  const [elapsedSec, setElapsedSec] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const maxTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasSpokenRef = useRef(false);
  const silenceStartRef = useRef<number | null>(null);

  const chips = useMemo(() => QUICK_CHIPS[language] ?? QUICK_CHIPS.EN, [language]);

  const stopRecordingTimersAndMeter = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (maxTimeoutRef.current !== null) {
      clearTimeout(maxTimeoutRef.current);
      maxTimeoutRef.current = null;
    }
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    hasSpokenRef.current = false;
    silenceStartRef.current = null;
    setElapsedSec(0);
    setAudioLevels([0.15, 0.2, 0.15, 0.2, 0.15]);
  };

  const stopActiveCapture = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingTimersAndMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopRecordingTimersAndMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startVadAndMeter = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.65;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const timeData = new Uint8Array(analyser.fftSize);
      const freqData = new Uint8Array(analyser.frequencyBinCount);
      hasSpokenRef.current = false;
      silenceStartRef.current = null;

      const tick = () => {
        // 1. Live RMS mic volume via getByteTimeDomainData for VAD silence auto-stop
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const norm = (timeData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / timeData.length);

        if (rms > SPEECH_RMS_THRESHOLD) {
          hasSpokenRef.current = true;
          silenceStartRef.current = null;
        } else if (hasSpokenRef.current && rms < SILENCE_RMS_THRESHOLD) {
          const now = performance.now();
          if (silenceStartRef.current === null) {
            silenceStartRef.current = now;
          } else if (now - silenceStartRef.current >= SILENCE_HOLD_MS) {
            stopActiveCapture();
            return;
          }
        }

        // 2. 5-bar frequency level meter
        analyser.getByteFrequencyData(freqData);
        const step = Math.max(1, Math.floor(freqData.length / 5));
        const nextBars = Array.from({ length: 5 }, (_, i) => {
          const val = freqData[Math.min(freqData.length - 1, i * step)] ?? 0;
          return Math.max(0.15, Math.min(1, val / 160));
        });
        setAudioLevels(nextBars);

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Non-fatal if AudioContext is unavailable
    }
  };

  const speakReply = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || !text) {
      setVoiceState("idle");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = TTS_LOCALE[language] ?? "en-IN";
    utterance.rate = 0.98;
    utterance.onstart = () => setVoiceState("speaking");
    utterance.onend = () => setVoiceState("idle");
    utterance.onerror = () => setVoiceState("idle");
    window.speechSynthesis.speak(utterance);
  };

  const handleTranscript = async (transcript: string) => {
    setVoiceError(null);
    const res = await processVoiceTranscript(transcript);
    if (res?.spoken_reply) {
      speakReply(res.spoken_reply);
    } else {
      setVoiceError("Voice command router failed — verify backend is reachable.");
      setIsExpanded(true);
      setVoiceState("idle");
    }
  };

  const startWebSpeechFallback = (priorError?: string) => {
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceError(
        priorError || "Whisper unavailable and Web Speech API is unsupported in this browser."
      );
      setIsExpanded(true);
      setVoiceState("idle");
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new SpeechRec() as any;
    recognition.lang = TTS_LOCALE[language] ?? "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setVoiceError(null);
    setVoiceState("listening");

    recognition.onresult = (event: {
      results: ArrayLike<ArrayLike<{ transcript: string }>>;
    }) => {
      const text = event.results?.[0]?.[0]?.transcript ?? "";
      if (text) {
        void handleTranscript(text);
      } else {
        setVoiceError("No speech recognized — try speaking again.");
        setIsExpanded(true);
        setVoiceState("idle");
      }
    };
    recognition.onerror = (ev: { error?: string }) => {
      setVoiceError(
        ev?.error
          ? `Speech recognition error: ${ev.error}`
          : priorError || "Speech recognition failed."
      );
      setIsExpanded(true);
      setVoiceState("idle");
    };
    recognition.start();
  };

  const toggleRecording = async () => {
    setVoiceError(null);

    if (voiceState === "listening") {
      stopActiveCapture();
      return;
    }
    if (voiceState === "processing") return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      startWebSpeechFallback("Microphone recording is unavailable in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      startVadAndMeter(stream);

      const startedAt = Date.now();
      setElapsedSec(0);
      countdownIntervalRef.current = setInterval(() => {
        const secs = Math.min(7, Math.floor((Date.now() - startedAt) / 1000));
        setElapsedSec(secs);
      }, 250);

      maxTimeoutRef.current = setTimeout(() => {
        stopActiveCapture();
      }, MAX_RECORD_MS);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onerror = (ev) => {
        stopRecordingTimersAndMeter();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const errName = (ev as unknown as { error?: { message?: string } })?.error?.message;
        setVoiceError(errName || "MediaRecorder error during audio capture.");
        setIsExpanded(true);
        setVoiceState("idle");
      };

      recorder.onstop = async () => {
        stopRecordingTimersAndMeter();
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const audioBlob = new Blob(chunksRef.current, {
          type: mimeType || "audio/webm",
        });

        if (audioBlob.size < 500) {
          setVoiceError("No audio captured — check your active input microphone");
          setIsExpanded(true);
          setVoiceState("idle");
          return;
        }

        setVoiceState("processing");
        try {
          const langCode = language === "KN" ? "kn" : language === "HI" ? "hi" : "en";
          const formData = new FormData();
          formData.append("file", audioBlob, "voice_query.webm");
          formData.append("language", langCode);

          const res = await fetch(`${API_BASE}/api/voice/transcribe`, {
            method: "POST",
            body: formData,
          });

          if (!res.ok) {
            let errDetail = `Transcription failed (HTTP ${res.status})`;
            try {
              const errJson = await res.json();
              if (errJson?.detail) errDetail = String(errJson.detail);
            } catch {
              // Use HTTP status fallback
            }
            // Zero-Key Web Speech API fallback when Whisper / GROQ_API_KEY is unavailable
            startWebSpeechFallback(errDetail);
            return;
          }

          const data = await res.json();
          if (data.transcript) {
            await handleTranscript(data.transcript);
          } else {
            startWebSpeechFallback("Empty Whisper transcript — switching to browser speech.");
          }
        } catch (err) {
          startWebSpeechFallback(
            err instanceof Error
              ? `Transcription network error: ${err.message}`
              : "Failed to reach /api/voice/transcribe."
          );
        }
      };

      setVoiceState("listening");
      recorder.start(250);
    } catch (err) {
      stopRecordingTimersAndMeter();
      setVoiceError(
        err instanceof Error
          ? `Microphone error: ${err.message}`
          : "Microphone permission denied or no input device found."
      );
      setIsExpanded(true);
      setVoiceState("idle");
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = textInput.trim();
    if (!q || voiceState === "processing") return;
    setTextInput("");
    await handleTranscript(q);
  };

  const statusText =
    voiceState === "listening"
      ? `Listening (${elapsedSec}s / 7s)`
      : voiceState === "processing"
      ? "Analyzing & Moving 3D Camera..."
      : voiceState === "speaking"
      ? "Speaking..."
      : `Voice Twin (${LANG_LABEL[language]})`;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      {/* Visible Error Pill */}
      {voiceError && (
        <div
          role="alert"
          className="flex max-w-[340px] items-center gap-2 rounded-full border border-rose-400/50 bg-rose-600/95 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{voiceError}</span>
          <button
            type="button"
            onClick={() => setVoiceError(null)}
            aria-label="Dismiss voice error"
            className="ml-1 rounded-full p-0.5 hover:bg-white/20 cursor-pointer"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Expandable Mini-Drawer */}
      {isExpanded && (
        <div className="w-[320px] sm:w-[360px] rounded-2xl border border-white/15 bg-[#112A18]/95 p-3.5 text-[#F4F6F4] backdrop-blur-md shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2.5">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-[#D2F33C]">
              Trilingual Voice-to-3D Bridge
            </span>
            {lastVoiceReply && (
              <button
                type="button"
                onClick={() => speakReply(lastVoiceReply)}
                title="Replay audio response"
                className="inline-flex items-center gap-1 rounded-full bg-[#183821] px-2 py-0.5 text-[10px] font-semibold text-[#D2F33C] hover:bg-white/10 cursor-pointer"
              >
                <Volume2 className="h-3 w-3" />
                <span>Replay</span>
              </button>
            )}
          </div>

          {/* Quick Localized Command Chips */}
          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {chips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void handleTranscript(chip)}
                disabled={voiceState === "processing"}
                className="rounded-full bg-[#183821] hover:bg-[#D2F33C] hover:text-[#0D2012] px-2.5 py-1 text-[11px] font-medium text-[#F4F6F4]/90 border border-white/12 transition-colors cursor-pointer disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Last Transcript & Spoken Reply */}
          {(lastTranscript || lastVoiceReply) && (
            <div className="mb-2.5 space-y-1.5 rounded-xl bg-[#0C1F12]/90 p-2.5 text-[11px] border border-white/10">
              {lastTranscript && (
                <p className="text-[#F4F6F4]/70">
                  <strong className="text-[#D2F33C]">Heard:</strong> {lastTranscript}
                </p>
              )}
              {lastVoiceReply && (
                <p className="text-[#F4F6F4]/95 leading-snug">
                  <strong className="text-[#D2F33C]">Reply:</strong> {lastVoiceReply}
                </p>
              )}
            </div>
          )}

          {/* Text Fallback Input */}
          <form onSubmit={handleTextSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={`Type command in ${LANG_LABEL[language]}...`}
              className="flex-1 rounded-full bg-[#0C1F12] px-3 py-1.5 text-xs text-white placeholder:text-white/40 border border-white/15 focus:outline-none focus:border-[#D2F33C]"
            />
            <button
              type="submit"
              disabled={!textInput.trim() || voiceState === "processing"}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#D2F33C] text-[#0D2012] cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Pill Dock with 5-Bar Live Mic Volume Meter, Countdown & Stop & Send */}
      <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#112A18]/95 p-1.5 pl-3 text-[#F4F6F4] backdrop-blur-md shadow-2xl">
        {voiceState === "listening" && (
          <div
            aria-label="Live microphone level meter"
            className="flex h-5 items-end gap-0.5 px-1"
          >
            {audioLevels.map((lvl, idx) => (
              <span
                key={idx}
                style={{ height: `${Math.round(lvl * 100)}%` }}
                className="w-1 rounded-full bg-[#D2F33C] transition-[height] duration-75"
              />
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-semibold text-[#F4F6F4]/90 hover:text-white cursor-pointer"
        >
          <span>{statusText}</span>
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-[#D2F33C]" />
          ) : (
            <ChevronUp className="h-3.5 w-3.5 text-[#D2F33C]" />
          )}
        </button>

        {voiceState === "listening" ? (
          <button
            type="button"
            onClick={stopActiveCapture}
            aria-label="Stop & Send voice recording"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FF5A36] hover:bg-[#e84b28] px-3 py-1.5 text-[11px] font-bold text-white ring-2 ring-[#D2F33C]/50 transition-all cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop &amp; Send</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void toggleRecording()}
            aria-label="Push-to-talk voice assistant"
            className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-all cursor-pointer ${
              voiceState === "speaking"
                ? "bg-[#D2F33C] text-[#0D2012] ring-4 ring-[#D2F33C]/40"
                : "bg-[#D2F33C] text-[#0D2012] hover:scale-105"
            }`}
          >
            {voiceState === "processing" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
