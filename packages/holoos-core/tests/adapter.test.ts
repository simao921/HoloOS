import { describe, it, expect } from "vitest";
import type { EmitterCapabilities, Voxel } from "@holoos/holoemitter-api";
import { adaptFrame } from "../src/adapter.js";

function caps(overrides: Partial<EmitterCapabilities> = {}): EmitterCapabilities {
  return {
    volumeSize: { x: 1, y: 1, z: 1 },
    maxVoxelsPerFrame: 10_000,
    minVoxelSpacing: 0.01,
    maxRefreshRate: 60,
    colorSupport: "rgb",
    ...overrides,
  };
}

describe("adaptFrame", () => {
  it("culls voxels outside the addressable volume", () => {
    const vs: Voxel[] = [
      { x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, intensity: 1 },
      { x: 2, y: 0, z: 0, r: 1, g: 1, b: 1, intensity: 1 },
    ];
    const out = adaptFrame(vs, caps({ volumeSize: { x: 1, y: 1, z: 1 } }));
    expect(out.length).toBe(1);
  });

  it("collapses to mono when driver has no colour", () => {
    const vs: Voxel[] = [
      { x: 0, y: 0, z: 0, r: 1, g: 0, b: 0, intensity: 1 },
      { x: 0.1, y: 0, z: 0, r: 0, g: 1, b: 0, intensity: 1 },
    ];
    const out = adaptFrame(vs, caps({ colorSupport: "mono" }));
    for (const v of out) {
      expect(v.r).toBe(v.g);
      expect(v.g).toBe(v.b);
    }
  });

  it("re-snaps to minVoxelSpacing (dedup nearby voxels)", () => {
    const vs: Voxel[] = [
      { x: 0.001, y: 0, z: 0, r: 1, g: 0, b: 0, intensity: 1 },
      { x: 0.002, y: 0, z: 0, r: 0, g: 0, b: 1, intensity: 1 },
    ];
    const out = adaptFrame(vs, caps({ minVoxelSpacing: 0.1 }));
    expect(out.length).toBe(1);
    // Averaged colour.
    expect(out[0].r).toBeCloseTo(0.5, 5);
    expect(out[0].b).toBeCloseTo(0.5, 5);
  });

  it("respects maxVoxelsPerFrame budget", () => {
    const vs: Voxel[] = [];
    for (let i = 0; i < 100; i++) {
      vs.push({
        x: (i - 50) * 0.005, y: 0, z: 0,
        r: 1, g: 1, b: 1, intensity: 1,
      });
    }
    const out = adaptFrame(vs, caps({ maxVoxelsPerFrame: 25 }));
    expect(out.length).toBeLessThanOrEqual(25);
    expect(out.length).toBeGreaterThan(0);
  });
});
