import * as THREE from 'three';
import type { CaseFeatures, CaseStyle, PhoneSpec } from '../../shared/types';
import { duoFold } from '../shared/fold';
import { combine } from './builder';
import { bodyEdgeRadius, cameraHole, type HolePoly } from './holes';
import { CaseOutline } from './outline';
import {
  buildCameraLip,
  buildKickstand,
  buildLanyards,
  buildLensRings,
  buildMagsafeEmboss,
  buildMagsafeRing,
  buildSlider,
  buildStitching,
  magsafeCenter,
  triCount,
} from './parts';
import { buildProfile, type ProfilePaths } from './profile';
import { buildPiece, sideLayout } from './shell';

/** Fit clearance between phone and case inner surface, mm. */
export const FIT_CLEARANCE = 0.15;
/** Lip overhang over the display edge, mm. */
export const LIP_OVERHANG = 0.8;

export interface CasePieceGeometry {
  /** 'main' for regular phones; Duo: 'back' (fixed) and 'front' (follows the fold). */
  id: 'main' | 'back' | 'front';
  /** Shell with two groups: 0 = rim (walls/lip/bumper), 1 = back plate. */
  shell: THREE.BufferGeometry;
  /** Outer back face with back-view UVs for the artwork (null when the piece has no back). */
  decal: THREE.BufferGeometry | null;
  cameraLip: THREE.BufferGeometry | null;
  lensRings: THREE.BufferGeometry | null;
  slider: THREE.BufferGeometry | null;
  lanyards: THREE.BufferGeometry | null;
  stitching: THREE.BufferGeometry | null;
  kickstand: THREE.BufferGeometry | null;
  magsafeRing: THREE.BufferGeometry | null;
  magsafeEmboss: THREE.BufferGeometry | null;
  /** World placement helpers (mm). */
  magsafeAt: { x: number; y: number; zRing: number; zSurface: number } | null;
  zbo: number;
}

export interface CaseGeometrySet {
  key: string;
  pieces: CasePieceGeometry[];
  triangles: number;
  dispose(): void;
}

export function caseGeometryKey(phone: PhoneSpec, features: CaseFeatures, style: CaseStyle) {
  return `${phone.id}|${style}|${JSON.stringify(features)}`;
}

function sanitize(f: CaseFeatures, style: CaseStyle): CaseFeatures {
  const n = (v: number, lo: number, hi: number, def: number) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
  return {
    ...f,
    wallThicknessMm: n(f.wallThicknessMm, 0.6, 4, style === 'rugged' ? 2.6 : 1.3),
    backThicknessMm: n(f.backThicknessMm, 0.6, 3.5, 1.2),
    screenLipMm: n(f.screenLipMm, 0.3, 2.5, 0.8),
    cameraLipMm: n(f.cameraLipMm, 0, 2.5, 0.5),
  };
}

export function buildCaseGeometry(phone: PhoneSpec, features0: CaseFeatures, style: CaseStyle): CaseGeometrySet {
  const features = sanitize(features0, style);
  const outline = CaseOutline.forPhone(phone);
  const e = bodyEdgeRadius(phone);
  const W = phone.widthMm;
  const H = phone.heightMm;
  const D = phone.depthMm;
  const duo = !!phone.foldable;
  const fold = duoFold(phone, 0);
  const hole = cameraHole(phone, outline, 0.45);
  const cushion = features.cornerBumpers ? (style === 'rugged' ? 1.35 : 0.8) : style === 'rugged' ? 0.5 : 0;
  const t = features.wallThicknessMm;
  const ov = style === 'rugged' ? 1.0 : LIP_OVERHANG;
  const kkBottom = Math.max(outline.radii[2], outline.radii[3]) * 1.18;

  const profCfg = (zb: number, zf: number) => ({
    zb,
    zf,
    e,
    c: FIT_CLEARANCE,
    t,
    b: features.backThicknessMm,
    L: features.screenLipMm,
    ov,
    dIn: -(e + 0.8),
  });

  const pieces: CasePieceGeometry[] = [];
  const mainZb = -D / 2;
  const mainZf = duo ? fold.backHalfZ[1] : D / 2;
  const buttonZ = (mainZb + mainZf) / 2;
  const sideDepth = mainZf - mainZb;
  const layout = sideLayout(phone, features, style, e, buttonZ, sideDepth, kkBottom);
  const ribAmp = style === 'rugged' ? 0.5 : 0;

  // ---- main / back piece (has the back plate, camera hole, buttons, port)
  {
    const prof = buildProfile(profCfg(mainZb, mainZf));
    const res = buildPiece({
      prof,
      outline,
      zMid: (mainZb + mainZf) / 2,
      hole,
      zTopCut: duo ? mainZf - 0.15 : undefined,
      hinge: duo ? { where: 'top', dMin: -0.3, dMax: FIT_CLEARANCE + t + 2 } : undefined,
      cap: true,
      zcDefault: buttonZ,
      sideCuts: layout.sideCuts,
      bumpsOuter: layout.bumpsOuter,
      bumpsInner: layout.bumpsInner,
      cushion,
      ribs: layout.ribs,
      ribAmp,
      ribPeriod: 2.4,
      W,
      H,
    });
    pieces.push(assemblePiece(duo ? 'back' : 'main', res, phone, features, style, prof, outline, hole, cushion));
  }

  // ---- Duo front piece (frames the cover display, follows the fold)
  if (duo) {
    const zb = fold.frontHalfZ[0];
    const zf = fold.frontHalfZ[1];
    const prof = buildProfile(profCfg(zb, zf));
    const res = buildPiece({
      prof,
      outline,
      zMid: -Infinity,
      zMinCut: zb + 0.15,
      hinge: { where: 'bottom', dMin: -0.3, dMax: FIT_CLEARANCE + t + 2 },
      cap: false,
      zcDefault: (zb + zf) / 2,
      sideCuts: [],
      bumpsOuter: [],
      bumpsInner: [],
      cushion,
      ribs: [],
      ribAmp: 0,
      ribPeriod: 2.4,
      W,
      H,
    });
    pieces.push({
      id: 'front',
      shell: combine([res.rim, res.back]),
      decal: null,
      cameraLip: null,
      lensRings: null,
      slider: null,
      lanyards: null,
      stitching: null,
      kickstand: null,
      magsafeRing: null,
      magsafeEmboss: null,
      magsafeAt: null,
      zbo: prof.zbo,
    });
  }

  const geos = (p: CasePieceGeometry) =>
    [p.shell, p.decal, p.cameraLip, p.lensRings, p.slider, p.lanyards, p.stitching, p.kickstand, p.magsafeRing, p.magsafeEmboss].filter(
      (g): g is THREE.BufferGeometry => !!g,
    );
  let triangles = 0;
  for (const p of pieces) for (const g of geos(p)) if (g !== p.decal && g !== p.magsafeEmboss) triangles += triCount(g);
  return {
    key: caseGeometryKey(phone, features0, style),
    pieces,
    triangles,
    dispose() {
      for (const p of pieces) for (const g of geos(p)) g.dispose();
    },
  };
}

function assemblePiece(
  id: 'main' | 'back',
  res: ReturnType<typeof buildPiece>,
  phone: PhoneSpec,
  features: CaseFeatures,
  style: CaseStyle,
  prof: ProfilePaths,
  outline: CaseOutline,
  hole: HolePoly,
  cushion: number,
): CasePieceGeometry {
  const guard = features.cameraGuard;
  const ms = magsafeCenter(phone);
  const ringThick = Math.min(0.45, prof.cfg.b * 0.4);
  return {
    id,
    shell: combine([res.rim, res.back]),
    decal: res.decal ? res.decal.toGeometry() : null,
    cameraLip: guard === 'raised-lip' || guard === 'slider' ? buildCameraLip(phone, features, hole, prof, outline) : null,
    lensRings: guard === 'covered-ring' ? buildLensRings(phone, prof) : null,
    slider: guard === 'slider' ? buildSlider(phone, hole, prof) : null,
    lanyards: features.lanyardHoles ? buildLanyards(outline, prof, cushion) : null,
    stitching: style === 'leather' ? buildStitching(outline, prof, hole) : null,
    kickstand: features.kickstand ? buildKickstand() : null,
    magsafeRing: features.magsafeRing ? buildMagsafeRing(ringThick) : null,
    magsafeEmboss: features.magsafeRing ? buildMagsafeEmboss() : null,
    magsafeAt: { x: ms.x, y: ms.y, zRing: (prof.zbi + prof.zbo) / 2 - ringThick / 2, zSurface: prof.zbo },
    zbo: prof.zbo,
  };
}
