"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  createProceduralAlbedoMap,
  createStaticSurfaceMaps,
} from "./proceduralLeafTextures";
import { getSurfacePointAtUV, type DepthBufferData } from "./leafSurfaceHelper";
import { LesionPins } from "./LesionPins";
import { usePlantStore } from "@/store/usePlantStore";

const TEX_SIZE = 1024;
const SEGMENTS_X = 160;
const SEGMENTS_Y = 160;
const PLANE_W = 1.85;
const PLANE_H = 2.25;

interface BotanicalLeafMeshProps {
  leafGroupRef: React.RefObject<THREE.Group | null>;
  depthBufferRef: React.RefObject<DepthBufferData | null>;
}

interface ReconstructedImages {
  albedoImg: HTMLImageElement;
  veinImg: HTMLImageElement;
  normalMap: THREE.Texture;
  depthBuffer: DepthBufferData;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

export function BotanicalLeafMesh({
  leafGroupRef,
  depthBufferRef,
}: BotanicalLeafMeshProps) {
  const simulationDay = usePlantStore((s) => s.simulationDay);
  const treatmentMode = usePlantStore((s) => s.treatmentMode);
  const isXRayMode = usePlantStore((s) => s.isXRayMode);
  const isPlayingTimeline = usePlantStore((s) => s.isPlayingTimeline);
  const setSimulationDay = usePlantStore((s) => s.setSimulationDay);
  const setIsPlayingTimeline = usePlantStore((s) => s.setIsPlayingTimeline);
  const lesions = usePlantStore((s) => s.scanData.lesions);
  const isHealthy = usePlantStore((s) => Boolean(s.scanData.is_healthy));
  const reconstruction = usePlantStore((s) => s.scanData.reconstruction);

  const [reconData, setReconData] = useState<ReconstructedImages | null>(null);

  // Load real Depth Anything V2 + Sobel/CLAHE images when a leaf is scanned
  useEffect(() => {
    if (!reconstruction) {
      setReconData(null);
      depthBufferRef.current = null;
      return;
    }

    let cancelled = false;
    const texLoader = new THREE.TextureLoader();

    const loadNormalTex = (url: string) =>
      new Promise<THREE.Texture>((resolve, reject) => {
        texLoader.load(
          url,
          (tex) => {
            tex.colorSpace = THREE.NoColorSpace;
            tex.anisotropy = 8;
            tex.needsUpdate = true;
            resolve(tex);
          },
          undefined,
          reject
        );
      });

    const loadDepthBuffer = async (url: string): Promise<DepthBufferData> => {
      const img = await loadImage(url);
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D context unavailable");
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, img.width, img.height);
      return {
        data: imgData.data,
        width: img.width,
        height: img.height,
      };
    };

    Promise.all([
      loadImage(reconstruction.albedo_rgba),
      loadImage(reconstruction.vein_mask),
      loadNormalTex(reconstruction.normal_map),
      loadDepthBuffer(reconstruction.depth_map),
    ])
      .then(([albedoImg, veinImg, normalMap, depthBuffer]) => {
        if (cancelled) {
          normalMap.dispose();
          return;
        }
        depthBufferRef.current = depthBuffer;
        setReconData({ albedoImg, veinImg, normalMap, depthBuffer });
      })
      .catch((err) => {
        console.error("Failed to load reconstructed leaf assets:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [reconstruction, depthBufferRef]);

  useEffect(() => {
    return () => {
      if (reconData) {
        reconData.normalMap.dispose();
      }
    };
  }, [reconData]);

  // Smooth 160x160 CPU Botanical Geometry (zero GPU displacementMap tearing)
  const bladeGeometry = useMemo(() => {
    const geom = new THREE.PlaneGeometry(PLANE_W, PLANE_H, SEGMENTS_X, SEGMENTS_Y);
    const pos = geom.attributes.position;
    const uv = geom.attributes.uv;
    const activeBuffer = reconData?.depthBuffer ?? null;

    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);

      if (activeBuffer) {
        const { position } = getSurfacePointAtUV(u, v, activeBuffer);
        // Gentle botanical arch + central midrib V-fold
        const dx = Math.abs(u - 0.5);
        const arch = Math.sin(v * Math.PI) * 0.08;
        const vFold = dx * 0.09 * Math.sin(v * Math.PI);
        pos.setZ(i, position.z + arch + vFold);
      } else {
        const { position } = getSurfacePointAtUV(u, v, null);
        pos.setZ(i, position.z);
      }
    }

    // Clamp max neighbor vertex Z delta to guarantee tear-free smoothness
    if (activeBuffer) {
      const cols = SEGMENTS_X + 1;
      const rows = SEGMENTS_Y + 1;
      const maxDelta = 0.01;
      for (let pass = 0; pass < 2; pass++) {
        for (let r = 1; r < rows - 1; r++) {
          for (let c = 1; c < cols - 1; c++) {
            const idx = r * cols + c;
            const avg =
              (pos.getZ(idx - 1) +
                pos.getZ(idx + 1) +
                pos.getZ(idx - cols) +
                pos.getZ(idx + cols)) *
              0.25;
            const curr = pos.getZ(idx);
            const clamped = Math.max(avg - maxDelta, Math.min(avg + maxDelta, curr));
            pos.setZ(idx, avg * 0.4 + clamped * 0.6);
          }
        }
      }
    }

    geom.computeVertexNormals();
    return geom;
  }, [reconData]);

  // Procedural woody-green stem/branch + petiole + stipules (for default procedural specimen)
  const petioleGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.96, 0.025),
      new THREE.Vector3(0, -1.16, -0.01),
      new THREE.Vector3(0.02, -1.42, -0.07),
      new THREE.Vector3(0.05, -1.68, -0.15),
    ]);
    return new THREE.TubeGeometry(curve, 36, 0.028, 16, false);
  }, []);

  const branchGeometry = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.18, -1.96, -0.24),
      new THREE.Vector3(0.05, -1.68, -0.15),
      new THREE.Vector3(0.26, -1.42, -0.09),
    ]);
    return new THREE.TubeGeometry(curve, 24, 0.042, 16, false);
  }, []);

  const stipuleLeftGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.03, -1.64, -0.14),
      new THREE.Vector3(-0.07, -1.55, -0.09),
      new THREE.Vector3(-0.14, -1.44, -0.06),
    ]);
    return new THREE.TubeGeometry(curve, 14, 0.012, 8, false);
  }, []);

  const stipuleRightGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, -1.64, -0.14),
      new THREE.Vector3(0.16, -1.54, -0.1),
      new THREE.Vector3(0.22, -1.44, -0.07),
    ]);
    return new THREE.TubeGeometry(curve, 14, 0.012, 8, false);
  }, []);

  // Procedural base maps + offscreen 1024x1024 dynamic canvas texture
  const {
    veinHeightMap,
    veinMaskTexture,
    proceduralAlbedoMap,
    displayCanvas,
    canvasTexture,
    veinScratchCanvas,
  } = useMemo(() => {
    const { veinHeightMap: hMap, veinMaskTexture: vMask } = createStaticSurfaceMaps();
    const pAlbedo = createProceduralAlbedoMap();

    const dCanvas = document.createElement("canvas");
    dCanvas.width = TEX_SIZE;
    dCanvas.height = TEX_SIZE;

    const vScratch = document.createElement("canvas");
    vScratch.width = TEX_SIZE;
    vScratch.height = TEX_SIZE;

    const cTex = new THREE.CanvasTexture(dCanvas);
    cTex.colorSpace = THREE.SRGBColorSpace;
    cTex.anisotropy = 8;

    return {
      veinHeightMap: hMap,
      veinMaskTexture: vMask,
      proceduralAlbedoMap: pAlbedo,
      displayCanvas: dCanvas,
      canvasTexture: cTex,
      veinScratchCanvas: vScratch,
    };
  }, []);

  // Composite Normal (Day 0..14) or X-Ray Vascular texture onto 1024x1024 offscreen canvas
  useEffect(() => {
    const ctx = displayCanvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
    ctx.globalCompositeOperation = "source-over";

    // 1. Draw solid leaf silhouette base (either uploaded photo or procedural leaf)
    const baseSource = reconData
      ? reconData.albedoImg
      : (proceduralAlbedoMap.image as HTMLCanvasElement);
    ctx.drawImage(baseSource, 0, 0, TEX_SIZE, TEX_SIZE);

    const dayNorm = Math.max(0, Math.min(1, simulationDay / 14));
    const isTreated = treatmentMode === "treated";

    if (!isXRayMode) {
      // Normal Mode: composite organic chlorotic & necrotic overlays with source-atop
      if (!isHealthy && lesions.length > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "source-atop";

        for (const lesion of lesions.slice(0, 6)) {
          const cx = lesion.u * TEX_SIZE;
          const cy = (1 - lesion.v) * TEX_SIZE;
          const basePx = Math.max(20, lesion.radius * TEX_SIZE);

          let scale = 1.0;
          let haloAlpha = 0.72;
          let coreAlpha = 0.88;

          if (!isTreated) {
            scale = 1.0 + Math.pow(dayNorm, 1.15) * 2.4;
            haloAlpha = 0.65 + dayNorm * 0.25;
            coreAlpha = 0.82 + dayNorm * 0.14;
          } else {
            const healT = Math.max(0, (simulationDay - 3) / 11);
            scale = 1.08 - healT * 0.72;
            haloAlpha = 0.65 * (1 - healT * 0.85);
            coreAlpha = 0.82 - healT * 0.25;
          }

          const outerR = basePx * scale * 1.45;
          const grad = ctx.createRadialGradient(cx, cy, outerR * 0.08, cx, cy, outerR);
          grad.addColorStop(0.0, `rgba(68, 38, 18, ${coreAlpha.toFixed(2)})`);
          grad.addColorStop(0.45, `rgba(92, 52, 22, ${(coreAlpha * 0.8).toFixed(2)})`);
          grad.addColorStop(0.75, `rgba(218, 190, 32, ${haloAlpha.toFixed(2)})`);
          grad.addColorStop(1.0, "rgba(218, 190, 32, 0)");

          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    } else {
      // X-Ray Vascular Mode: deep translucent scan teal + glowing cyan veins + blockage nodes
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";

      // Deep scan teal fill inside silhouette
      ctx.fillStyle = "#06261E";
      ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

      // Prepare cyan-emerald vein overlay in scratch canvas
      const vCtx = veinScratchCanvas.getContext("2d");
      if (vCtx) {
        vCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
        vCtx.globalCompositeOperation = "source-over";
        const veinSrc = reconData
          ? reconData.veinImg
          : (veinMaskTexture.image as HTMLCanvasElement);
        vCtx.drawImage(veinSrc, 0, 0, TEX_SIZE, TEX_SIZE);
        vCtx.globalCompositeOperation = "source-in";
        vCtx.fillStyle = "#38F5B8";
        vCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

        ctx.globalCompositeOperation = "screen";
        ctx.drawImage(veinScratchCanvas, 0, 0, TEX_SIZE, TEX_SIZE);
      }

      // Draw crimson-amber vascular blockage halos around lesion junctions
      if (!isHealthy && lesions.length > 0) {
        ctx.globalCompositeOperation = "source-atop";
        for (const lesion of lesions.slice(0, 6)) {
          const cx = lesion.u * TEX_SIZE;
          const cy = (1 - lesion.v) * TEX_SIZE;
          const basePx = Math.max(24, lesion.radius * TEX_SIZE);
          const occScale = isTreated
            ? Math.max(0.35, 1.0 - Math.max(0, simulationDay - 3) / 14)
            : 1.0 + dayNorm * 1.8;
          const r = basePx * occScale * 1.35;

          const occGrad = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
          occGrad.addColorStop(0.0, "rgba(255, 59, 36, 0.95)");
          occGrad.addColorStop(0.55, "rgba(255, 148, 28, 0.65)");
          occGrad.addColorStop(1.0, "rgba(255, 59, 36, 0)");

          ctx.fillStyle = occGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    canvasTexture.needsUpdate = true;
  }, [
    displayCanvas,
    canvasTexture,
    veinScratchCanvas,
    reconData,
    proceduralAlbedoMap,
    veinMaskTexture,
    lesions,
    isHealthy,
    simulationDay,
    treatmentMode,
    isXRayMode,
  ]);

  useEffect(() => {
    return () => {
      bladeGeometry.dispose();
    };
  }, [bladeGeometry]);

  useEffect(() => {
    return () => {
      petioleGeometry.dispose();
      branchGeometry.dispose();
      stipuleLeftGeo.dispose();
      stipuleRightGeo.dispose();
      veinHeightMap.dispose();
      veinMaskTexture.dispose();
      proceduralAlbedoMap.dispose();
      canvasTexture.dispose();
    };
  }, [
    petioleGeometry,
    branchGeometry,
    stipuleLeftGeo,
    stipuleRightGeo,
    veinHeightMap,
    veinMaskTexture,
    proceduralAlbedoMap,
    canvasTexture,
  ]);

  const baseRotZ = reconData ? 0.0 : -0.35;
  useFrame(({ clock }, delta) => {
    if (isPlayingTimeline) {
      const nextDay = simulationDay + delta * 1.6;
      if (nextDay >= 14) {
        setSimulationDay(14);
        setIsPlayingTimeline(false);
      } else {
        setSimulationDay(nextDay);
      }
    }

    if (leafGroupRef.current) {
      const t = clock.getElapsedTime();
      leafGroupRef.current.rotation.z = baseRotZ + Math.sin(t * 0.55) * 0.015;
      leafGroupRef.current.position.y = Math.sin(t * 0.8) * 0.01;
    }
  });

  const activeBumpMap = reconData ? reconData.normalMap : veinHeightMap;

  return (
    <group
      ref={leafGroupRef}
      rotation={reconData ? [-0.28, 0.12, 0] : [-0.35, 0.25, -0.35]}
    >
      {/* Clean Standard MeshPhysicalMaterial — Zero onBeforeCompile, Zero displacementMap */}
      <mesh geometry={bladeGeometry} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={canvasTexture}
          bumpMap={activeBumpMap}
          bumpScale={0.025}
          roughness={0.44}
          clearcoat={0.14}
          alphaTest={0.5}
          transparent={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* 3D Pinpoint Directional Lesion Arrows */}
      <LesionPins depthBuffer={reconData?.depthBuffer ?? null} />

      {/* Procedural stem (for default procedural specimen) */}
      {!reconData && (
        <>
          <mesh geometry={petioleGeometry} castShadow receiveShadow>
            <meshPhysicalMaterial
              color={isXRayMode ? "#0a2a1e" : "#447e2d"}
              emissive={isXRayMode ? "#125c42" : "#000000"}
              emissiveIntensity={isXRayMode ? 0.5 : 0}
              roughness={0.5}
              clearcoat={0.12}
            />
          </mesh>
          <mesh geometry={branchGeometry} castShadow receiveShadow>
            <meshPhysicalMaterial
              color={isXRayMode ? "#082017" : "#3a5f27"}
              emissive={isXRayMode ? "#0d4431" : "#000000"}
              emissiveIntensity={isXRayMode ? 0.4 : 0}
              roughness={0.62}
              clearcoat={0.08}
            />
          </mesh>
          <mesh geometry={stipuleLeftGeo} castShadow>
            <meshPhysicalMaterial
              color={isXRayMode ? "#0d3526" : "#4f9436"}
              emissive={isXRayMode ? "#177050" : "#000000"}
              emissiveIntensity={isXRayMode ? 0.45 : 0}
              roughness={0.48}
            />
          </mesh>
          <mesh geometry={stipuleRightGeo} castShadow>
            <meshPhysicalMaterial
              color={isXRayMode ? "#0d3526" : "#4f9436"}
              emissive={isXRayMode ? "#177050" : "#000000"}
              emissiveIntensity={isXRayMode ? 0.45 : 0}
              roughness={0.48}
            />
          </mesh>
        </>
      )}
    </group>
  );
}
