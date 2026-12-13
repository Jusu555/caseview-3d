import * as THREE from 'three';

/** Minimal growable mesh builder (indexed, position/normal/uv). */
export class MeshBuilder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];

  get vertexCount() {
    return this.pos.length / 3;
  }

  v(x: number, y: number, z: number, nx = 0, ny = 0, nz = 0, u = 0, w = 0): number {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, w);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number) {
    this.idx.push(a, b, c);
  }

  /** Recompute smooth (area-weighted) normals for vertices >= vStart using indices >= iStart. */
  smoothNormals(vStart: number, iStart: number) {
    const P = this.pos;
    const N = this.nor;
    for (let i = vStart * 3; i < N.length; i++) N[i] = 0;
    for (let i = iStart; i < this.idx.length; i += 3) {
      const a = this.idx[i] * 3;
      const b = this.idx[i + 1] * 3;
      const c = this.idx[i + 2] * 3;
      const e1x = P[b] - P[a];
      const e1y = P[b + 1] - P[a + 1];
      const e1z = P[b + 2] - P[a + 2];
      const e2x = P[c] - P[a];
      const e2y = P[c + 1] - P[a + 1];
      const e2z = P[c + 2] - P[a + 2];
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      for (const v of [a, b, c]) {
        if (v < vStart * 3) continue;
        N[v] += nx;
        N[v + 1] += ny;
        N[v + 2] += nz;
      }
    }
    for (let i = vStart * 3; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }

  toGeometry(): THREE.BufferGeometry {
    return combine([this]);
  }
}

/** Concatenate builders into one geometry; builder i becomes group i (material index i). */
export function combine(builders: MeshBuilder[], materialIndices?: number[]): THREE.BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const b of builders) {
    nv += b.vertexCount;
    ni += b.idx.length;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const g = new THREE.BufferGeometry();
  let vo = 0;
  let io = 0;
  builders.forEach((b, k) => {
    pos.set(b.pos, vo * 3);
    nor.set(b.nor, vo * 3);
    uv.set(b.uv, vo * 2);
    for (let i = 0; i < b.idx.length; i++) idx[io + i] = b.idx[i] + vo;
    g.addGroup(io, b.idx.length, materialIndices ? materialIndices[k] : k);
    vo += b.vertexCount;
    io += b.idx.length;
  });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 1 inside [a, b], smooth fall-off over `edge` outside. */
export const smoothBox = (x: number, a: number, b: number, edge: number) =>
  smoothstep(a - edge, a, x) * (1 - smoothstep(b, b + edge, x));
