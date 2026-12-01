"use client";

import React, { Suspense, useRef } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import {
  Center,
  ContactShadows,
  Environment,
  Lightformer,
} from "@react-three/drei";
import { BotanicalLeafMesh } from "./BotanicalLeafMesh";
import { CameraRig, CAMERA_TARGETS } from "./CameraRig";
import type { DepthBufferData } from "./leafSurfaceHelper";
import { computeSimulationMetrics, usePlantStore } from "@/store/usePlantStore";
import { UI_COPY } from "@/lib/i18n";
import { Maximize2, RotateCcw, ScanSearch } from "lucide-react";

export function StudioStage() {
  const language = usePlantStore((s) => s.language);
  const cameraPreset = usePlantStore((s) => s.cameraPreset);
  const triggerCameraPreset = usePlantStore((s) => s.triggerCameraPreset);
  const hasReconstruction = usePlantStore((s) => Boolean(s.scanData.reconstruction));
  const isXRayMode = usePlantStore((s) => s.isXRayMode);
  const simulationDay = usePlantStore((s) => s.simulationDay);
  const treatmentMode = usePlantStore((s) => s.treatmentMode);
  const lesions = usePlantStore((s) => s.scanData.lesions);

  const leafGroupRef = useRef<THREE.Group | null>(null);
  const depthBufferRef = useRef<DepthBufferData | null>(null);

  const copy = UI_COPY[language];
  const metrics = computeSimulationMetrics(lesions, simulationDay, treatmentMode);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-[24px] bg-[#E6EAE7] border border-[#DCE2DD] shadow-inner">
      {/* Top-Left Studio Specimen Tag */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 flex items-center gap-2 rounded-full bg-[#112A18]/85 px-3.5 py-1.5 text-xs font-medium text-[#F4F6F4] backdrop-blur-md border border-white/15">
        <span className="h-2 w-2 rounded-full bg-[#D2F33C] animate-pulse" />
        <span className="tracking-wide uppercase font-display text-[11px]">
          {hasReconstruction
            ? "Depth Anything V2 Twin · 256×256 Mesh"
            : "3D Twin Viewport · 256×256 Mesh · 1024px PBR"}
        </span>
      </div>

      {/* Top-Left X-Ray Vascular Legend Overlay */}
      {isXRayMode && (
        <div
          role="region"
          aria-label="X-Ray Vascular Legend"
          className="pointer-events-none absolute top-14 left-4 z-10 w-64 rounded-2xl bg-[#071D15]/88 p-3 text-xs text-[#F4F6F4] backdrop-blur-md border border-[#22F5B8]/35 shadow-xl"
        >
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
            <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[#22F5B8]">
              X-Ray Vascular Telemetry
            </span>
            <span className="h-1.5 w-1.5 rounded-full bg-[#22F5B8] animate-ping" />
          </div>

          <div className="space-y-2 text-[11px]">
            <div className="flex items-start gap-2">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#38F5B8] shadow-[0_0_8px_#38F5B8]" />
              <span className="text-[#F4F6F4]/90 leading-snug">
                Active Xylem / Phloem Nutrient Flow
              </span>
            </div>
            <div className="flex items-start gap-2">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#FF4D2E] shadow-[0_0_8px_#FF9E1A] animate-pulse" />
              <span className="text-[#F4F6F4]/90 leading-snug">
                Fungal / Pest Vascular Occlusion
              </span>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/5 px-2.5 py-1.5 border border-white/10">
            <span className="text-[10px] uppercase tracking-wide text-[#F4F6F4]/70">
              Vascular Transport Efficiency
            </span>
            <span
              className={`font-display text-xs font-bold ${
                metrics.vascularFlowPercent < 55
                  ? "text-amber-300"
                  : "text-[#22F5B8]"
              }`}
            >
              {metrics.vascularFlowPercent}%
            </span>
          </div>
        </div>
      )}

      {/* Top-Right Camera Preset Buttons */}
      <div className="absolute top-4 right-4 z-10 flex flex-wrap items-center gap-1.5 rounded-full bg-[#112A18]/85 p-1.5 backdrop-blur-md border border-white/15">
        <button
          type="button"
          onClick={() => triggerCameraPreset("reset")}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
            cameraPreset === "reset"
              ? "bg-[#D2F33C] text-[#0D2012]"
              : "text-[#F4F6F4]/85 hover:text-white hover:bg-white/10"
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{copy.cameraPresets.reset}</span>
        </button>
        <button
          type="button"
          onClick={() => triggerCameraPreset("top")}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
            cameraPreset === "top"
              ? "bg-[#D2F33C] text-[#0D2012]"
              : "text-[#F4F6F4]/85 hover:text-white hover:bg-white/10"
          }`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>{copy.cameraPresets.top}</span>
        </button>
        <button
          type="button"
          onClick={() => triggerCameraPreset("macro")}
          className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
            cameraPreset === "macro"
              ? "bg-[#D2F33C] text-[#0D2012]"
              : "text-[#F4F6F4]/85 hover:text-white hover:bg-white/10"
          }`}
        >
          <ScanSearch className="h-3.5 w-3.5" />
          <span>{copy.cameraPresets.macro}</span>
        </button>
      </div>

      {/* React Three Fiber Canvas */}
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: CAMERA_TARGETS.reset.position, fov: 38, near: 0.1, far: 50 }}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
      >
        <color attach="background" args={["#E6EAE7"]} />

        <ambientLight intensity={0.6} />
        <directionalLight
          position={[4, 6, 5]}
          intensity={1.8}
          color="#fffdf8"
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-near={0.5}
          shadow-camera-far={16}
          shadow-camera-left={-2.5}
          shadow-camera-right={2.5}
          shadow-camera-top={2.5}
          shadow-camera-bottom={-2.5}
          shadow-bias={-0.0005}
        />

        <Environment resolution={256}>
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#ffffff"
            position={[0, 5, 1]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[6, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.5}
            color="#fff3dc"
            position={[4.5, 2.5, 3]}
            rotation={[0, -Math.PI / 3, 0]}
            scale={[4, 4, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.8}
            color="#cfe8ff"
            position={[-4.5, 2, -3.5]}
            rotation={[0, Math.PI * 0.72, 0]}
            scale={[5, 3.5, 1]}
          />
        </Environment>

        <Suspense fallback={null}>
          <Center>
            <BotanicalLeafMesh
              leafGroupRef={leafGroupRef}
              depthBufferRef={depthBufferRef}
            />
          </Center>
          <ContactShadows
            position={[0, -1.05, 0]}
            opacity={0.35}
            scale={5}
            blur={2.2}
            far={2.5}
            color="#112A18"
          />
        </Suspense>

        <CameraRig leafGroupRef={leafGroupRef} depthBufferRef={depthBufferRef} />
      </Canvas>
    </div>
  );
}
