import { describe, it, expect } from "vitest";
import { BoxGeometry, SphereGeometry } from "three";
import { voxelizeGeometry } from "../src/voxelizer.js";

describe("voxelizeGeometry", () => {
  it("voxelizes a 1m cube surface with expected count", () => {
    // Cube of side 1m at voxelSize 0.1m -> 10 voxels per edge.
    // Perfect shell = 6*10^2 - 12*10 + 8 = 488. We accept a generous range
    // because rounded barycentric samples land on ambiguous cell boundaries.
    const geom = new BoxGeometry(1, 1, 1);
    const { voxels, durationMs } = voxelizeGeometry(geom, {
      voxelSize: 0.1,
      mode: "surface",
      color: { r: 1, g: 0.4, b: 0.1 },
    });
    expect(voxels.length).toBeGreaterThan(400);
    expect(voxels.length).toBeLessThan(750);
    expect(durationMs).toBeGreaterThanOrEqual(0);
    // Everything must be on the surface, so |max| ≈ 0.5.
    const maxCoord = Math.max(
      ...voxels.map((v) => Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z))),
    );
    expect(maxCoord).toBeCloseTo(0.5, 1);
    // Colour propagated from options.
    expect(voxels[0].r).toBeCloseTo(1, 4);
    expect(voxels[0].g).toBeCloseTo(0.4, 4);
  });

  it("fills the cube interior in solid mode", () => {
    const geom = new BoxGeometry(1, 1, 1);
    const surface = voxelizeGeometry(geom, { voxelSize: 0.1, mode: "surface" });
    const solid = voxelizeGeometry(geom, { voxelSize: 0.1, mode: "solid" });
    // Solid must contain at least as many voxels as the surface.
    expect(solid.voxels.length).toBeGreaterThan(surface.voxels.length);
    // Ballpark for a 10^3 grid.
    expect(solid.voxels.length).toBeGreaterThan(700);
    expect(solid.voxels.length).toBeLessThan(2000);
  });

  it("voxelizes a sphere surface with count near 4πr²/s²", () => {
    // r=0.5, s=0.05 -> expected ≈ 4π(0.5)²/(0.05²) = π/0.0025 ≈ 1257.
    const geom = new SphereGeometry(0.5, 48, 32);
    const { voxels } = voxelizeGeometry(geom, {
      voxelSize: 0.05,
      mode: "surface",
    });
    expect(voxels.length).toBeGreaterThan(900);
    expect(voxels.length).toBeLessThan(1800);
    // All voxels within ~1 voxel of the sphere surface.
    for (const v of voxels) {
      const d = Math.hypot(v.x, v.y, v.z);
      expect(Math.abs(d - 0.5)).toBeLessThan(0.06);
    }
  });
});
