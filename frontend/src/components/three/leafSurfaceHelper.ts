import * as THREE from "three";
import { computeVeinStrength } from "./proceduralLeafTextures";

export const LEAF_PLANE_WIDTH = 1.8;
export const LEAF_PLANE_HEIGHT = 2.2;
export const DEPTH_DISPLACEMENT_SCALE = 0.08;

export interface DepthBufferData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Compute local z-displacement on the 1.8 x 2.2 leaf plane for procedural mode.
 */
export function computeProceduralZ(u: number, v: number): number {
  const dx = u - 0.5;
  const absDx = Math.abs(dx);
  const { midrib, secondary, pillow } = computeVeinStrength(u, v);

  const arch = Math.sin(v * Math.PI) * 0.18 - Math.pow(v, 2.5) * 0.22;
  const vFold = absDx * 0.28 * Math.sin(v * Math.PI * 0.9 + 0.15);
  const curl = -Math.pow(absDx * 2, 2.3) * 0.065 * Math.sin(v * Math.PI);
  const veinRelief = midrib * 0.028 + secondary * 0.014 + pillow * 0.012;
  const wave =
    Math.sin(v * Math.PI * 4.5 + (dx > 0 ? 0.45 : -0.45)) *
    0.016 *
    Math.pow(absDx * 2, 1.4);

  return arch + vFold + curl + veinRelief + wave;
}

/**
 * Sample Depth Anything V2 grayscale buffer (0..1) at normalized (u, v).
 */
export function sampleDepthBuffer(
  buffer: DepthBufferData | null,
  u: number,
  v: number
): number {
  if (!buffer) return computeProceduralZ(u, v);

  const px = Math.min(
    buffer.width - 1,
    Math.max(0, Math.round(u * (buffer.width - 1)))
  );
  const py = Math.min(
    buffer.height - 1,
    Math.max(0, Math.round((1 - v) * (buffer.height - 1)))
  );
  const idx = (py * buffer.width + px) * 4;
  const normalizedDepth = buffer.data[idx] / 255;

  // Smooth edge taper near zero-depth / zero-alpha boundary pixels to prevent edge tearing
  const edgeTaper = Math.min(1, Math.max(0, normalizedDepth / 0.14));
  const subtleArch = Math.sin(v * Math.PI) * 0.04 * edgeTaper;
  return normalizedDepth * DEPTH_DISPLACEMENT_SCALE * edgeTaper + subtleArch;
}

/**
 * Compute exact local 3D surface point (x, y, z) and surface normal on the displaced leaf mesh
 * for any normalized (u, v) in [0, 1]^2.
 */
export function getSurfacePointAtUV(
  u: number,
  v: number,
  depthBuffer: DepthBufferData | null = null
): { position: THREE.Vector3; normal: THREE.Vector3 } {
  const x = (u - 0.5) * LEAF_PLANE_WIDTH;
  const y = (v - 0.5) * LEAF_PLANE_HEIGHT;
  const z = sampleDepthBuffer(depthBuffer, u, v);

  // Finite-difference surface normal in local plane space
  const eps = 0.01;
  const uL = Math.max(0, u - eps);
  const uR = Math.min(1, u + eps);
  const vD = Math.max(0, v - eps);
  const vU = Math.min(1, v + eps);

  const zL = sampleDepthBuffer(depthBuffer, uL, v);
  const zR = sampleDepthBuffer(depthBuffer, uR, v);
  const zD = sampleDepthBuffer(depthBuffer, u, vD);
  const zU = sampleDepthBuffer(depthBuffer, u, vU);

  const dxWorld = (uR - uL) * LEAF_PLANE_WIDTH;
  const dyWorld = (vU - vD) * LEAF_PLANE_HEIGHT;

  const tangentX = new THREE.Vector3(dxWorld, 0, zR - zL);
  const tangentY = new THREE.Vector3(0, dyWorld, zU - zD);
  const normal = new THREE.Vector3().crossVectors(tangentX, tangentY).normalize();

  return {
    position: new THREE.Vector3(x, y, z),
    normal,
  };
}
