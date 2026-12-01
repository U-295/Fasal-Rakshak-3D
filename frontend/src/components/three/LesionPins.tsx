"use client";

import React, { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { usePlantStore, type LesionItem } from "@/store/usePlantStore";
import {
  getSurfacePointAtUV,
  type DepthBufferData,
} from "./leafSurfaceHelper";

interface SinglePinProps {
  lesion: LesionItem;
  index: number;
  isSelected: boolean;
  depthBuffer: DepthBufferData | null;
  onSelect: (id: string) => void;
}

function SingleLesionPin({
  lesion,
  index,
  isSelected,
  depthBuffer,
  onSelect,
}: SinglePinProps) {
  const [hovered, setHovered] = useState(false);
  const ringRef = useRef<THREE.Mesh>(null);
  const arrowRef = useRef<THREE.Group>(null);

  const { position, quaternion } = useMemo(() => {
    const { position: pos, normal } = getSurfacePointAtUV(
      lesion.u,
      lesion.v,
      depthBuffer
    );
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      normal
    );
    return { position: pos, quaternion: quat };
  }, [lesion.u, lesion.v, depthBuffer]);

  const pinColor = isSelected
    ? "#D2F33C"
    : lesion.severity === "severe"
    ? "#FF5A36"
    : "#F59E0B";

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 3.8 + index) * (isSelected ? 0.16 : 0.09);
      ringRef.current.scale.set(pulse, pulse, 1);
    }
    if (arrowRef.current) {
      arrowRef.current.position.y = 0.13 + Math.sin(t * 3.2 + index) * 0.025;
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(lesion.id);
  };

  return (
    <group position={position} quaternion={quaternion}>
      {/* Glowing pulsing target ring flush on the leaf surface */}
      <mesh
        ref={ringRef}
        position={[0, 0.008, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        <ringGeometry args={[0.026, 0.044, 32]} />
        <meshBasicMaterial
          color={pinColor}
          side={THREE.DoubleSide}
          transparent
          opacity={isSelected ? 1 : 0.88}
        />
      </mesh>

      {/* Hovering 3D conical directional pointer arrow */}
      <group
        ref={arrowRef}
        position={[0, 0.13, 0]}
        onClick={handleClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        {/* Downward-pointing cone tip */}
        <mesh position={[0, -0.045, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.026, 0.055, 20]} />
          <meshStandardMaterial
            color={pinColor}
            emissive={pinColor}
            emissiveIntensity={isSelected ? 0.85 : 0.45}
            roughness={0.25}
          />
        </mesh>
        {/* Sleek shaft */}
        <mesh position={[0, 0.015, 0]}>
          <cylinderGeometry args={[0.007, 0.007, 0.07, 12]} />
          <meshStandardMaterial
            color={pinColor}
            emissive={pinColor}
            emissiveIntensity={0.4}
            roughness={0.3}
          />
        </mesh>

        {/* Floating HTML badge on hover or selection */}
        {(hovered || isSelected) && (
          <Html
            distanceFactor={4}
            position={[0, 0.09, 0]}
            center
            style={{ pointerEvents: "none" }}
          >
            <div className="whitespace-nowrap rounded-full bg-[#112A18]/92 px-3 py-1 text-[11px] font-bold text-[#F4F6F4] shadow-lg border border-white/20 backdrop-blur-md flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: pinColor }}
              />
              <span>
                #{index + 1} · {lesion.label}
              </span>
            </div>
          </Html>
        )}
      </group>
    </group>
  );
}

export function LesionPins({
  depthBuffer,
}: {
  depthBuffer: DepthBufferData | null;
}) {
  const lesions = usePlantStore((s) => s.scanData.lesions);
  const activeLesionId = usePlantStore((s) => s.activeLesionId);
  const setActiveLesionId = usePlantStore((s) => s.setActiveLesionId);

  return (
    <group>
      {lesions.map((lesion, idx) => (
        <SingleLesionPin
          key={lesion.id}
          lesion={lesion}
          index={idx}
          isSelected={activeLesionId === lesion.id}
          depthBuffer={depthBuffer}
          onSelect={setActiveLesionId}
        />
      ))}
    </group>
  );
}
