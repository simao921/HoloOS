import { BufferGeometry, Vector3 } from "three";
import type { Voxel } from "@holoos/holoemitter-api";

export interface VoxelizerOptions {
  /** Grid cell size in metres (edge length of one cube-shaped voxel). */
  voxelSize: number;
  /** "surface" keeps only the shell of the mesh; "solid" fills the interior. */
  mode?: "surface" | "solid";
  /** RGB colour used when the geometry has no vertex colours. */
  color?: { r: number; g: number; b: number };
}

export interface VoxelizeResult {
  voxels: Voxel[];
  durationMs: number;
}

interface Cell {
  r: number;
  g: number;
  b: number;
  n: number;
  interior?: boolean;
}

/**
 * Turn a Three.js BufferGeometry into a set of voxels.
 *
 * Algorithm (surface mode):
 *   For each triangle we walk its barycentric grid with a step small enough
 *   that neighbouring samples are always ≤ voxelSize/2 apart in world space.
 *   Each sample is snapped to the voxel grid; duplicate hits inside the same
 *   cell accumulate colour, so oversampling only sharpens the average tint.
 *   Half-voxel spacing guarantees no gaps even on oblique triangles.
 *
 * Solid mode:
 *   We first voxelize the surface, then run a parity fill along +X on each
 *   (y, z) row: contiguous surface runs alternate the "inside" flag, and any
 *   empty cells between them get filled. Works reliably for closed manifold
 *   meshes at typical resolutions.
 */
export function voxelizeGeometry(
  geometry: BufferGeometry,
  opts: VoxelizerOptions,
): VoxelizeResult {
  const start = performanceNow();
  const s = opts.voxelSize;
  if (!(s > 0)) throw new Error("voxelSize must be > 0");
  const mode = opts.mode ?? "surface";
  const fallback = opts.color ?? { r: 1, g: 1, b: 1 };

  const posAttr = geometry.getAttribute("position");
  if (!posAttr) throw new Error("geometry has no position attribute");
  const colorAttr = geometry.getAttribute("color");
  const indexAttr = geometry.getIndex();
  const triangleCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;

  const grid = new Map<string, Cell>();

  const va = new Vector3();
  const vb = new Vector3();
  const vc = new Vector3();
  const ca = { r: 0, g: 0, b: 0 };
  const cb = { r: 0, g: 0, b: 0 };
  const cc = { r: 0, g: 0, b: 0 };

  for (let t = 0; t < triangleCount; t++) {
    let ia: number, ib: number, ic: number;
    if (indexAttr) {
      ia = indexAttr.getX(t * 3);
      ib = indexAttr.getX(t * 3 + 1);
      ic = indexAttr.getX(t * 3 + 2);
    } else {
      ia = t * 3; ib = t * 3 + 1; ic = t * 3 + 2;
    }
    va.set(posAttr.getX(ia), posAttr.getY(ia), posAttr.getZ(ia));
    vb.set(posAttr.getX(ib), posAttr.getY(ib), posAttr.getZ(ib));
    vc.set(posAttr.getX(ic), posAttr.getY(ic), posAttr.getZ(ic));

    if (colorAttr) {
      ca.r = colorAttr.getX(ia); ca.g = colorAttr.getY(ia); ca.b = colorAttr.getZ(ia);
      cb.r = colorAttr.getX(ib); cb.g = colorAttr.getY(ib); cb.b = colorAttr.getZ(ib);
      cc.r = colorAttr.getX(ic); cc.g = colorAttr.getY(ic); cc.b = colorAttr.getZ(ic);
    } else {
      ca.r = cb.r = cc.r = fallback.r;
      ca.g = cb.g = cc.g = fallback.g;
      ca.b = cb.b = cc.b = fallback.b;
    }

    const edgeMax = Math.max(
      va.distanceTo(vb),
      vb.distanceTo(vc),
      vc.distanceTo(va),
    );
    const n = Math.max(1, Math.ceil(edgeMax / (s * 0.5)));

    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const k = n - i - j;
        const u = i / n, v = j / n, w = k / n;
        const x = va.x * u + vb.x * v + vc.x * w;
        const y = va.y * u + vb.y * v + vc.y * w;
        const z = va.z * u + vb.z * v + vc.z * w;
        const r = ca.r * u + cb.r * v + cc.r * w;
        const g = ca.g * u + cb.g * v + cc.g * w;
        const b = ca.b * u + cb.b * v + cc.b * w;

        const gx = Math.round(x / s);
        const gy = Math.round(y / s);
        const gz = Math.round(z / s);
        const key = keyOf(gx, gy, gz);
        const cell = grid.get(key);
        if (cell) {
          cell.r += r; cell.g += g; cell.b += b; cell.n += 1;
        } else {
          grid.set(key, { r, g, b, n: 1 });
        }
      }
    }
  }

  if (mode === "solid") fillSolid(grid, fallback);

  const voxels: Voxel[] = [];
  for (const [key, cell] of grid) {
    const [gx, gy, gz] = key.split(",").map(Number);
    voxels.push({
      x: gx * s,
      y: gy * s,
      z: gz * s,
      r: cell.r / cell.n,
      g: cell.g / cell.n,
      b: cell.b / cell.n,
      intensity: cell.interior ? 0.6 : 1,
    });
  }

  return { voxels, durationMs: performanceNow() - start };
}

function keyOf(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function fillSolid(
  grid: Map<string, Cell>,
  fallback: { r: number; g: number; b: number },
): void {
  // Group surface cells by (y, z) row, then parity-fill along x.
  const rows = new Map<string, number[]>();
  for (const key of grid.keys()) {
    const [gx, gy, gz] = key.split(",").map(Number);
    const rk = `${gy},${gz}`;
    let list = rows.get(rk);
    if (!list) rows.set(rk, list = []);
    list.push(gx);
  }
  for (const [rk, xs] of rows) {
    xs.sort((a, b) => a - b);
    const [gy, gz] = rk.split(",").map(Number);
    let inside = false;
    let lastEnd: number | null = null;
    let i = 0;
    while (i < xs.length) {
      const runStart = xs[i];
      let runEnd = runStart;
      while (i + 1 < xs.length && xs[i + 1] === runEnd + 1) {
        runEnd = xs[++i];
      }
      i++;
      if (inside && lastEnd !== null) {
        for (let x = lastEnd + 1; x < runStart; x++) {
          grid.set(keyOf(x, gy, gz), {
            r: fallback.r, g: fallback.g, b: fallback.b, n: 1, interior: true,
          });
        }
      }
      lastEnd = runEnd;
      inside = !inside;
    }
  }
}

function performanceNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/**
 * Recenter geometry at the origin and uniformly scale it to fit inside a box
 * of the given target size (metres). Mutates the geometry in place.
 */
export function centerAndFitGeometry(
  geometry: BufferGeometry,
  targetSize: { x: number; y: number; z: number },
): void {
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  const cx = (bb.min.x + bb.max.x) / 2;
  const cy = (bb.min.y + bb.max.y) / 2;
  const cz = (bb.min.z + bb.max.z) / 2;
  geometry.translate(-cx, -cy, -cz);
  const sx = bb.max.x - bb.min.x;
  const sy = bb.max.y - bb.min.y;
  const sz = bb.max.z - bb.min.z;
  const scale = Math.min(
    targetSize.x / (sx || 1),
    targetSize.y / (sy || 1),
    targetSize.z / (sz || 1),
  );
  geometry.scale(scale, scale, scale);
  geometry.computeBoundingBox();
}
