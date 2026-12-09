import test from "node:test";
import assert from "node:assert/strict";
import {
  clampPan,
  clampZoom,
  computeBaseScale,
  computeDrawRect,
  computeFillZoom,
  zoomAroundCenterOffset,
} from "../shared/photoCropMath.ts";

test("computeBaseScale fits entire landscape and portrait photo cleanly inside 4:5 stage", () => {
  // Stage 240x300 (4:5)
  assert.equal(computeBaseScale(1200, 600, 240, 300), 0.2); // 1200 -> 240 width, height 120 <= 300
  assert.equal(computeBaseScale(480, 1200, 240, 300), 0.25); // 1200 -> 300 height, width 120 <= 240
});

test("computeFillZoom calculates cover zoom multiplier including 90-degree rotation", () => {
  // 1200x600 on 240x300 => fit=0.2, cover=0.5 => fillZoom=2.5
  assert.equal(computeFillZoom(1200, 600, 240, 300, 0), 2.5);
  // Rotated 90deg => effective 600x1200 => fit=0.25, cover=0.4 => fillZoom=1.6
  assert.equal(computeFillZoom(1200, 600, 240, 300, 90), 1.6);
});

test("clampZoom restricts zoom to 0.5x..4x so users can zoom out on close-ups", () => {
  assert.equal(clampZoom(0.1), 0.5);
  assert.equal(clampZoom(0.75), 0.75);
  assert.equal(clampZoom(1), 1);
  assert.equal(clampZoom(2.5), 2.5);
  assert.equal(clampZoom(9), 4);
  assert.equal(clampZoom(Number.NaN), 1);
});

test("clampPan allows free positioning in both axes while keeping photo visible on stage", () => {
  // Exact 4:5 image at 1x zoom can still be repositioned freely
  const moved = clampPan(40, -35, 480, 600, 240, 300, 1);
  assert.deepEqual(moved, { panX: 40, panY: -35 });

  // Extreme drag is clamped so image cannot disappear off-screen
  const extreme = clampPan(5000, -5000, 480, 600, 240, 300, 1);
  assert.ok(extreme.panX < 240, `panX should stay on stage, got ${extreme.panX}`);
  assert.ok(extreme.panY > -300, `panY should stay on stage, got ${extreme.panY}`);
});

test("computeDrawRect projects centered 1x fit cleanly onto 480x600 output", () => {
  const rect = computeDrawRect(1000, 1000, 480, 600, 240, 300, { zoom: 1, panX: 0, panY: 0 });
  assert.equal(rect.width, 480);
  assert.equal(rect.height, 480);
  assert.equal(rect.x, 0);
  assert.equal(rect.y, 60);
});

test("zoomAroundCenterOffset preserves zoom bounds and clamps pan", () => {
  const out = zoomAroundCenterOffset({ zoom: 3, panX: 0, panY: 0 }, 0.7, 0, 0, 480, 600, 240, 300);
  assert.equal(out.zoom, 0.7);
  assert.equal(out.panX, 0);
  assert.equal(out.panY, 0);
});
