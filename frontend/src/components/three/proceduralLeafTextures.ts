import * as THREE from "three";

const TEX_SIZE = 1024;

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Half-width profile of an ovate-acuminate botanical leaf with crisp serrated margins.
 * v in [0, 1] where 0 = base (petiole junction), 1 = apex.
 */
export function leafHalfWidth(v: number): number {
  if (v < 0.04 || v > 0.96) return 0;
  const t = (v - 0.04) / 0.92;
  const baseCurve = Math.sin(Math.pow(t, 0.7) * Math.PI);
  const tipTaper = Math.pow(1 - t * 0.24, 0.55);
  const baseWidth = 0.43 * baseCurve * tipTaper;

  const serrationMask = Math.sin(t * Math.PI);
  const teethFreq = 30;
  const saw = ((t * teethFreq) % 1) - 0.5;
  const serration = 0.018 * (1 - Math.abs(saw) * 1.45) * serrationMask;

  return Math.max(0, baseWidth + serration);
}

/**
 * Compute vein strengths at normalized (u, v) in [0, 1]^2.
 */
export function computeVeinStrength(u: number, v: number): {
  midrib: number;
  secondary: number;
  tertiary: number;
  pillow: number;
} {
  const dx = Math.abs(u - 0.5);
  const side = u >= 0.5 ? 1 : -1;
  const hw = leafHalfWidth(v);
  if (hw <= 0.001 || dx > hw) {
    return { midrib: 0, secondary: 0, tertiary: 0, pillow: 0 };
  }

  // Prominent central midrib tapering from base to apex
  const midribRadius = 0.022 * (1 - v * 0.76) + 0.0035;
  const midrib = Math.exp(-Math.pow(dx / midribRadius, 2));

  // 7 pairs of arcuate-ascending secondary lateral veins
  let secondary = 0;
  const numPairs = 7;
  for (let i = 0; i < numPairs; i++) {
    const originV = 0.11 + i * 0.112 + (side > 0 ? 0.016 : 0);
    if (v < originV - 0.02) continue;

    const normDist = dx / Math.max(0.05, hw);
    const veinV = originV + 0.2 * Math.pow(normDist, 0.85) + 0.04 * normDist * normDist;
    const distToVein = Math.abs(v - veinV);
    const veinWidth = (0.009 - i * 0.0006) * (1 - normDist * 0.5);
    const strength = Math.exp(-Math.pow(distToVein / Math.max(0.0028, veinWidth), 2));
    if (strength > secondary) secondary = strength;
  }

  // Fine tertiary reticulate vein network
  const n1 = valueNoise(u * 46, v * 56);
  const n2 = valueNoise(u * 90 + 17, v * 108 + 9);
  const ridge1 = 1 - Math.abs(n1 * 2 - 1);
  const ridge2 = 1 - Math.abs(n2 * 2 - 1);
  const tertiary = Math.pow(ridge1, 5) * 0.55 + Math.pow(ridge2, 6) * 0.45;

  const normDx = hw > 0.0001 ? Math.min(1, dx / hw) : 0;
  const pillow = Math.sin(normDx * Math.PI) * 0.18;

  return { midrib, secondary, tertiary, pillow };
}

interface LesionSpot {
  u: number;
  v: number;
  radius: number;
  onsetDay: number;
}

const LESION_SPOTS: LesionSpot[] = [
  { u: 0.64, v: 0.42, radius: 0.038, onsetDay: 0 },
  { u: 0.35, v: 0.54, radius: 0.032, onsetDay: 0 },
  { u: 0.59, v: 0.63, radius: 0.028, onsetDay: 2 },
  { u: 0.39, v: 0.34, radius: 0.035, onsetDay: 4 },
  { u: 0.68, v: 0.52, radius: 0.030, onsetDay: 6 },
  { u: 0.31, v: 0.46, radius: 0.029, onsetDay: 8 },
  { u: 0.54, v: 0.74, radius: 0.025, onsetDay: 10 },
];

/**
 * Create static 1024x1024 venation bump/height map, roughness map, and vein mask texture
 * (bright white central midrib + primary/secondary lateral veins on a black background).
 */
export function createStaticSurfaceMaps(): {
  veinHeightMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  veinMaskTexture: THREE.CanvasTexture;
} {
  const heightCanvas = document.createElement("canvas");
  heightCanvas.width = TEX_SIZE;
  heightCanvas.height = TEX_SIZE;
  const hCtx = heightCanvas.getContext("2d")!;
  hCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = TEX_SIZE;
  roughCanvas.height = TEX_SIZE;
  const rCtx = roughCanvas.getContext("2d")!;
  rCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const veinCanvas = document.createElement("canvas");
  veinCanvas.width = TEX_SIZE;
  veinCanvas.height = TEX_SIZE;
  const vCtx = veinCanvas.getContext("2d")!;
  vCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  const vImg = vCtx.createImageData(TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = 1 - y / (TEX_SIZE - 1);
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / (TEX_SIZE - 1);
      const { midrib, secondary, tertiary, pillow } = computeVeinStrength(u, v);

      const h = Math.min(
        1,
        Math.max(
          0,
          0.35 + midrib * 0.48 + secondary * 0.28 + tertiary * 0.1 + pillow * 0.08
        )
      );

      // Waxy cuticle on lamina (smoother = darker roughness), slightly more matte on veins
      const rough = Math.min(
        1,
        Math.max(0.25, 0.42 + midrib * 0.22 + secondary * 0.14 - tertiary * 0.05)
      );

      // Vein mask: bright white midrib + primary/secondary lateral veins on black background
      const veinMask = Math.min(
        1,
        Math.max(0, midrib * 1.0 + secondary * 0.88 + tertiary * 0.22)
      );

      const p = (y * TEX_SIZE + x) * 4;
      const hByte = Math.round(h * 255);
      hImg.data[p] = hByte;
      hImg.data[p + 1] = hByte;
      hImg.data[p + 2] = hByte;
      hImg.data[p + 3] = 255;

      const rByte = Math.round(rough * 255);
      rImg.data[p] = rByte;
      rImg.data[p + 1] = rByte;
      rImg.data[p + 2] = rByte;
      rImg.data[p + 3] = 255;

      const vByte = Math.round(veinMask * 255);
      vImg.data[p] = vByte;
      vImg.data[p + 1] = vByte;
      vImg.data[p + 2] = vByte;
      vImg.data[p + 3] = 255;
    }
  }

  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  vCtx.putImageData(vImg, 0, 0);

  const veinHeightMap = new THREE.CanvasTexture(heightCanvas);
  veinHeightMap.colorSpace = THREE.NoColorSpace;
  veinHeightMap.anisotropy = 8;
  veinHeightMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = 8;
  roughnessMap.needsUpdate = true;

  const veinMaskTexture = new THREE.CanvasTexture(veinCanvas);
  veinMaskTexture.colorSpace = THREE.NoColorSpace;
  veinMaskTexture.anisotropy = 8;
  veinMaskTexture.needsUpdate = true;

  return { veinHeightMap, roughnessMap, veinMaskTexture };
}

/**
 * Paint 1024x1024 Albedo map (transparent outside serrated silhouette, opaque inside)
 * and X-Ray Vascular map parameterized by timelineDay (0..14) and treatmentMode.
 */
export function updateLeafAlbedoCanvas(
  albedoCanvas: HTMLCanvasElement,
  xrayCanvas: HTMLCanvasElement,
  timelineDay: number,
  treated: boolean
): void {
  const ctx = albedoCanvas.getContext("2d")!;
  const xCtx = xrayCanvas.getContext("2d")!;

  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  xCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);
  const xImg = xCtx.createImageData(TEX_SIZE, TEX_SIZE);

  const progression = treated
    ? Math.max(0.08, 0.25 - (timelineDay / 14) * 0.17)
    : 0.24 + (timelineDay / 14) * 0.85;

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = 1 - y / (TEX_SIZE - 1);
    const hw = leafHalfWidth(v);

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / (TEX_SIZE - 1);
      const dx = Math.abs(u - 0.5);
      const p = (y * TEX_SIZE + x) * 4;

      if (hw <= 0.001 || dx > hw) {
        // Fully transparent outside leaf silhouette
        img.data[p] = 0;
        img.data[p + 1] = 0;
        img.data[p + 2] = 0;
        img.data[p + 3] = 0;

        xImg.data[p] = 0;
        xImg.data[p + 1] = 0;
        xImg.data[p + 2] = 0;
        xImg.data[p + 3] = 0;
        continue;
      }

      const edgeRatio = dx / hw;
      const { midrib, secondary, tertiary } = computeVeinStrength(u, v);
      const cellNoise = valueNoise(u * 26, v * 26);

      // Rich botanical chlorophyll greens (#3E8E22 = rgb(62,142,34) to #67B932 = rgb(103,185,50))
      const gradT = Math.min(1, Math.max(0, edgeRatio * 0.45 + v * 0.55));
      let r = 62 + gradT * 41 + cellNoise * 10;
      let g = 142 + gradT * 43 + cellNoise * 12;
      let b = 34 + gradT * 16 + cellNoise * 6;

      // Prominent lighter chartreuse-green midrib and lateral venation
      const veinMix = Math.min(1, midrib * 0.88 + secondary * 0.62 + tertiary * 0.18);
      r = r * (1 - veinMix) + 158 * veinMix;
      g = g * (1 - veinMix) + 212 * veinMix;
      b = b * (1 - veinMix) + 84 * veinMix;

      // Subtle deeper rim along serrations
      if (edgeRatio > 0.94) {
        const rimT = (edgeRatio - 0.94) / 0.06;
        r *= 1 - rimT * 0.2;
        g *= 1 - rimT * 0.16;
      }

      // Early-stage & progressing target spots (Alternaria concentric rings)
      let lesionHighlight = 0;
      for (let i = 0; i < LESION_SPOTS.length; i++) {
        const spot = LESION_SPOTS[i];
        if (!treated && timelineDay < spot.onsetDay) continue;
        if (treated && i > 2) continue;

        const du = u - spot.u;
        const dv = (v - spot.v) * 1.25;
        const dist = Math.sqrt(du * du + dv * dv);
        const activeRadius = spot.radius * (0.65 + progression * 0.85);

        if (dist < activeRadius * 1.45) {
          const normD = dist / activeRadius;
          if (normD < 0.45) {
            const coreT = 1 - normD / 0.45;
            r = r * (1 - coreT * 0.85) + 74 * (coreT * 0.85);
            g = g * (1 - coreT * 0.85) + 48 * (coreT * 0.85);
            b = b * (1 - coreT * 0.85) + 28 * (coreT * 0.85);
            lesionHighlight = Math.max(lesionHighlight, coreT);
          } else if (normD < 1.0) {
            const ringT = 1 - Math.abs(normD - 0.72) / 0.28;
            r = r * (1 - ringT * 0.65) + 168 * (ringT * 0.65);
            g = g * (1 - ringT * 0.65) + 126 * (ringT * 0.65);
            b = b * (1 - ringT * 0.65) + 46 * (ringT * 0.65);
            lesionHighlight = Math.max(lesionHighlight, ringT * 0.7);
          } else {
            const haloT = 1 - (normD - 1.0) / 0.45;
            r = r * (1 - haloT * 0.48) + 216 * (haloT * 0.48);
            g = g * (1 - haloT * 0.48) + 224 * (haloT * 0.48);
            b = b * (1 - haloT * 0.48) + 64 * (haloT * 0.48);
          }
        }
      }

      img.data[p] = Math.min(255, Math.max(0, Math.round(r)));
      img.data[p + 1] = Math.min(255, Math.max(0, Math.round(g)));
      img.data[p + 2] = Math.min(255, Math.max(0, Math.round(b)));
      img.data[p + 3] = 255;

      // X-Ray Vascular View map
      const vGlow = Math.min(1, midrib * 1.1 + secondary * 0.9 + tertiary * 0.45);
      const xr = 16 + vGlow * 195 + lesionHighlight * 220;
      const xg = 48 + vGlow * 202 - lesionHighlight * 30;
      const xb = 36 + vGlow * 80 + lesionHighlight * 20;

      xImg.data[p] = Math.min(255, Math.max(0, Math.round(xr)));
      xImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(xg)));
      xImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(xb)));
      xImg.data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  xCtx.putImageData(xImg, 0, 0);
}

/**
 * Paint a static 1024x1024 healthy botanical chlorophyll base albedo map
 * (transparent outside serrated silhouette, opaque inside).
 * Day 0 -> Day 14 lesion progression, recovery, and X-Ray overlays are rendered
 * dynamically on the GPU via custom GLSL shaders in BotanicalLeafMesh.tsx.
 */
export function createProceduralAlbedoMap(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  const img = ctx.createImageData(TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = 1 - y / (TEX_SIZE - 1);
    const hw = leafHalfWidth(v);

    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / (TEX_SIZE - 1);
      const dx = Math.abs(u - 0.5);
      const p = (y * TEX_SIZE + x) * 4;

      if (hw <= 0.001 || dx > hw) {
        img.data[p] = 0;
        img.data[p + 1] = 0;
        img.data[p + 2] = 0;
        img.data[p + 3] = 0;
        continue;
      }

      const edgeRatio = dx / hw;
      const { midrib, secondary, tertiary } = computeVeinStrength(u, v);
      const cellNoise = valueNoise(u * 26, v * 26);

      const gradT = Math.min(1, Math.max(0, edgeRatio * 0.45 + v * 0.55));
      let r = 62 + gradT * 41 + cellNoise * 10;
      let g = 142 + gradT * 43 + cellNoise * 12;
      let b = 34 + gradT * 16 + cellNoise * 6;

      const veinMix = Math.min(1, midrib * 0.88 + secondary * 0.62 + tertiary * 0.18);
      r = r * (1 - veinMix) + 158 * veinMix;
      g = g * (1 - veinMix) + 212 * veinMix;
      b = b * (1 - veinMix) + 84 * veinMix;

      if (edgeRatio > 0.94) {
        const rimT = (edgeRatio - 0.94) / 0.06;
        r *= 1 - rimT * 0.2;
        g *= 1 - rimT * 0.16;
      }

      img.data[p] = Math.min(255, Math.max(0, Math.round(r)));
      img.data[p + 1] = Math.min(255, Math.max(0, Math.round(g)));
      img.data[p + 2] = Math.min(255, Math.max(0, Math.round(b)));
      img.data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
