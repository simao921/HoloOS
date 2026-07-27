import { BufferGeometry, Float32BufferAttribute } from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export type SupportedFormat = "obj" | "stl" | "gltf" | "glb";

export function detectFormat(filename: string): SupportedFormat | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  if (ext === "obj") return "obj";
  if (ext === "stl") return "stl";
  if (ext === "gltf") return "gltf";
  if (ext === "glb") return "glb";
  return null;
}

/**
 * Load any supported mesh format from a raw buffer and return a single merged
 * BufferGeometry. For STL a text or binary buffer both work. For OBJ we decode
 * as UTF-8. For glTF we use the GLTFLoader (binary .glb or JSON+bin .gltf).
 */
export async function loadMesh(
  data: ArrayBuffer,
  format: SupportedFormat,
): Promise<BufferGeometry> {
  switch (format) {
    case "stl": {
      return new STLLoader().parse(data);
    }
    case "obj": {
      const text = new TextDecoder().decode(data);
      const group = new OBJLoader().parse(text);
      return mergeGroupGeometry(group);
    }
    case "gltf":
    case "glb": {
      const loader = new GLTFLoader();
      return new Promise((resolve, reject) => {
        loader.parse(data, "", (gltf) => {
          const geos: BufferGeometry[] = [];
          gltf.scene.traverse((obj: any) => {
            if (obj.isMesh && obj.geometry) geos.push(obj.geometry);
          });
          if (geos.length === 0) reject(new Error("glTF has no meshes"));
          else resolve(mergeGeometries(geos));
        }, reject);
      });
    }
  }
}

function mergeGroupGeometry(group: any): BufferGeometry {
  const geos: BufferGeometry[] = [];
  group.traverse((obj: any) => {
    if (obj.isMesh && obj.geometry) geos.push(obj.geometry);
  });
  if (geos.length === 0) throw new Error("OBJ has no meshes");
  return mergeGeometries(geos);
}

function mergeGeometries(geos: BufferGeometry[]): BufferGeometry {
  if (geos.length === 1) return geos[0];
  const positions: number[] = [];
  const colors: number[] = [];
  let hasColor = true;
  for (const g of geos) {
    const p = g.getAttribute("position");
    const c = g.getAttribute("color");
    if (!c) hasColor = false;
    const idx = g.getIndex();
    if (idx) {
      for (let i = 0; i < idx.count; i++) {
        const v = idx.getX(i);
        positions.push(p.getX(v), p.getY(v), p.getZ(v));
        if (c) colors.push(c.getX(v), c.getY(v), c.getZ(v));
      }
    } else {
      for (let i = 0; i < p.count; i++) {
        positions.push(p.getX(i), p.getY(i), p.getZ(i));
        if (c) colors.push(c.getX(i), c.getY(i), c.getZ(i));
      }
    }
  }
  const merged = new BufferGeometry();
  merged.setAttribute("position", new Float32BufferAttribute(positions, 3));
  if (hasColor) {
    merged.setAttribute("color", new Float32BufferAttribute(colors, 3));
  }
  return merged;
}
