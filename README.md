# HoloOS

**HoloOS** is an operating system for volumetric holographic displays.

There is no such hardware yet. This repository is `v0`: the full software
stack, running end-to-end, with a WebGL simulator in place of the physical
emitter. The point of `v0` is to get the **API** right — everything else can
be replaced when real hardware shows up.

```
Model 3D (.obj / .stl / .gltf)
        ↓
holoos-core          voxelization · scene graph · adapter
        ↓
HoloEmitter API      universal contract  (hardware-agnostic)
        ↓
Driver               v0: WebGL "simulator" driver
        ↓
Volumetric render    inside a wireframe "glass chamber" in your browser
```

## Architecture

```
packages/
  holoemitter-api    types + interfaces — the contract every driver implements
  holoos-core        voxelizer, scene graph, capability adapter, render loop
  driver-simulator   WebGL/Three.js driver that fakes a volumetric emitter
apps/
  holo-studio        web app that ties everything together (upload, controls, HUD)
```

The **HoloEmitter API** is deliberately minimal:

```ts
interface Voxel {
  x: number; y: number; z: number;   // metres, origin at volume centre
  r: number; g: number; b: number;   // 0..1
  intensity: number;                  // 0..1
}

interface EmitterCapabilities {
  volumeSize: { x: number; y: number; z: number }; // metres
  maxVoxelsPerFrame: number;
  minVoxelSpacing: number;             // metres
  maxRefreshRate: number;              // Hz
  colorSupport: "mono" | "rgb";
}

interface HoloEmitterDriver {
  getCapabilities(): EmitterCapabilities;
  renderFrame(voxels: Voxel[]): Promise<void>;
  clear(): Promise<void>;
}
```

`holoos-core` never talks to a driver directly without first calling
`getCapabilities()` and adapting the frame: it re-snaps voxels to the
driver's grid, collapses colour to luma when the hardware is mono, and
uniformly subsamples the frame if it would exceed the voxel budget.

## Running

Requires Node ≥ 20 and `pnpm` ≥ 10.

```bash
pnpm install
pnpm dev          # launches holo-studio at http://localhost:5173
pnpm test         # runs the vitest suite for holoos-core
pnpm build        # builds all publishable packages
```

Once the app is open:

- Drag an `.obj`, `.stl`, `.gltf` or `.glb` into the window, **or** pick one
  of the built-in samples (torus knot, icosahedron, dodecahedron).
- Change the voxel size, switch between **surface** and **solid** modes,
  toggle auto-rotation, override colour.
- Switch **hardware profiles** — *Plasma Display* (mono, coarse, 20 cm),
  *Particle Trap* (RGB, 30 cm), *Future Ideal* (RGB, 50 cm, million voxels)
  — to watch the same scene adapt itself to different physical limits.
- The HUD in the bottom-right shows FPS, voxel counts (raw vs. sent), frame
  time, voxelization time, and how much of the driver's budget the frame is
  using.

## Writing a new driver

A driver is anything that implements `HoloEmitterDriver`. Nothing else in
the stack cares whether the frames land in WebGL, a USB device, a network
socket, or a `.hologram` file on disk.

```ts
import type {
  EmitterCapabilities,
  HoloEmitterDriver,
  Voxel,
} from "@holoos/holoemitter-api";

export class MyDriver implements HoloEmitterDriver {
  getCapabilities(): EmitterCapabilities {
    return {
      volumeSize: { x: 0.25, y: 0.25, z: 0.25 },
      maxVoxelsPerFrame: 50_000,
      minVoxelSpacing: 0.004,
      maxRefreshRate: 45,
      colorSupport: "rgb",
    };
  }

  async renderFrame(voxels: Voxel[]): Promise<void> {
    // Ship the voxels to your emitter — the core has already snapped them
    // to your grid, capped the count, and downmixed to mono if needed.
  }

  async clear(): Promise<void> { /* blank the volume */ }
}
```

Then plug it in:

```ts
import { RenderLoop, Scene } from "@holoos/core";

const loop = new RenderLoop(new Scene(), new MyDriver(), { targetFps: 30 });
loop.start();
```

## Voxelization notes

The voxelizer (`packages/holoos-core/src/voxelizer.ts`) walks each triangle
in barycentric coordinates with a step of half a voxel edge, guaranteeing
no gaps even on oblique triangles. Duplicate hits inside a cell average
their colour, so oversampling only sharpens the tint. In **solid** mode a
parity scan-fill along +X on each `(y, z)` row fills the interior between
paired surface runs — reliable for closed manifold meshes.

Tests in `packages/holoos-core/tests/` exercise the expected voxel counts
for a 1 m cube, a 0.5 m sphere, and the capability adapter (culling,
mono downmix, re-snap, budget cap).

## Roadmap after v0

- Real hardware drivers (particle-trap prototypes, plasma emitters).
- Animation graph beyond linear-interpolated keyframes.
- Multi-object scene composition with per-object transforms *and* effects
  (fades, colour shifts) sent through the API.
- A binary `.hologram` file format for offline rendering.
