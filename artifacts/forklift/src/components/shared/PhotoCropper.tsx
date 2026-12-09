import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconMinus,
  IconPlus,
  IconRefresh,
  IconRotateClockwise,
} from "@tabler/icons-react";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampPan,
  computeDrawRect,
  computeFillZoom,
  zoomAroundCenterOffset,
  type CropState,
  type RotationDeg,
} from "../../../shared/photoCropMath";

interface Props {
  file: File | null;
  onCancel: () => void;
  onConfirm: (blob: Blob, previewDataUrl: string) => void;
}

const STAGE_W = 300;
const STAGE_H = 375; // 4:5 aspect ratio
const OUT_W = 480;
const OUT_H = 600;
const MAX_SOURCE_SIDE = 1600;

async function preshrinkImage(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Not an image file");
  }
  const url = URL.createObjectURL(file);
  try {
    const raw = await new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error("Not an image file"));
      img.src = url;
    });

    const maxSide = Math.max(raw.naturalWidth, raw.naturalHeight);
    if (maxSide <= MAX_SOURCE_SIDE) return raw;

    const scale = MAX_SOURCE_SIDE / maxSide;
    const c = document.createElement("canvas");
    c.width = Math.round(raw.naturalWidth * scale);
    c.height = Math.round(raw.naturalHeight * scale);
    c.getContext("2d")!.drawImage(raw, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL("image/jpeg", 0.94);

    return await new Promise<HTMLImageElement>((res, rej) => {
      const shrunk = new Image();
      shrunk.onload = () => res(shrunk);
      shrunk.onerror = () => rej(new Error("Could not prepare image"));
      shrunk.src = dataUrl;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawTransformed(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  crop: CropState
) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);

  const rect = computeDrawRect(img.naturalWidth, img.naturalHeight, targetW, targetH, STAGE_W, STAGE_H, crop);
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const rotRad = ((crop.rotation ?? 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, cy);
  if (rotRad !== 0) ctx.rotate(rotRad);
  ctx.drawImage(img, -rect.width / 2, -rect.height / 2, rect.width, rect.height);
  ctx.restore();
}

/**
 * Shared PhotoCropper:
 * Full-screen overlay with 4:5 stage, oval face guide, flexible 0.5x..4x zoom (zoom out for close-ups,
 * zoom in for wide shots), free positioning, Fit/Fill/Rotate/Reset quick buttons, touch pinch/drag,
 * mouse wheel, keyboard controls, and 480x600 JPEG output on white background.
 */
export function PhotoCropper({ file, onCancel, onConfirm }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [crop, setCrop] = useState<CropState>({ zoom: 1, panX: 0, panY: 0, rotation: 0 });
  const [encoding, setEncoding] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: "none" | "drag" | "pinch";
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startDist: number;
    startZoom: number;
  }>({ mode: "none", startX: 0, startY: 0, startPanX: 0, startPanY: 0, startDist: 0, startZoom: 1 });

  // Lock page scroll behind overlay while open
  useEffect(() => {
    if (!file) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [file]);

  // Load & preshrink picked image to <= 1600px; start with full photo cleanly visible (zoom 1x)
  useEffect(() => {
    if (!file) {
      setImg(null);
      setErr(null);
      return;
    }
    let cancelled = false;
    setImg(null);
    setErr(null);
    setCrop({ zoom: 1, panX: 0, panY: 0, rotation: 0 });
    preshrinkImage(file)
      .then((loaded) => {
        if (!cancelled) setImg(loaded);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Not an image file");
      });
    return () => {
      cancelled = true;
    };
  }, [file]);

  // Paint stage canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawTransformed(ctx, img, STAGE_W, STAGE_H, crop);
  }, [img, crop]);

  const handleUsePhoto = useCallback(async () => {
    if (!img || encoding) return;
    setEncoding(true);
    try {
      const out = document.createElement("canvas");
      out.width = OUT_W;
      out.height = OUT_H;
      const ctx = out.getContext("2d")!;
      drawTransformed(ctx, img, OUT_W, OUT_H, crop);

      const blob = await new Promise<Blob>((res, rej) =>
        out.toBlob((b) => (b ? res(b) : rej(new Error("Could not save cropped photo."))), "image/jpeg", 0.88)
      );
      const previewUrl = out.toDataURL("image/jpeg", 0.88);
      onConfirm(blob, previewUrl);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save cropped photo.");
    } finally {
      setEncoding(false);
    }
  }, [img, encoding, crop, onConfirm]);

  // Keyboard support: Arrow keys move, +/- zoom, R rotates, Enter confirms, Escape cancels
  useEffect(() => {
    if (!file) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCancel();
        return;
      }
      if (!img) return;
      if (e.key === "Enter" && document.activeElement?.tagName !== "BUTTON") {
        e.preventDefault();
        void handleUsePhoto();
        return;
      }
      const step = 12;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        setCrop((cur) => {
          const p = clampPan(
            cur.panX + dx,
            cur.panY + dy,
            img.naturalWidth,
            img.naturalHeight,
            STAGE_W,
            STAGE_H,
            cur.zoom,
            cur.rotation ?? 0
          );
          return { ...cur, ...p };
        });
      } else if (e.key === "+" || e.key === "=" || e.key === "-" || e.key === "_") {
        e.preventDefault();
        const delta = e.key === "+" || e.key === "=" ? 0.15 : -0.15;
        setCrop((cur) =>
          zoomAroundCenterOffset(cur, cur.zoom + delta, 0, 0, img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H)
        );
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        setCrop((cur) => ({
          ...cur,
          panX: 0,
          panY: 0,
          rotation: (((cur.rotation ?? 0) + 90) % 360) as RotationDeg,
        }));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [file, img, onCancel, handleUsePhoto]);

  if (!file) return null;

  const getPinchMetrics = () => {
    const pts = [...pointersRef.current.values()];
    if (pts.length < 2) return null;
    const dx = pts[1]!.x - pts[0]!.x;
    const dy = pts[1]!.y - pts[0]!.y;
    return {
      dist: Math.hypot(dx, dy) || 1,
      midX: (pts[0]!.x + pts[1]!.x) / 2,
      midY: (pts[0]!.y + pts[1]!.y) / 2,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!img) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: "drag",
        startX: e.clientX,
        startY: e.clientY,
        startPanX: crop.panX,
        startPanY: crop.panY,
        startDist: 0,
        startZoom: crop.zoom,
      };
    } else if (pointersRef.current.size >= 2) {
      const m = getPinchMetrics();
      if (m) {
        gestureRef.current = {
          mode: "pinch",
          startX: m.midX,
          startY: m.midY,
          startPanX: crop.panX,
          startPanY: crop.panY,
          startDist: m.dist,
          startZoom: crop.zoom,
        };
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!img || !pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const rect = e.currentTarget.getBoundingClientRect();
    const cssToStageX = rect.width > 0 ? STAGE_W / rect.width : 1;
    const cssToStageY = rect.height > 0 ? STAGE_H / rect.height : 1;

    const g = gestureRef.current;
    if (g.mode === "drag" && pointersRef.current.size === 1) {
      const dx = (e.clientX - g.startX) * cssToStageX;
      const dy = (e.clientY - g.startY) * cssToStageY;
      const next = clampPan(
        g.startPanX + dx,
        g.startPanY + dy,
        img.naturalWidth,
        img.naturalHeight,
        STAGE_W,
        STAGE_H,
        crop.zoom,
        crop.rotation ?? 0
      );
      setCrop((cur) => ({ ...cur, ...next }));
    } else if (g.mode === "pinch" && pointersRef.current.size >= 2) {
      const m = getPinchMetrics();
      if (!m || !g.startDist) return;
      const nextZoom = g.startZoom * (m.dist / g.startDist);
      setCrop((cur) =>
        zoomAroundCenterOffset(cur, nextZoom, 0, 0, img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H)
      );
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 1) {
      const remaining = [...pointersRef.current.values()][0]!;
      gestureRef.current = {
        mode: "drag",
        startX: remaining.x,
        startY: remaining.y,
        startPanX: crop.panX,
        startPanY: crop.panY,
        startDist: 0,
        startZoom: crop.zoom,
      };
    } else if (pointersRef.current.size === 0) {
      gestureRef.current.mode = "none";
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!img) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const cssToStageX = rect.width > 0 ? STAGE_W / rect.width : 1;
    const cssToStageY = rect.height > 0 ? STAGE_H / rect.height : 1;
    const focalX = (e.clientX - rect.left) * cssToStageX - STAGE_W / 2;
    const focalY = (e.clientY - rect.top) * cssToStageY - STAGE_H / 2;
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setCrop((cur) =>
      zoomAroundCenterOffset(cur, cur.zoom + delta, focalX, focalY, img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H)
    );
  };

  const adjustZoom = (delta: number) => {
    if (!img) return;
    setCrop((cur) =>
      zoomAroundCenterOffset(cur, cur.zoom + delta, 0, 0, img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H)
    );
  };

  const handleFit = () => {
    setCrop((cur) => ({ ...cur, zoom: 1, panX: 0, panY: 0 }));
  };

  const handleFill = () => {
    if (!img) return;
    const fillZoom = computeFillZoom(img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H, crop.rotation ?? 0);
    setCrop((cur) => ({ ...cur, zoom: fillZoom, panX: 0, panY: 0 }));
  };

  const handleRotate = () => {
    setCrop((cur) => ({
      ...cur,
      panX: 0,
      panY: 0,
      rotation: (((cur.rotation ?? 0) + 90) % 360) as RotationDeg,
    }));
  };

  const handleReset = () => {
    setCrop({ zoom: 1, panX: 0, panY: 0, rotation: 0 });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Frame the badge photo"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-3 text-white"
    >
      <div className="flex max-h-[95vh] w-full max-w-md flex-col items-center space-y-3 overflow-y-auto rounded-xl bg-slate-900 p-4 shadow-2xl sm:p-5">
        <h2 className="text-lg font-bold">Frame the badge photo</h2>

        {err ? (
          <div className="space-y-3 text-center">
            <p role="alert" className="text-sm font-semibold text-red-300">{err}</p>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        ) : !img ? (
          <p role="status" className="py-12 text-sm text-slate-300">Preparing photo…</p>
        ) : (
          <>
            <div
              className="relative w-full max-w-[300px] overflow-hidden rounded-lg border-2 border-white/80 bg-white shadow-lg"
              style={{ aspectRatio: "4 / 5" }}
            >
              <canvas
                ref={canvasRef}
                width={STAGE_W}
                height={STAGE_H}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={onWheel}
                className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
              />
              {/* Subtle oval face guide overlay */}
              <svg
                aria-hidden="true"
                viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                <defs>
                  <mask id="badge-oval-mask">
                    <rect width={STAGE_W} height={STAGE_H} fill="white" />
                    <ellipse cx={STAGE_W / 2} cy={STAGE_H * 0.43} rx={STAGE_W * 0.34} ry={STAGE_H * 0.31} fill="black" />
                  </mask>
                </defs>
                <rect width={STAGE_W} height={STAGE_H} fill="rgba(15, 23, 42, 0.24)" mask="url(#badge-oval-mask)" />
                <ellipse
                  cx={STAGE_W / 2}
                  cy={STAGE_H * 0.43}
                  rx={STAGE_W * 0.34}
                  ry={STAGE_H * 0.31}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.85)"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                />
              </svg>
            </div>

            <p className="text-center text-xs text-slate-300">
              Drag freely to position. Pinch, scroll, or use the controls below to fit the face inside the oval.
            </p>

            {/* Quick adjustment toolbar: Fit, Fill, Rotate, Reset */}
            <div className="grid w-full grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={handleFit}
                className="flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                <IconArrowsMinimize size={14} aria-hidden="true" />
                Fit
              </button>
              <button
                type="button"
                onClick={handleFill}
                className="flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                <IconArrowsMaximize size={14} aria-hidden="true" />
                Fill
              </button>
              <button
                type="button"
                onClick={handleRotate}
                className="flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                <IconRotateClockwise size={14} aria-hidden="true" />
                Rotate
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="flex min-h-9 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                <IconRefresh size={14} aria-hidden="true" />
                Reset
              </button>
            </div>

            {/* Zoom slider with - / + tap buttons */}
            <div className="flex w-full items-center gap-2">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => adjustZoom(-0.15)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
              >
                <IconMinus size={16} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="shared-crop-zoom">
                Zoom
              </label>
              <input
                id="shared-crop-zoom"
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.02}
                value={crop.zoom}
                onChange={(e) => {
                  const nextZoom = Number(e.target.value);
                  setCrop((cur) =>
                    zoomAroundCenterOffset(cur, nextZoom, 0, 0, img.naturalWidth, img.naturalHeight, STAGE_W, STAGE_H)
                  );
                }}
                className="flex-1"
              />
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => adjustZoom(0.15)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
              >
                <IconPlus size={16} aria-hidden="true" />
              </button>
              <span className="w-11 text-right text-xs font-medium text-slate-300">
                {Math.round(crop.zoom * 100)}%
              </span>
            </div>

            <div className="flex w-full gap-2 pt-1">
              <button type="button" className="btn btn-secondary flex-1" disabled={encoding} onClick={onCancel}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary flex-1" disabled={encoding} onClick={() => void handleUsePhoto()}>
                {encoding ? "Saving…" : "Use photo"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
