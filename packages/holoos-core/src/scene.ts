import type { Voxel } from "@holoos/holoemitter-api";

export type Vec3 = [number, number, number];

export interface Transform {
  position: Vec3;
  rotationEuler: Vec3;
  scale: number;
}

export interface Keyframe {
  time: number;
  value: Vec3;
}

export interface Track {
  property: "position" | "rotationEuler";
  keyframes: Keyframe[];
}

export interface Animation {
  duration: number;
  loop: boolean;
  tracks: Track[];
}

export interface SceneObject {
  id: string;
  voxels: Voxel[];
  transform: Transform;
  animation?: Animation;
  visible?: boolean;
}

export function identityTransform(): Transform {
  return { position: [0, 0, 0], rotationEuler: [0, 0, 0], scale: 1 };
}

export class Scene {
  readonly objects = new Map<string, SceneObject>();

  add(obj: SceneObject): void { this.objects.set(obj.id, obj); }
  remove(id: string): void { this.objects.delete(id); }
  clear(): void { this.objects.clear(); }
  get(id: string): SceneObject | undefined { return this.objects.get(id); }

  /** Produce the world-space voxels for the current time (seconds). */
  composeFrame(timeSeconds: number): Voxel[] {
    const out: Voxel[] = [];
    for (const obj of this.objects.values()) {
      if (obj.visible === false) continue;
      const t = animatedTransform(obj, timeSeconds);
      applyTransformInto(obj.voxels, t, out);
    }
    return out;
  }
}

function animatedTransform(obj: SceneObject, timeSeconds: number): Transform {
  const base = obj.transform;
  if (!obj.animation) return base;
  const anim = obj.animation;
  let localT = timeSeconds;
  if (anim.loop) {
    localT = ((timeSeconds % anim.duration) + anim.duration) % anim.duration;
  } else if (localT > anim.duration) {
    localT = anim.duration;
  }
  const pos: Vec3 = [...base.position];
  const rot: Vec3 = [...base.rotationEuler];
  for (const track of anim.tracks) {
    const v = sampleTrack(track, localT);
    if (!v) continue;
    if (track.property === "position") {
      pos[0] = base.position[0] + v[0];
      pos[1] = base.position[1] + v[1];
      pos[2] = base.position[2] + v[2];
    } else {
      rot[0] = base.rotationEuler[0] + v[0];
      rot[1] = base.rotationEuler[1] + v[1];
      rot[2] = base.rotationEuler[2] + v[2];
    }
  }
  return { position: pos, rotationEuler: rot, scale: base.scale };
}

function sampleTrack(track: Track, t: number): Vec3 | null {
  const kfs = track.keyframes;
  if (kfs.length === 0) return null;
  if (t <= kfs[0].time) return kfs[0].value;
  if (t >= kfs[kfs.length - 1].time) return kfs[kfs.length - 1].value;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (t >= a.time && t <= b.time) {
      const u = (t - a.time) / (b.time - a.time);
      return [
        a.value[0] + (b.value[0] - a.value[0]) * u,
        a.value[1] + (b.value[1] - a.value[1]) * u,
        a.value[2] + (b.value[2] - a.value[2]) * u,
      ];
    }
  }
  return kfs[kfs.length - 1].value;
}

function applyTransformInto(src: Voxel[], t: Transform, dst: Voxel[]): void {
  const [rx, ry, rz] = t.rotationEuler;
  const cx = Math.cos(rx), sx = Math.sin(rx);
  const cy = Math.cos(ry), sy = Math.sin(ry);
  const cz = Math.cos(rz), sz = Math.sin(rz);
  const s = t.scale;
  const [px, py, pz] = t.position;

  // Combined ZYX rotation matrix (yaw-Y, pitch-X, roll-Z applied Rz * Ry * Rx).
  const m00 = cy * cz;
  const m01 = -cy * sz;
  const m02 = sy;
  const m10 = cx * sz + sx * sy * cz;
  const m11 = cx * cz - sx * sy * sz;
  const m12 = -sx * cy;
  const m20 = sx * sz - cx * sy * cz;
  const m21 = sx * cz + cx * sy * sz;
  const m22 = cx * cy;

  for (const v of src) {
    const x = v.x * s, y = v.y * s, z = v.z * s;
    dst.push({
      x: m00 * x + m01 * y + m02 * z + px,
      y: m10 * x + m11 * y + m12 * z + py,
      z: m20 * x + m21 * y + m22 * z + pz,
      r: v.r, g: v.g, b: v.b, intensity: v.intensity,
    });
  }
}
