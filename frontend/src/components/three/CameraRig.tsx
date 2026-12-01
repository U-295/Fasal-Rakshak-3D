"use client";

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { usePlantStore, type CameraPreset } from "@/store/usePlantStore";
import {
  getSurfacePointAtUV,
  type DepthBufferData,
} from "./leafSurfaceHelper";

export const CAMERA_TARGETS: Record<
  CameraPreset,
  { position: [number, number, number]; target: [number, number, number] }
> = {
  reset: { position: [0, 0.8, 3.1], target: [0, 0, 0] },
  top: { position: [0, 2.95, 0.35], target: [0, 0, 0] },
  macro: { position: [0.22, 0.55, 1.45], target: [0.08, 0.05, 0] },
};

interface CameraRigProps {
  leafGroupRef: React.RefObject<THREE.Group | null>;
  depthBufferRef: React.RefObject<DepthBufferData | null>;
}

export function CameraRig({ leafGroupRef, depthBufferRef }: CameraRigProps) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();

  const cameraPreset = usePlantStore((s) => s.cameraPreset);
  const cameraTrigger = usePlantStore((s) => s.cameraTrigger);
  const activeLesionId = usePlantStore((s) => s.activeLesionId);
  const lesionFocusTrigger = usePlantStore((s) => s.lesionFocusTrigger);
  const lesions = usePlantStore((s) => s.scanData.lesions);

  const animatingRef = useRef(false);
  const desiredPos = useRef(new THREE.Vector3(...CAMERA_TARGETS.reset.position));
  const desiredTarget = useRef(new THREE.Vector3(...CAMERA_TARGETS.reset.target));

  // Preset camera transitions
  useEffect(() => {
    if (cameraTrigger === 0) return;
    const cfg = CAMERA_TARGETS[cameraPreset];
    desiredPos.current.set(...cfg.position);
    desiredTarget.current.set(...cfg.target);
    animatingRef.current = true;
  }, [cameraPreset, cameraTrigger]);

  // Smooth flyTo lesion when activeLesionId is selected
  useEffect(() => {
    if (!activeLesionId || lesionFocusTrigger === 0) return;
    const lesion = lesions.find((l) => l.id === activeLesionId);
    if (!lesion) return;

    const { position: localPos, normal: localNormal } = getSurfacePointAtUV(
      lesion.u,
      lesion.v,
      depthBufferRef.current
    );

    const worldPos = localPos.clone();
    const worldNormal = localNormal.clone();

    if (leafGroupRef.current) {
      leafGroupRef.current.updateMatrixWorld();
      leafGroupRef.current.localToWorld(worldPos);
      const worldQuat = new THREE.Quaternion();
      leafGroupRef.current.getWorldQuaternion(worldQuat);
      worldNormal.applyQuaternion(worldQuat).normalize();
    }

    // Angled macro inspection ~0.85 units away along the surface normal
    const offset = worldNormal
      .clone()
      .multiplyScalar(0.85)
      .add(new THREE.Vector3(0.12, 0.22, 0.15));

    desiredTarget.current.copy(worldPos);
    desiredPos.current.copy(worldPos).add(offset);
    animatingRef.current = true;
  }, [activeLesionId, lesionFocusTrigger, lesions, leafGroupRef, depthBufferRef]);

  useFrame((_, delta) => {
    if (!animatingRef.current || !controlsRef.current) return;

    const lambda = 5.5;
    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredPos.current.x, lambda, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredPos.current.y, lambda, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredPos.current.z, lambda, delta);

    controlsRef.current.target.x = THREE.MathUtils.damp(controlsRef.current.target.x, desiredTarget.current.x, lambda, delta);
    controlsRef.current.target.y = THREE.MathUtils.damp(controlsRef.current.target.y, desiredTarget.current.y, lambda, delta);
    controlsRef.current.target.z = THREE.MathUtils.damp(controlsRef.current.target.z, desiredTarget.current.z, lambda, delta);
    controlsRef.current.update();

    if (
      camera.position.distanceTo(desiredPos.current) < 0.012 &&
      controlsRef.current.target.distanceTo(desiredTarget.current) < 0.012
    ) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.05}
      minDistance={0.65}
      maxDistance={6}
      maxPolarAngle={Math.PI * 0.78}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
}
