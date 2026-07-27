import type { HoloEmitterDriver } from "@holoos/holoemitter-api";
import { adaptFrame } from "./adapter.js";
import type { Scene } from "./scene.js";

export interface RenderLoopOptions {
  /** Target frames per second. Defaults to 30. */
  targetFps?: number;
  /** Called after every rendered frame with metrics. */
  onFrame?: (info: FrameInfo) => void;
}

export interface FrameInfo {
  fps: number;
  voxels: number;
  frameMs: number;
  droppedFrames: number;
}

export class RenderLoop {
  private running = false;
  private frameCount = 0;
  private lastFpsSample = 0;
  private currentFps = 0;
  private droppedFrames = 0;
  private startedAt = 0;

  constructor(
    private readonly scene: Scene,
    private readonly driver: HoloEmitterDriver,
    private readonly opts: RenderLoopOptions = {},
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.startedAt = now();
    this.lastFpsSample = this.startedAt;
    this.frameCount = 0;
    void this.loop();
  }

  stop(): void { this.running = false; }
  getFps(): number { return this.currentFps; }

  private async loop(): Promise<void> {
    const target = this.opts.targetFps ?? 30;
    const targetInterval = 1000 / Math.min(
      target,
      this.driver.getCapabilities().maxRefreshRate,
    );
    while (this.running) {
      const frameStart = now();
      const time = (frameStart - this.startedAt) / 1000;

      const composed = this.scene.composeFrame(time);
      const adapted = adaptFrame(composed, this.driver.getCapabilities());
      await this.driver.renderFrame(adapted);

      const frameMs = now() - frameStart;
      this.frameCount++;

      if (now() - this.lastFpsSample >= 500) {
        this.currentFps = (this.frameCount * 1000) / (now() - this.lastFpsSample);
        this.frameCount = 0;
        this.lastFpsSample = now();
      }

      this.opts.onFrame?.({
        fps: this.currentFps,
        voxels: adapted.length,
        frameMs,
        droppedFrames: this.droppedFrames,
      });

      const wait = targetInterval - frameMs;
      if (wait > 0) {
        await sleep(wait);
      } else if (frameMs > targetInterval * 2) {
        this.droppedFrames++;
      }
    }
  }
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
