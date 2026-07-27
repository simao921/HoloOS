import type { EmitterCapabilities, Voxel } from "@holoos/holoemitter-api";

/**
 * Adapt a raw voxel frame to a driver's physical capabilities.
 *
 * Three passes:
 *   1. Cull anything outside the addressable volume, then re-snap the survivors
 *      to the driver's minVoxelSpacing (voxels colliding in the same cell
 *      average their colour and intensity).
 *   2. Collapse to mono if the driver has no colour channel (luma weighting).
 *   3. If the frame still exceeds maxVoxelsPerFrame, drop voxels by uniform
 *      stride sampling — this keeps the overall shape recognisable rather
 *      than clumping the survivors on one side.
 */
export function adaptFrame(voxels: Voxel[], caps: EmitterCapabilities): Voxel[] {
  const s = caps.minVoxelSpacing;
  const halfX = caps.volumeSize.x / 2;
  const halfY = caps.volumeSize.y / 2;
  const halfZ = caps.volumeSize.z / 2;

  const grid = new Map<string, {
    gx: number; gy: number; gz: number;
    r: number; g: number; b: number; i: number; n: number;
  }>();

  for (const v of voxels) {
    if (
      v.x < -halfX || v.x > halfX ||
      v.y < -halfY || v.y > halfY ||
      v.z < -halfZ || v.z > halfZ
    ) continue;
    const gx = Math.round(v.x / s);
    const gy = Math.round(v.y / s);
    const gz = Math.round(v.z / s);
    const key = `${gx},${gy},${gz}`;
    const cell = grid.get(key);
    if (cell) {
      cell.r += v.r; cell.g += v.g; cell.b += v.b;
      cell.i += v.intensity; cell.n += 1;
    } else {
      grid.set(key, {
        gx, gy, gz,
        r: v.r, g: v.g, b: v.b, i: v.intensity, n: 1,
      });
    }
  }

  let out: Voxel[] = new Array(grid.size);
  let idx = 0;
  for (const c of grid.values()) {
    let r = c.r / c.n, g = c.g / c.n, b = c.b / c.n;
    if (caps.colorSupport === "mono") {
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      r = g = b = y;
    }
    out[idx++] = {
      x: c.gx * s, y: c.gy * s, z: c.gz * s,
      r, g, b, intensity: c.i / c.n,
    };
  }

  if (out.length > caps.maxVoxelsPerFrame) {
    const stride = out.length / caps.maxVoxelsPerFrame;
    const kept: Voxel[] = new Array(caps.maxVoxelsPerFrame);
    for (let k = 0; k < caps.maxVoxelsPerFrame; k++) {
      kept[k] = out[Math.floor(k * stride)];
    }
    out = kept;
  }

  return out;
}
