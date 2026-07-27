import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
  Vector3,
} from "three";
import type {
  EmitterCapabilities,
  HoloEmitterDriver,
  Voxel,
} from "@holoos/holoemitter-api";

export interface SimulatorOptions extends Partial<EmitterCapabilities> {
  /** World-space diameter of each rendered voxel. Auto if omitted. */
  pointSize?: number;
  /** Hex colour of the chamber wireframe. */
  chamberColor?: number;
}

/**
 * A software driver that pretends to be a volumetric emitter.
 *
 * It owns a Three.js Group with two children:
 *   - a Points cloud with additive blending, which imitates the "light in the
 *     air" look without needing a post-processing bloom pass;
 *   - a wireframe box that represents the physical addressable volume.
 *
 * Add `.group` to your own Three.js scene, then feed frames via renderFrame.
 */
export class SimulatorDriver implements HoloEmitterDriver {
  readonly group = new Group();
  private readonly caps: EmitterCapabilities;
  private readonly capacity: number;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly geometry: BufferGeometry;
  private readonly points: Points;

  constructor(opts: SimulatorOptions = {}) {
    this.caps = {
      volumeSize: opts.volumeSize ?? { x: 0.3, y: 0.3, z: 0.3 },
      maxVoxelsPerFrame: opts.maxVoxelsPerFrame ?? 250_000,
      minVoxelSpacing: opts.minVoxelSpacing ?? 0.002,
      maxRefreshRate: opts.maxRefreshRate ?? 60,
      colorSupport: opts.colorSupport ?? "rgb",
    };
    this.capacity = this.caps.maxVoxelsPerFrame;
    this.positions = new Float32Array(this.capacity * 3);
    this.colors = new Float32Array(this.capacity * 3);

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    this.geometry.setAttribute("color", new BufferAttribute(this.colors, 3));
    this.geometry.setDrawRange(0, 0);

    const pointSize = opts.pointSize ?? Math.max(0.003, this.caps.minVoxelSpacing * 2.2);
    const material = new PointsMaterial({
      size: pointSize,
      map: createSoftDotTexture(),
      vertexColors: true,
      transparent: true,
      alphaTest: 0.001,
      depthWrite: false,
      blending: AdditiveBlending,
      sizeAttenuation: true,
    });

    this.points = new Points(this.geometry, material);
    this.group.add(this.points);
    this.group.add(buildChamber(this.caps.volumeSize, opts.chamberColor ?? 0x4488ff));
  }

  getCapabilities(): EmitterCapabilities {
    return this.caps;
  }

  async renderFrame(voxels: Voxel[]): Promise<void> {
    const n = Math.min(voxels.length, this.capacity);
    const pos = this.positions;
    const col = this.colors;
    for (let i = 0; i < n; i++) {
      const v = voxels[i];
      const p = i * 3;
      pos[p] = v.x;
      pos[p + 1] = v.y;
      pos[p + 2] = v.z;
      col[p] = v.r * v.intensity;
      col[p + 1] = v.g * v.intensity;
      col[p + 2] = v.b * v.intensity;
    }
    (this.geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute("color") as BufferAttribute).needsUpdate = true;
    this.geometry.setDrawRange(0, n);
  }

  async clear(): Promise<void> {
    this.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geometry.dispose();
    (this.points.material as PointsMaterial).map?.dispose();
    (this.points.material as PointsMaterial).dispose();
  }
}

function createSoftDotTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.55)");
  grad.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildChamber(size: Vector3 | { x: number; y: number; z: number }, color: number): Group {
  const g = new Group();
  const box = new BoxGeometry(size.x, size.y, size.z);
  const edges = new EdgesGeometry(box);
  const wire = new LineSegments(
    edges,
    new LineBasicMaterial({ color, transparent: true, opacity: 0.35 }),
  );
  g.add(wire);
  box.dispose();
  return g;
}
