from __future__ import annotations

import base64
import io
import logging
from typing import Optional

import cv2
import numpy as np
from PIL import Image

from app.models.diagnostics import ReconstructionMaps

logger = logging.getLogger(__name__)

TARGET_SIZE = 1024
_depth_pipeline = None
_depth_pipeline_attempted = False


def _encode_png_data_url(image: Image.Image) -> str:
    buf = io.BytesIO()
    image.save(buf, format="PNG", optimize=True)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"


def _border_sampled_grabcut(rgb: np.ndarray) -> np.ndarray:
    """
    Sample median RGB of the 10px outer border, compute Euclidean color distance (dist > 32),
    refine with cv2.grabCut, and return a binary uint8 foreground mask (0 or 255).
    """
    h, w = rgb.shape[:2]
    border_px = min(10, max(1, min(h, w) // 10))
    border_samples = np.concatenate(
        [
            rgb[:border_px, :, :].reshape(-1, 3),
            rgb[-border_px:, :, :].reshape(-1, 3),
            rgb[:, :border_px, :].reshape(-1, 3),
            rgb[:, -border_px:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    bg_median = np.median(border_samples, axis=0).astype(np.float32)
    dist = np.linalg.norm(rgb.astype(np.float32) - bg_median[None, None, :], axis=2)

    gc_mask = np.full((h, w), cv2.GC_PR_BGD, dtype=np.uint8)
    gc_mask[dist > 32.0] = cv2.GC_PR_FGD
    gc_mask[dist > 60.0] = cv2.GC_FGD
    gc_mask[:border_px, :] = cv2.GC_BGD
    gc_mask[-border_px:, :] = cv2.GC_BGD
    gc_mask[:, :border_px] = cv2.GC_BGD
    gc_mask[:, -border_px:] = cv2.GC_BGD

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)

    try:
        cv2.grabCut(rgb, gc_mask, None, bgd_model, fgd_model, 4, cv2.GC_INIT_WITH_MASK)
        fg_mask = np.where(
            (gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0
        ).astype(np.uint8)
    except Exception:
        fg_mask = np.where(dist > 32.0, 255, 0).astype(np.uint8)

    if np.count_nonzero(fg_mask) < (h * w * 0.04):
        fg_mask = np.where(dist > 24.0, 255, 0).astype(np.uint8)
    if np.count_nonzero(fg_mask) < (h * w * 0.03):
        fg_mask = np.full((h, w), 255, dtype=np.uint8)
    return fg_mask


def _fill_solid_leaf_mask(mask: np.ndarray) -> np.ndarray:
    """
    Step B: Binarize (0/255), close with 25x25 elliptical kernel, keep ONLY the single
    largest external contour, and fill its interior with 255 (zero holes).
    """
    bin_mask = np.where(mask > 60, 255, 0).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
    closed = cv2.morphologyEx(bin_mask, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return bin_mask

    largest = max(contours, key=cv2.contourArea)
    solid = np.zeros_like(bin_mask)
    cv2.drawContours(solid, [largest], -1, 255, thickness=cv2.FILLED)
    return solid


def _get_depth_pipeline():
    """Lazy-load Depth Anything V2 Small singleton once in memory."""
    global _depth_pipeline, _depth_pipeline_attempted
    if _depth_pipeline_attempted:
        return _depth_pipeline
    _depth_pipeline_attempted = True
    try:
        import torch
        from transformers import pipeline  # type: ignore

        device = 0 if torch.cuda.is_available() else -1
        _depth_pipeline = pipeline(
            task="depth-estimation",
            model="depth-anything/Depth-Anything-V2-Small-hf",
            device=device,
        )
    except Exception as exc:
        logger.info("Depth Anything V2 unavailable (%s); using distance-transform arch.", exc)
        _depth_pipeline = None
    return _depth_pipeline


def _crop_and_center_to_1024(
    rgb: np.ndarray,
    solid_mask: np.ndarray,
    raw_depth: Optional[np.ndarray],
) -> tuple[Image.Image, np.ndarray, Optional[np.ndarray]]:
    """
    Crop tightly around the solid leaf bounding box with 12% padding, resize onto
    a 1024x1024 square canvas, and explicitly set rgba[:, :, 3] = cropped_solid_mask.
    """
    h, w = solid_mask.shape
    ys, xs = np.where(solid_mask > 128)
    if len(xs) == 0 or len(ys) == 0:
        cx0, cy0, cx1, cy1 = 0, 0, w, h
    else:
        x_min, x_max = int(xs.min()), int(xs.max())
        y_min, y_max = int(ys.min()), int(ys.max())
        bw = x_max - x_min + 1
        bh = y_max - y_min + 1
        pad_x = int(bw * 0.12)
        pad_y = int(bh * 0.12)
        cx0 = max(0, x_min - pad_x)
        cy0 = max(0, y_min - pad_y)
        cx1 = min(w, x_max + pad_x)
        cy1 = min(h, y_max + pad_y)

    crop_rgb = Image.fromarray(rgb[cy0:cy1, cx0:cx1], mode="RGB")
    crop_mask = Image.fromarray(solid_mask[cy0:cy1, cx0:cx1], mode="L")

    max_dim = int(TARGET_SIZE * 0.86)
    scale = min(max_dim / max(1, crop_rgb.width), max_dim / max(1, crop_rgb.height))
    new_w = max(1, int(crop_rgb.width * scale))
    new_h = max(1, int(crop_rgb.height * scale))
    paste_x = (TARGET_SIZE - new_w) // 2
    paste_y = (TARGET_SIZE - new_h) // 2

    resized_rgb = crop_rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
    resized_mask = crop_mask.resize((new_w, new_h), Image.Resampling.NEAREST)

    canvas_rgb = np.zeros((TARGET_SIZE, TARGET_SIZE, 3), dtype=np.uint8)
    canvas_rgb[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = np.array(resized_rgb)

    canvas_mask = np.zeros((TARGET_SIZE, TARGET_SIZE), dtype=np.uint8)
    canvas_mask[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = np.array(resized_mask)
    # Re-guarantee 100% solid interior mask (0 or 255)
    cropped_solid_mask = _fill_solid_leaf_mask(canvas_mask)

    rgba = np.zeros((TARGET_SIZE, TARGET_SIZE, 4), dtype=np.uint8)
    rgba[:, :, :3] = canvas_rgb
    rgba[:, :, 3] = cropped_solid_mask

    centered_depth: Optional[np.ndarray] = None
    if raw_depth is not None:
        d_crop = Image.fromarray(raw_depth[cy0:cy1, cx0:cx1].astype(np.float32), mode="F")
        d_resized = d_crop.resize((new_w, new_h), Image.Resampling.BILINEAR)
        d_canvas = np.zeros((TARGET_SIZE, TARGET_SIZE), dtype=np.float32)
        d_canvas[paste_y : paste_y + new_h, paste_x : paste_x + new_w] = np.array(d_resized)
        centered_depth = d_canvas

    return Image.fromarray(rgba, mode="RGBA"), cropped_solid_mask, centered_depth


def _build_depth_map(
    cropped_solid_mask: np.ndarray,
    centered_raw_depth: Optional[np.ndarray],
) -> Image.Image:
    """
    Step C.1: Smooth inward distance transform + subtle central midrib ridge,
    optionally blended with 25% heavily Gaussian-blurred (41x41) Depth Anything V2 output.
    """
    fg_bool = cropped_solid_mask > 128
    dist = cv2.distanceTransform(fg_bool.astype(np.uint8), cv2.DIST_L2, 5)
    max_d = max(1.0, float(dist.max()))
    arch = np.clip(dist / max_d, 0.0, 1.0).astype(np.float32)

    # Subtle central midrib ridge along u = 0.5
    xs = np.linspace(-1.0, 1.0, TARGET_SIZE, dtype=np.float32)[None, :]
    midrib_ridge = np.exp(-((xs / 0.055) ** 2)) * 0.14
    botanical_height = np.clip(arch * 0.86 + midrib_ridge * arch, 0.0, 1.0).astype(np.float32)
    botanical_height = cv2.GaussianBlur(botanical_height, (31, 31), 0)

    if centered_raw_depth is not None and np.any(fg_bool):
        fg_vals = centered_raw_depth[fg_bool]
        d_min = float(np.percentile(fg_vals, 2))
        d_max = float(np.percentile(fg_vals, 98))
        denom = max(1e-5, d_max - d_min)
        norm_depth = np.clip((centered_raw_depth - d_min) / denom, 0.0, 1.0).astype(np.float32)
        depth_blurred = cv2.GaussianBlur(norm_depth, (41, 41), 0)
        final_f = botanical_height * 0.75 + depth_blurred * 0.25
    else:
        final_f = botanical_height

    final_f = np.clip(0.15 + final_f * 0.80, 0.0, 1.0)
    final_u8 = np.where(fg_bool, (final_f * 255.0).astype(np.uint8), 0).astype(np.uint8)
    return Image.fromarray(final_u8, mode="L")


def _extract_normal_and_vein_maps(
    albedo_rgba: Image.Image,
    cropped_solid_mask: np.ndarray,
) -> tuple[Image.Image, Image.Image]:
    """
    Step C.2: Extract 1024x1024 tangent-space RGB normal_map and grayscale vein_mask
    via CLAHE + Sobel on the green channel inside the solid mask.
    """
    rgba_np = np.array(albedo_rgba)
    g_chan = rgba_np[:, :, 1]
    fg_bool = cropped_solid_mask > 128

    clahe_fine = cv2.createCLAHE(clipLimit=2.6, tileGridSize=(16, 16)).apply(g_chan)
    clahe_coarse = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(6, 6)).apply(g_chan)
    enhanced = cv2.addWeighted(clahe_fine, 0.6, clahe_coarse, 0.4, 0)

    blur_low = cv2.GaussianBlur(enhanced, (21, 21), 0)
    vein_diff = cv2.absdiff(enhanced, blur_low)
    vein_norm = cv2.normalize(vein_diff, None, 0, 255, cv2.NORM_MINMAX)
    vein_norm = np.where(fg_bool, vein_norm, 0).astype(np.uint8)

    height_f = enhanced.astype(np.float32) / 255.0
    grad_x = cv2.Sobel(height_f, cv2.CV_32F, 1, 0, ksize=3) * 2.4
    grad_y = cv2.Sobel(height_f, cv2.CV_32F, 0, 1, ksize=3) * 2.4

    nx = -grad_x
    ny = grad_y
    nz = np.ones_like(height_f)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6

    nx = np.where(fg_bool, nx / length, 0.0)
    ny = np.where(fg_bool, ny / length, 0.0)
    nz = np.where(fg_bool, nz / length, 1.0)

    normal_rgb = np.stack(
        [
            np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255),
            np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255),
            np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255),
        ],
        axis=-1,
    ).astype(np.uint8)

    return Image.fromarray(normal_rgb, mode="RGB"), Image.fromarray(vein_norm, mode="L")


def reconstruct_leaf_3d(image_bytes: bytes) -> tuple[Image.Image, ReconstructionMaps]:
    """
    Bulletproof hole-free 3D leaf reconstruction from uploaded image bytes.
    """
    pil_img = Image.open(io.BytesIO(image_bytes))
    pil_img.load()
    return reconstruct_leaf_twin(pil_img)


def reconstruct_leaf_twin(pil_img: Image.Image) -> tuple[Image.Image, ReconstructionMaps]:
    """
    Step A: Resize to max 1024px RGB, segment via rembg with Border-Sampled GrabCut fallback.
    Step B: Close (25x25), fill largest contour completely (alpha=255), crop/center to 1024x1024.
    Step C: Build smooth distance-transform + blurred depth_map, normal_map, and vein_mask.
    """
    rgb_pil = pil_img.convert("RGB")
    rgb_pil.thumbnail((TARGET_SIZE, TARGET_SIZE), Image.Resampling.LANCZOS)
    rgb = np.array(rgb_pil)
    h, w = rgb.shape[:2]
    total_px = max(1, h * w)

    # Optional Depth Anything V2 on original unmasked RGB
    raw_depth: Optional[np.ndarray] = None
    pipe = _get_depth_pipeline()
    if pipe is not None:
        try:
            res = pipe(rgb_pil)
            d_pil = res["depth"].resize((w, h), Image.Resampling.BILINEAR)
            raw_depth = np.array(d_pil).astype(np.float32)
        except Exception as exc:
            logger.warning("Depth Anything V2 failed (%s); using distance arch.", exc)

    # Step A: rembg with Border-Sampled GrabCut sanity fallback (<5% or >92% coverage)
    init_mask: Optional[np.ndarray] = None
    try:
        from rembg import new_session, remove  # type: ignore

        session = new_session("u2netp")
        removed = remove(rgb_pil.convert("RGBA"), session=session)
        if isinstance(removed, Image.Image):
            alpha = np.array(removed.convert("RGBA"))[:, :, 3]
            fg_ratio = float(np.count_nonzero(alpha > 60)) / total_px
            if 0.05 <= fg_ratio <= 0.92:
                init_mask = alpha
            else:
                logger.info(
                    "rembg coverage %.2f%% out of [5%%, 92%%]; using Border-Sampled GrabCut.",
                    fg_ratio * 100.0,
                )
    except Exception as exc:
        logger.warning("rembg unavailable (%s); using Border-Sampled GrabCut.", exc)

    if init_mask is None:
        init_mask = _border_sampled_grabcut(rgb)

    # Step B: 100% solid interior silhouette + 1024x1024 centering
    solid_mask = _fill_solid_leaf_mask(init_mask)
    albedo_rgba, cropped_solid_mask, centered_raw_depth = _crop_and_center_to_1024(
        rgb, solid_mask, raw_depth
    )

    # Step C: Smooth depth_map, normal_map, and vein_mask
    depth_map = _build_depth_map(cropped_solid_mask, centered_raw_depth)
    normal_map, vein_mask = _extract_normal_and_vein_maps(albedo_rgba, cropped_solid_mask)

    maps = ReconstructionMaps(
        albedo_rgba=_encode_png_data_url(albedo_rgba),
        depth_map=_encode_png_data_url(depth_map),
        normal_map=_encode_png_data_url(normal_map),
        vein_mask=_encode_png_data_url(vein_mask),
    )
    return albedo_rgba, maps
