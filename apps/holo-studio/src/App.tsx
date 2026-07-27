import { useEffect, useRef, useState } from "react";
import type { BufferGeometry } from "three";
import {
  RenderLoop,
  Scene as HoloScene,
  centerAndFitGeometry,
  detectFormat,
  identityTransform,
  loadMesh,
  voxelizeGeometry,
  type FrameInfo,
} from "@holoos/core";
import { SimulatorDriver } from "@holoos/driver-simulator";
import type { EmitterCapabilities } from "@holoos/holoemitter-api";
import { PROFILES, type HardwareProfile } from "./profiles.js";
import { SAMPLES } from "./samples.js";
import { HoloViewer, type HoloViewerHandle } from "./HoloViewer.js";

interface Settings {
  voxelSize: number;
  mode: "surface" | "solid";
  autoRotate: boolean;
  useSourceColor: boolean;
  color: string;
  profileId: string;
}

const DEFAULT_SETTINGS: Settings = {
  voxelSize: 0.005,
  mode: "surface",
  autoRotate: true,
  useSourceColor: true,
  color: "#6aa4ff",
  profileId: "particle-trap",
};

export default function App(): JSX.Element {
  const viewerRef = useRef<HoloViewerHandle | null>(null);
  const holoSceneRef = useRef<HoloScene>(new HoloScene());
  const driverRef = useRef<SimulatorDriver | null>(null);
  const loopRef = useRef<RenderLoop | null>(null);
  const currentGeometryRef = useRef<BufferGeometry | null>(null);

  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [frameInfo, setFrameInfo] = useState<FrameInfo>({
    fps: 0, voxels: 0, frameMs: 0, droppedFrames: 0,
  });
  const [voxelizeMs, setVoxelizeMs] = useState(0);
  const [rawVoxelCount, setRawVoxelCount] = useState(0);
  const [modelName, setModelName] = useState<string>("(none)");
  const [dragActive, setDragActive] = useState(false);

  const profile: HardwareProfile =
    PROFILES.find((p) => p.id === settings.profileId) ?? PROFILES[0];

  // Rebuild driver whenever the profile changes.
  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    loopRef.current?.stop();
    if (driverRef.current) {
      viewer.threeScene.remove(driverRef.current.group);
      driverRef.current.dispose();
    }
    const driver = new SimulatorDriver({
      ...profile.capabilities,
      chamberColor: profile.chamberColor,
    });
    driverRef.current = driver;
    viewer.threeScene.add(driver.group);
    viewer.frameChamber(profile.capabilities.volumeSize);

    const loop = new RenderLoop(holoSceneRef.current, driver, {
      targetFps: 30,
      onFrame: setFrameInfo,
    });
    loop.start();
    loopRef.current = loop;

    return () => {
      loop.stop();
    };
  }, [profile.id, profile.capabilities, profile.chamberColor]);

  // Rebuild voxels when settings or geometry change.
  useEffect(() => {
    const geom = currentGeometryRef.current;
    if (!geom) return;
    rebuildFromGeometry(geom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.voxelSize, settings.mode, settings.color, settings.useSourceColor]);

  // Auto-rotate toggle applies live.
  useEffect(() => {
    const obj = holoSceneRef.current.get("main");
    if (!obj) return;
    obj.animation = settings.autoRotate
      ? {
          duration: 8,
          loop: true,
          tracks: [
            {
              property: "rotationEuler",
              keyframes: [
                { time: 0, value: [0, 0, 0] },
                { time: 4, value: [0, Math.PI, 0] },
                { time: 8, value: [0, Math.PI * 2, 0] },
              ],
            },
          ],
        }
      : undefined;
  }, [settings.autoRotate]);

  function rebuildFromGeometry(geom: BufferGeometry): void {
    // Fit source to ~80% of the current profile's volume so it always shows.
    const target = profile.capabilities.volumeSize;
    const cloned = geom.clone();
    centerAndFitGeometry(cloned, {
      x: target.x * 0.8,
      y: target.y * 0.8,
      z: target.z * 0.8,
    });

    const rgb = hexToRgb01(settings.color);
    const opts = {
      voxelSize: settings.voxelSize,
      mode: settings.mode,
      color: rgb,
    };
    // Optionally strip source colours so the picker takes effect.
    if (!settings.useSourceColor) cloned.deleteAttribute("color");

    const result = voxelizeGeometry(cloned, opts);
    setVoxelizeMs(result.durationMs);
    setRawVoxelCount(result.voxels.length);

    holoSceneRef.current.clear();
    holoSceneRef.current.add({
      id: "main",
      voxels: result.voxels,
      transform: identityTransform(),
      animation: settings.autoRotate
        ? {
            duration: 8,
            loop: true,
            tracks: [
              {
                property: "rotationEuler",
                keyframes: [
                  { time: 0, value: [0, 0, 0] },
                  { time: 4, value: [0, Math.PI, 0] },
                  { time: 8, value: [0, Math.PI * 2, 0] },
                ],
              },
            ],
          }
        : undefined,
    });
  }

  function loadSample(id: string): void {
    const sample = SAMPLES.find((s) => s.id === id);
    if (!sample) return;
    const geom = sample.build();
    currentGeometryRef.current = geom;
    setModelName(sample.label);
    rebuildFromGeometry(geom);
  }

  async function handleFile(file: File): Promise<void> {
    const fmt = detectFormat(file.name);
    if (!fmt) {
      alert(`Unsupported file: ${file.name}. Use .obj, .stl, .gltf or .glb.`);
      return;
    }
    const buffer = await file.arrayBuffer();
    const geom = await loadMesh(buffer, fmt);
    currentGeometryRef.current = geom;
    setModelName(file.name);
    rebuildFromGeometry(geom);
  }

  // Load a sample on first mount so the volume is never empty.
  useEffect(() => {
    loadSample("torus-knot");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="app"
      onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragActive(false);
        const f = e.dataTransfer.files[0];
        if (f) void handleFile(f);
      }}
    >
      <HoloViewer ref={viewerRef} />

      <div className="title-badge">HoloOS Studio · v0</div>

      <ControlsPanel
        settings={settings}
        setSettings={setSettings}
        modelName={modelName}
        onUpload={handleFile}
      />
      <ProfilePanel
        profile={profile}
        onSelect={(id) => setSettings((s) => ({ ...s, profileId: id }))}
      />
      <SamplesPanel onPick={loadSample} />
      <HudPanel
        info={frameInfo}
        voxelizeMs={voxelizeMs}
        rawCount={rawVoxelCount}
        caps={profile.capabilities}
        model={modelName}
      />

      <div className={"dropzone" + (dragActive ? " active" : "")}>
        {dragActive && (
          <div className="hint">Drop .obj, .stl, .gltf or .glb to holograph</div>
        )}
      </div>
    </div>
  );
}

function ControlsPanel(props: {
  settings: Settings;
  setSettings: (u: (s: Settings) => Settings) => void;
  modelName: string;
  onUpload: (f: File) => void;
}): JSX.Element {
  const { settings, setSettings } = props;
  const fileRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="panel controls">
      <h3>Voxel Controls</h3>
      <div className="row">
        <label>Voxel size (mm)</label>
        <input
          type="range"
          min={1} max={20} step={0.5}
          value={settings.voxelSize * 1000}
          onChange={(e) =>
            setSettings((s) => ({ ...s, voxelSize: Number(e.target.value) / 1000 }))
          }
        />
        <span className="stat" style={{ width: 42, textAlign: "right" }}>
          {(settings.voxelSize * 1000).toFixed(1)}
        </span>
      </div>
      <div className="row">
        <label>Mode</label>
        <select
          value={settings.mode}
          onChange={(e) =>
            setSettings((s) => ({ ...s, mode: e.target.value as Settings["mode"] }))
          }
        >
          <option value="surface">Surface</option>
          <option value="solid">Solid</option>
        </select>
      </div>
      <div className="row">
        <label className="check">
          <input
            type="checkbox"
            checked={settings.useSourceColor}
            onChange={(e) =>
              setSettings((s) => ({ ...s, useSourceColor: e.target.checked }))
            }
          />
          Use source vertex colour
        </label>
      </div>
      {!settings.useSourceColor && (
        <div className="row">
          <label>Colour</label>
          <input
            type="color"
            value={settings.color}
            onChange={(e) => setSettings((s) => ({ ...s, color: e.target.value }))}
          />
        </div>
      )}
      <div className="row">
        <label className="check">
          <input
            type="checkbox"
            checked={settings.autoRotate}
            onChange={(e) =>
              setSettings((s) => ({ ...s, autoRotate: e.target.checked }))
            }
          />
          Auto-rotate model
        </label>
      </div>
      <div className="row">
        <button
          className="sample-btn"
          onClick={() => fileRef.current?.click()}
        >
          Upload model…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".obj,.stl,.gltf,.glb"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) props.onUpload(f);
          }}
        />
      </div>
    </div>
  );
}

function ProfilePanel(props: {
  profile: HardwareProfile;
  onSelect: (id: string) => void;
}): JSX.Element {
  const { profile, onSelect } = props;
  return (
    <div className="panel profile">
      <h3>Hardware Profile</h3>
      <div className="row">
        <select
          value={profile.id}
          onChange={(e) => onSelect(e.target.value)}
          style={{ flex: 1 }}
        >
          {PROFILES.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </div>
      <div className="stat dim" style={{ fontSize: 12, marginTop: 6 }}>
        {profile.description}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <span className="stat dim">Volume</span>
        <span className="stat">
          {(profile.capabilities.volumeSize.x * 100).toFixed(0)}×
          {(profile.capabilities.volumeSize.y * 100).toFixed(0)}×
          {(profile.capabilities.volumeSize.z * 100).toFixed(0)} cm
        </span>
      </div>
      <div className="row">
        <span className="stat dim">Max voxels/frame</span>
        <span className="stat">
          {profile.capabilities.maxVoxelsPerFrame.toLocaleString()}
        </span>
      </div>
      <div className="row">
        <span className="stat dim">Resolution</span>
        <span className="stat">
          {(profile.capabilities.minVoxelSpacing * 1000).toFixed(2)} mm
        </span>
      </div>
      <div className="row">
        <span className="stat dim">Refresh · Colour</span>
        <span className="stat">
          {profile.capabilities.maxRefreshRate} Hz · {profile.capabilities.colorSupport.toUpperCase()}
        </span>
      </div>
    </div>
  );
}

function SamplesPanel(props: { onPick: (id: string) => void }): JSX.Element {
  return (
    <div className="panel samples">
      <h3>Sample Models</h3>
      {SAMPLES.map((s) => (
        <button key={s.id} className="sample-btn" onClick={() => props.onPick(s.id)}>
          {s.label}
        </button>
      ))}
    </div>
  );
}

function HudPanel(props: {
  info: FrameInfo;
  voxelizeMs: number;
  rawCount: number;
  caps: EmitterCapabilities;
  model: string;
}): JSX.Element {
  const { info, voxelizeMs, rawCount, caps, model } = props;
  return (
    <div className="panel hud">
      <h3>HUD</h3>
      <div className="row">
        <span className="stat dim">Model</span>
        <span className="stat">{model}</span>
      </div>
      <div className="row">
        <span className="stat dim">FPS</span>
        <span className="stat">{info.fps.toFixed(1)}</span>
      </div>
      <div className="row">
        <span className="stat dim">Voxels sent</span>
        <span className="stat">{info.voxels.toLocaleString()}</span>
      </div>
      <div className="row">
        <span className="stat dim">Voxels raw</span>
        <span className="stat">{rawCount.toLocaleString()}</span>
      </div>
      <div className="row">
        <span className="stat dim">Frame time</span>
        <span className="stat">{info.frameMs.toFixed(1)} ms</span>
      </div>
      <div className="row">
        <span className="stat dim">Voxelize</span>
        <span className="stat">{voxelizeMs.toFixed(1)} ms</span>
      </div>
      <div className="row">
        <span className="stat dim">Budget</span>
        <span className="stat">
          {Math.round((info.voxels / caps.maxVoxelsPerFrame) * 100)}%
        </span>
      </div>
    </div>
  );
}

function hexToRgb01(hex: string): { r: number; g: number; b: number } {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return { r: 1, g: 1, b: 1 };
  const n = parseInt(m[1], 16);
  return {
    r: ((n >> 16) & 0xff) / 255,
    g: ((n >> 8) & 0xff) / 255,
    b: (n & 0xff) / 255,
  };
}
