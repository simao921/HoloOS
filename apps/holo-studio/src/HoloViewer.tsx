import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  AmbientLight,
  Color,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface HoloViewerHandle {
  threeScene: Scene;
  frameChamber: (size: { x: number; y: number; z: number }) => void;
}

/**
 * A thin Three.js viewport that exposes its Scene so the driver can attach
 * itself. Handles resize, orbit controls, and camera framing.
 */
export const HoloViewer = forwardRef<HoloViewerHandle>((_props, ref) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WebGLRenderer | null>(null);
  const sceneRef = useRef<Scene>(new Scene());
  const cameraRef = useRef<PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  useImperativeHandle(ref, () => ({
    threeScene: sceneRef.current,
    frameChamber(size) {
      const cam = cameraRef.current;
      const ctl = controlsRef.current;
      if (!cam || !ctl) return;
      const diag = Math.hypot(size.x, size.y, size.z);
      const dist = diag * 1.8;
      cam.position.set(dist * 0.7, dist * 0.5, dist * 0.9);
      cam.near = diag * 0.01;
      cam.far = diag * 100;
      cam.updateProjectionMatrix();
      ctl.target.set(0, 0, 0);
      ctl.update();
    },
  }), []);

  useEffect(() => {
    const mount = mountRef.current!;
    const renderer = new WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.setClearColor(new Color(0x06080f), 1);
    mount.appendChild(renderer.domElement);

    const scene = sceneRef.current;
    scene.add(new AmbientLight(0x99aaff, 0.4));

    const cam = new PerspectiveCamera(
      45,
      mount.clientWidth / mount.clientHeight,
      0.001,
      100,
    );
    cam.position.set(0.4, 0.3, 0.5);
    cameraRef.current = cam;

    const controls = new OrbitControls(cam, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.05;
    controls.maxDistance = 5;
    controlsRef.current = controls;

    rendererRef.current = renderer;

    let running = true;
    function tick(): void {
      if (!running) return;
      controls.update();
      renderer.render(scene, cam);
      requestAnimationFrame(tick);
    }
    tick();

    function onResize(): void {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      renderer.setSize(w, h);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    window.addEventListener("resize", onResize);

    return () => {
      running = false;
      window.removeEventListener("resize", onResize);
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  return <div className="viewer" ref={mountRef} />;
});

HoloViewer.displayName = "HoloViewer";
