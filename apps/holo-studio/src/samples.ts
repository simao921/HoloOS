import {
  BufferGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  TorusKnotGeometry,
  IcosahedronGeometry,
} from "three";

export interface SampleModel {
  id: string;
  label: string;
  build: () => BufferGeometry;
}

/** Paint per-vertex colours by mapping normalised position into HSL. */
function paintByPosition(geo: BufferGeometry): BufferGeometry {
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const sx = bb.max.x - bb.min.x || 1;
  const sy = bb.max.y - bb.min.y || 1;
  const sz = bb.max.z - bb.min.z || 1;
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const nx = (pos.getX(i) - bb.min.x) / sx;
    const ny = (pos.getY(i) - bb.min.y) / sy;
    const nz = (pos.getZ(i) - bb.min.z) / sz;
    colors[i * 3] = 0.4 + 0.6 * nx;
    colors[i * 3 + 1] = 0.4 + 0.6 * ny;
    colors[i * 3 + 2] = 0.4 + 0.6 * nz;
  }
  geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geo;
}

export const SAMPLES: SampleModel[] = [
  {
    id: "torus-knot",
    label: "Torus Knot",
    build: () => paintByPosition(new TorusKnotGeometry(0.14, 0.045, 200, 32)),
  },
  {
    id: "icosahedron",
    label: "Icosahedron",
    build: () => paintByPosition(new IcosahedronGeometry(0.18, 2)),
  },
  {
    id: "dodecahedron",
    label: "Dodecahedron",
    build: () => paintByPosition(new DodecahedronGeometry(0.16, 0)),
  },
];
