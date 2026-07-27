import type { EmitterCapabilities } from "@holoos/holoemitter-api";

export interface HardwareProfile {
  id: string;
  label: string;
  description: string;
  capabilities: EmitterCapabilities;
  chamberColor: number;
}

export const PROFILES: HardwareProfile[] = [
  {
    id: "plasma",
    label: "Plasma Display",
    description: "Focused-laser plasma emitters — mono, coarse, small volume.",
    chamberColor: 0x88aaff,
    capabilities: {
      volumeSize: { x: 0.2, y: 0.2, z: 0.2 },
      maxVoxelsPerFrame: 10_000,
      minVoxelSpacing: 0.008,
      maxRefreshRate: 30,
      colorSupport: "mono",
    },
  },
  {
    id: "particle-trap",
    label: "Particle Trap",
    description: "Acoustic-trap RGB display — full colour, medium fidelity.",
    chamberColor: 0x66ffcc,
    capabilities: {
      volumeSize: { x: 0.3, y: 0.3, z: 0.3 },
      maxVoxelsPerFrame: 80_000,
      minVoxelSpacing: 0.003,
      maxRefreshRate: 60,
      colorSupport: "rgb",
    },
  },
  {
    id: "future-ideal",
    label: "Future Ideal",
    description: "Hypothetical near-perfect emitter — millions of voxels, full RGB.",
    chamberColor: 0xff88cc,
    capabilities: {
      volumeSize: { x: 0.5, y: 0.5, z: 0.5 },
      maxVoxelsPerFrame: 1_000_000,
      minVoxelSpacing: 0.0015,
      maxRefreshRate: 90,
      colorSupport: "rgb",
    },
  },
];
