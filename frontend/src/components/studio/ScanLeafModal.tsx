"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Upload,
  X,
  RefreshCw,
  Image as ImageIcon,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { usePlantStore } from "@/store/usePlantStore";

type ModalMode = "upload" | "camera";

export function ScanLeafModal() {
  const isOpen = usePlantStore((s) => s.isScanModalOpen);
  const setScanModalOpen = usePlantStore((s) => s.setScanModalOpen);
  const capturedImagePreview = usePlantStore((s) => s.capturedImagePreview);
  const setCapturedImagePreview = usePlantStore((s) => s.setCapturedImagePreview);
  const analyzeLeafFile = usePlantStore((s) => s.analyzeLeafFile);
  const isScanning = usePlantStore((s) => s.isScanning);
  const scanStep = usePlantStore((s) => s.scanStep);
  const scanError = usePlantStore((s) => s.scanError);

  const [mode, setMode] = useState<ModalMode>("upload");
  const [isDragging, setIsDragging] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    stopCamera();
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError("Camera API is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsStreaming(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Camera access denied or unavailable: ${err.message}`
          : "Unable to access camera."
      );
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    if (mode === "camera") {
      startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [isOpen, mode, startCamera, stopCamera]);

  if (!isOpen) return null;

  const processFile = async (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCapturedImagePreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
    await analyzeLeafFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    setCapturedImagePreview(dataUrl);
    stopCamera();
    setMode("upload");

    canvas.toBlob(
      (blob) => {
        if (blob) {
          const file = new File([blob], "webcam-leaf.jpg", {
            type: "image/jpeg",
          });
          void analyzeLeafFile(file);
        }
      },
      "image/jpeg",
      0.92
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upload Photo or Capture Webcam"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2012]/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-[24px] border border-white/15 bg-[#112A18] text-[#F4F6F4] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/12 px-6 py-4">
          <div>
            <h2 className="font-display-tight text-lg font-bold text-white">
              Scan Leaf Specimen
            </h2>
            <p className="text-xs text-[#F4F6F4]/65">
              Reconstruct 3D Depth Anything V2 twin & pinpoint lesions
            </p>
          </div>
          <button
            type="button"
            disabled={isScanning}
            onClick={() => setScanModalOpen(false)}
            aria-label="Close modal"
            className="rounded-full bg-[#183821] p-2 text-[#F4F6F4]/80 hover:text-white border border-white/12 disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="inline-flex rounded-full bg-[#0C1F12] p-1 border border-white/12">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => setMode("upload")}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === "upload"
                  ? "bg-[#D2F33C] text-[#0D2012]"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Photo</span>
            </button>
            <button
              type="button"
              disabled={isScanning}
              onClick={() => setMode("camera")}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                mode === "camera"
                  ? "bg-[#D2F33C] text-[#0D2012]"
                  : "text-[#F4F6F4]/75 hover:text-white"
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Capture Webcam</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {mode === "upload" ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isScanning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => {
                if (!isScanning) fileInputRef.current?.click();
              }}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                isScanning ? "cursor-wait" : "cursor-pointer"
              } ${
                isDragging
                  ? "border-[#D2F33C] bg-[#183821]"
                  : "border-white/20 bg-[#183821]/60 hover:border-[#D2F33C]/60"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void processFile(file);
                }}
              />

              {isScanning ? (
                <div className="py-8 space-y-3">
                  <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#D2F33C]" />
                  <p className="text-sm font-bold text-white">{scanStep}</p>
                  <p className="text-xs text-[#F4F6F4]/65">
                    Executing Groq Vision (qwen/qwen3.8-27b), 3D reconstruction &amp; Pinecone ICAR RAG...
                  </p>
                </div>
              ) : capturedImagePreview ? (
                <div className="w-full space-y-3">
                  <div className="relative mx-auto h-48 w-full overflow-hidden rounded-xl border border-white/15 bg-black/30">
                    <img
                      src={capturedImagePreview}
                      alt="Uploaded leaf specimen"
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <p className="text-xs text-[#F4F6F4]/75">
                    Click or drop another leaf photo to re-scan
                  </p>
                </div>
              ) : (
                <div className="py-6 space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#112A18] border border-white/15 text-[#D2F33C]">
                    <ImageIcon className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Drag & drop a leaf photo here, or click to browse
                    </p>
                    <p className="mt-1 text-xs text-[#F4F6F4]/60">
                      Automatically strips background, estimates 3D depth & maps lesions
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative flex h-64 w-full items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-[#0C1F12]">
                {cameraError ? (
                  <div className="px-6 text-center space-y-3">
                    <p className="text-sm font-medium text-amber-300">{cameraError}</p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#183821] px-4 py-1.5 text-xs font-semibold text-white border border-white/15 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Camera
                    </button>
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!isStreaming || isScanning}
                  onClick={captureFrame}
                  className="flex items-center gap-2 rounded-full bg-[#D2F33C] hover:bg-[#C2E625] disabled:opacity-40 px-5 py-2 text-xs font-bold text-[#0D2012] transition-colors cursor-pointer"
                >
                  <Camera className="h-4 w-4" />
                  <span>Capture & Reconstruct 3D</span>
                </button>
              </div>
            </div>
          )}

          {scanError && (
            <div className="flex items-center gap-2 rounded-xl bg-red-950/60 border border-red-400/40 px-4 py-2.5 text-xs text-red-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
              <span>{scanError}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/12 bg-[#0C1F12]/60 px-6 py-3.5 text-xs">
          <span className="text-[#F4F6F4]/60">
            Endpoint: <code className="text-[#D2F33C]">POST /api/analyze-leaf</code>
          </span>
          <div className="flex items-center gap-2">
            {capturedImagePreview && !isScanning && (
              <button
                type="button"
                onClick={() => setCapturedImagePreview(null)}
                className="rounded-full px-3.5 py-1.5 font-semibold text-[#F4F6F4]/75 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              disabled={isScanning}
              onClick={() => setScanModalOpen(false)}
              className="rounded-full bg-[#D2F33C] hover:bg-[#C2E625] disabled:opacity-40 px-4 py-1.5 font-bold text-[#0D2012] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
