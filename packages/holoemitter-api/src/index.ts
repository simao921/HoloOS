/**
 * HoloEmitter API — the universal contract between HoloOS and any
 * volumetric display hardware.
 *
 * A driver is anything (a real device driver, a simulator, a file writer)
 * that implements HoloEmitterDriver. The core never talks to hardware
 * directly; it always goes through this contract.
 */

/** A single point of light in the 3D volume. */
export interface Voxel {
  /** Position in metres, origin at the centre of the volume. */
  x: number;
  y: number;
  z: number;
  /** Colour components in the 0–1 range. */
  r: number;
  g: number;
  b: number;
  /** Brightness multiplier in the 0–1 range. */
  intensity: number;
}

/** What a driver can physically do. Read by the core to adapt frames. */
export interface EmitterCapabilities {
  /** Physical size of the addressable volume, in metres. */
  volumeSize: { x: number; y: number; z: number };
  /** Upper bound on voxels that may be sent in a single frame. */
  maxVoxelsPerFrame: number;
  /** Smallest distance between two distinguishable voxels, in metres. */
  minVoxelSpacing: number;
  /** Maximum frames per second the emitter can accept. */
  maxRefreshRate: number;
  /** Whether the emitter can display colour or only intensity. */
  colorSupport: "mono" | "rgb";
}

/** The universal driver interface. Every hardware backend implements this. */
export interface HoloEmitterDriver {
  getCapabilities(): EmitterCapabilities;
  renderFrame(voxels: Voxel[]): Promise<void>;
  clear(): Promise<void>;
}
