import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PhoneSpec, SideButton } from '../../shared/types';
import { backToWorld, fromTopToY } from '../shared/geometry';
import { continuousRoundedRectCorners, phoneCornerRadii, phoneOutline } from '../shared/outline';
import { buildSlab, flatShape, nearestOutlineIndex, sampleOutline, type Outline, type SlabGeometries } from './bodyGeometry';
import { buildModule, type ModuleGeometry } from './cameraGeometry';
import { bodyLayout, frontDropAtInset, type BodyLayout } from './layout';

/**
 * Assembles (and caches) every BufferGeometry of a phone model. All geometry is
 * in world mm for the CLOSED pose; the Duo front half is animated by its parent group.
 */

export interface SlabParts {
  z0: number;
  z1: number;
  slab: SlabGeometries;
}

export interface ButtonPart {
  geo: THREE.BufferGeometry;
  kind: 'metal' | 'sapphire' | 'ring';
}

export interface DisplayParts {
  screen: THREE.BufferGeometry;
  island: THREE.BufferGeometry;
  frontCam: THREE.BufferGeometry;
  earpiece?: THREE.BufferGeometry;
  /** Active display size, mm (for the wallpaper aspect). */
  widthMm: number;
  heightMm: number;
  islandCenterFromTopMm: number;
  islandHeightMm: number;
}

export interface InnerDisplayParts {
  back: THREE.BufferGeometry;
  front: THREE.BufferGeometry;
  widthMm: number;
  heightMm: number;
}

export interface PhoneGeometry {
  spec: PhoneSpec;
  layout: BodyLayout;
  outline: Outline;
  antennaU: number[];
  /** Regular phones: one slab. Duo: back + front halves. */
  slabs: { main: SlabParts; front?: SlabParts };
  module: ModuleGeometry;
  buttons: ButtonPart[];
  bottom: { holes: THREE.BufferGeometry; port: THREE.BufferGeometry; portRim: THREE.BufferGeometry; tongue: THREE.BufferGeometry; screws: THREE.BufferGeometry };
  display: DisplayParts;
  inner?: InnerDisplayParts;
  hinge?: { barrel: THREE.BufferGeometry; length: number; radius: number };
}

const cache = new Map<string, PhoneGeometry>();

export function getPhoneGeometry(spec: PhoneSpec): PhoneGeometry {
  const hit = cache.get(spec.id);
  if (hit) return hit;
  const g = build(spec);
  cache.set(spec.id, g);
  return g;
}

function build(spec: PhoneSpec): PhoneGeometry {
  const W = spec.widthMm;
  const H = spec.heightMm;
  const D = spec.depthMm;
  const duo = !!spec.foldable;
  const halfDepth = spec.foldable?.openDepthMm ?? D;
  const layout = bodyLayout(spec, duo ? halfDepth : D);
  const outline = sampleOutline(phoneOutline(spec, 0, 32));
  const bounds = { w: W, h: H };

  let main: SlabParts;
  let front: SlabParts | undefined;
  if (!duo) {
    main = {
      z0: -D / 2,
      z1: D / 2,
      slab: buildSlab(outline, {
        z0: -D / 2,
        z1: D / 2,
        e: layout.e,
        frontGlassAngle: layout.frontGlassAngle,
        backGlassAngle: layout.backGlassAngle,
        bounds,
      }),
    };
  } else {
    const gap = Math.max(0, D - 2 * halfDepth);
    const glassBoth = { e: layout.e, frontGlassAngle: layout.frontGlassAngle, backGlassAngle: layout.frontGlassAngle, bounds };
    main = { z0: -D / 2, z1: -gap / 2, slab: buildSlab(outline, { z0: -D / 2, z1: -gap / 2, ...glassBoth }) };
    front = { z0: gap / 2, z1: D / 2, slab: buildSlab(outline, { z0: gap / 2, z1: D / 2, ...glassBoth }) };
  }

  // Antenna bands (u along the perimeter)
  const R = spec.cornerRadiusMm;
  const targets: [number, number][] = [
    [W / 2 - R * 0.55, H / 2],
    [-W / 2 + R * 0.55, H / 2],
    [W / 2 - R * 0.55, -H / 2],
    [-W / 2 + R * 0.55, -H / 2],
    [W / 2, H / 2 - R * 2.4],
    [-W / 2, -H / 2 + R * 2.6],
  ];
  const antennaU = targets.map(([x, y]) => outline.s[nearestOutlineIndex(outline, x, y)] / outline.perimeter);

  const module = buildModule(spec, outline, layout.moduleInset, main.z0);
  const buttonZ = (main.z0 + main.z1) / 2;
  const sideDepth = main.z1 - main.z0;
  const buttons = spec.buttons.flatMap((b) => buildButton(spec, b, buttonZ, sideDepth - layout.e * 1.1));
  const bottom = buildBottom(spec, buttonZ, sideDepth - 2 * layout.e);

  const display = buildDisplay(spec, layout, duo ? front!.z1 : main.z1);
  const inner = duo ? buildInner(spec, layout, main.z1, front!.z0) : undefined;

  let hinge: PhoneGeometry['hinge'];
  if (duo) {
    const radius = 1.9;
    const length = H - 2 * 3.2 - 0.8;
    const barrel = new THREE.CylinderGeometry(radius, radius, length, 48, 1, false);
    // rounded end caps feel: slight chamfer via scale is overkill; keep simple
    hinge = { barrel, length, radius };
  }

  return { spec, layout, outline, antennaU, slabs: { main, front }, module, buttons, bottom, display, inner, hinge };
}

// ---------------------------------------------------------------------------

function stadium(w: number, h: number, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const r = Math.min(w, h) / 2;
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  if (w >= h) {
    s.moveTo(cx - hw, cy - r);
    s.lineTo(cx + hw, cy - r);
    s.absarc(cx + hw, cy, r, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(cx - hw, cy + r);
    s.absarc(cx - hw, cy, r, Math.PI / 2, (3 * Math.PI) / 2, false);
  } else {
    s.moveTo(cx + r, cy - hh);
    s.lineTo(cx + r, cy + hh);
    s.absarc(cx, cy + hh, r, 0, Math.PI, false);
    s.lineTo(cx - r, cy - hh);
    s.absarc(cx, cy - hh, r, Math.PI, Math.PI * 2, false);
  }
  return s;
}

/**
 * Side button: rounded pill extruded outward from the side wall.
 * Shape local (x = -world z, y = world y), extruded along +Z then turned to face +/-X.
 */
function buildButton(spec: PhoneSpec, b: SideButton, zc: number, maxThick: number): ButtonPart[] {
  const W = spec.widthMm;
  const yc = fromTopToY(spec, b.fromTop + b.length / 2);
  const thick = Math.min(b.thickness, maxThick);
  const sign = b.side === 'right' ? 1 : -1;
  const place = (g: THREE.BufferGeometry, xSurface: number) => {
    g.rotateY(sign * (Math.PI / 2)); // local +Z -> world +X (right) or -X (left)
    g.translate(sign * xSurface, yc, zc);
    return g;
  };
  if (b.flush) {
    // Camera Control: polished ring flush with the frame + recessed sapphire.
    const ringShape = stadium(thick, b.length);
    ringShape.holes.push(stadium(thick - 0.5, b.length - 0.5) as unknown as THREE.Path);
    const ring = new THREE.ExtrudeGeometry(ringShape, {
      depth: 0.25,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 3,
      curveSegments: 24,
    });
    ring.translate(0, 0, -0.24);
    const glass = new THREE.ExtrudeGeometry(stadium(thick - 0.5, b.length - 0.5), {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.06,
      bevelOffset: -0.06,
      bevelSegments: 4,
      curveSegments: 24,
    });
    glass.translate(0, 0, -0.17);
    return [
      { geo: place(ring, W / 2), kind: 'ring' },
      { geo: place(glass, W / 2), kind: 'sapphire' },
    ];
  }
  const protrude = 0.55;
  const embed = 0.4;
  const bt = 0.22;
  const g = new THREE.ExtrudeGeometry(stadium(thick, b.length), {
    depth: protrude + embed - 2 * bt,
    bevelEnabled: true,
    bevelThickness: bt,
    bevelSize: bt,
    bevelOffset: -bt,
    bevelSegments: 6,
    curveSegments: 24,
  });
  // z range [-bt, depth+bt] -> shift so outer face is at +protrude
  g.translate(0, 0, -embed + bt);
  g.computeVertexNormals();
  return [{ geo: place(g, W / 2), kind: 'metal' }];
}

/** Bottom edge: USB-C port, speaker / mic holes, screws. Decals facing -Y. */
function buildBottom(spec: PhoneSpec, zc: number, flatDepth: number) {
  const H = spec.heightMm;
  const y = -H / 2;
  const ph = Math.min(spec.port.height, flatDepth * 0.92);
  const pw = spec.port.width;
  const toBottom = (g: THREE.BufferGeometry, lift: number) => {
    // shape (x, y) -> world (x, z); normal -> -Y
    g.rotateX(Math.PI / 2);
    g.translate(0, y - lift, zc);
    return g;
  };
  const portRim = toBottom(new THREE.ShapeGeometry(stadium(pw + 0.55, ph + 0.5), 24), 0.025);
  const port = toBottom(new THREE.ShapeGeometry(stadium(pw, ph), 24), 0.05);
  const tongue = toBottom(new THREE.ShapeGeometry(stadium(pw * 0.66, Math.min(0.75, ph * 0.3)), 12), 0.075);

  const holes: THREE.BufferGeometry[] = [];
  const screws: THREE.BufferGeometry[] = [];
  const r = Math.min(0.48, ph * 0.17);
  const screwX = pw / 2 + 2.4;
  for (const s of [-1, 1]) {
    const sc = new THREE.CircleGeometry(0.62, 20);
    sc.translate(s * screwX, 0, 0);
    screws.push(toBottom(sc, 0.03));
    const count = s > 0 ? 7 : 6;
    for (let i = 0; i < count; i++) {
      const c = new THREE.CircleGeometry(r, 16);
      c.translate(s * (screwX + 2.4 + i * 1.75), 0, 0);
      holes.push(toBottom(c, 0.03));
    }
  }
  return {
    holes: mergeGeometries(holes)!,
    screws: mergeGeometries(screws)!,
    port,
    portRim,
    tongue,
  };
}

function activeDisplayShape(spec: PhoneSpec, inset: number) {
  const radii = phoneCornerRadii(spec);
  const sub = (r: number) => Math.max(0.6, r - inset);
  return continuousRoundedRectCorners(spec.widthMm - 2 * inset, spec.heightMm - 2 * inset, {
    tr: sub(radii.tr),
    tl: sub(radii.tl),
    bl: sub(radii.bl),
    br: sub(radii.br),
  }, 0, 32);
}

function buildDisplay(spec: PhoneSpec, layout: BodyLayout, zFront: number): DisplayParts {
  const di = layout.displayInset;
  const W = spec.widthMm - 2 * di;
  const H = spec.heightMm - 2 * di;
  const zs = zFront + 0.03;
  const screen = flatShape(activeDisplayShape(spec, di), zs, 32);

  const isl = spec.dynamicIsland;
  // fromTop is treated as the distance from the body's top edge to the island centre.
  const iy = spec.heightMm / 2 - isl.fromTop;
  const islandShape = stadium(isl.width, isl.height, 0, iy);
  const island = flatShape(islandShape, zs + 0.025, 32);
  const camR = Math.min(isl.height * 0.26, 1.2);
  const camX = isl.width > isl.height * 1.5 ? isl.width / 2 - isl.height / 2 : 0;
  const fc = new THREE.CircleGeometry(camR, 32);
  fc.translate(camX, iy, zs + 0.05);

  // Earpiece slit in the glass margin above the display
  let earpiece: THREE.BufferGeometry | undefined;
  {
    const inset = layout.glassInset + spec.bezelMm * 0.42;
    const drop = frontDropAtInset(layout.e, inset);
    const tilt = Math.asin(Math.min(1, Math.max(0, (layout.e - inset) / layout.e)));
    const slitW = Math.min(11, spec.widthMm * 0.15);
    const g = new THREE.ShapeGeometry(stadium(slitW, 0.42), 12);
    g.rotateX(-tilt);
    g.translate(0, spec.heightMm / 2 - inset, zFront - drop + 0.035);
    earpiece = g;
  }

  return {
    screen,
    island,
    frontCam: fc,
    earpiece,
    widthMm: W,
    heightMm: H,
    islandCenterFromTopMm: isl.fromTop - di,
    islandHeightMm: isl.height,
  };
}

/**
 * Inner foldable display: one textured plane per half. Both share one wallpaper
 * spanning the open width (u = 0 at the far left of the open device).
 */
function buildInner(spec: PhoneSpec, layout: BodyLayout, zBackInner: number, zFrontInner: number): InnerDisplayParts {
  const W = spec.widthMm;
  const H = spec.heightMm;
  const di = layout.glassInset + spec.bezelMm * 0.9;
  const R = spec.cornerRadiusMm;
  const h = H - 2 * di;
  // Plane spanning from the hinge edge (x = -W/2) to the outer bezel.
  const w = W - di;
  const make = () =>
    continuousRoundedRectCorners(w, h, { tr: Math.max(0.8, R - di), br: Math.max(0.8, R - di), tl: 0.6, bl: 0.6 }, 0, 32);
  const openW = 2 * W;
  const u = (xWorldOpen: number) => (xWorldOpen + 1.5 * W) / openW;
  const v = (y: number) => (y + h / 2) / h;

  // Back half: faces +Z at the inner face, x in [-W/2, W/2 - di]
  const back = new THREE.ShapeGeometry(make(), 32);
  back.translate(-W / 2 + w / 2, 0, 0);
  {
    const pos = back.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = u(pos.getX(i));
      uv[i * 2 + 1] = v(pos.getY(i));
    }
    back.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  back.translate(0, 0, zBackInner + 0.03);

  // Front half (closed pose): faces -Z at z = zFrontInner. Mirror of the back plane.
  const front = new THREE.ShapeGeometry(make(), 32);
  front.translate(-W / 2 + w / 2, 0, 0);
  front.rotateX(Math.PI); // faces -Z, x unchanged (shape is symmetric in y)
  {
    const pos = front.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      // when open (rotation -PI about x=-W/2), local x maps to world -W - x
      uv[i * 2] = u(-W - pos.getX(i));
      uv[i * 2 + 1] = v(pos.getY(i));
    }
    front.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  front.translate(0, 0, zFrontInner - 0.03);
  return { back, front, widthMm: openW - 2 * di, heightMm: h };
}

export function lensWorld(spec: PhoneSpec, p: { x: number; y: number }) {
  return backToWorld(spec, p);
}
