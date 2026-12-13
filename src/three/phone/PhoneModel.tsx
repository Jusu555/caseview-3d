import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PhoneColor, PhoneSpec } from '../../shared/types';
import { duoFold } from '../shared/fold';
import { backToWorld } from '../shared/geometry';
import { createPhoneMaterials, staticMaterials, tickMaterials, type PhoneMaterials } from '../materials/phoneMaterials';
import { frameDetailTextures, wallpaperTexture } from '../materials/textures';
import { annulusGeometry, discGeometry, lensGeometries } from './cameraGeometry';
import { getPhoneGeometry, type PhoneGeometry, type SlabParts } from './phoneGeometry';

export interface PhoneModelProps {
  spec: PhoneSpec;
  color: PhoneColor;
  /** iPhone Duo: 0 closed .. 1 open (already smoothed by the caller). */
  fold?: number;
  screenOn?: boolean;
}

/**
 * Procedural iPhone. Geometry in mm, centred, +Z = screen (see shared/types.ts).
 */
export default function PhoneModel({ spec, color, fold = 0, screenOn = true }: PhoneModelProps) {
  const geo = useMemo(() => getPhoneGeometry(spec), [spec]);
  const mats = usePhoneMaterials(spec, geo, color);
  const screen = useScreenMaterial(spec, geo, color, screenOn, 'lock');
  const innerScreen = useScreenMaterial(spec, geo, color, screenOn, 'inner');
  const S = staticMaterials();

  if (!spec.foldable) {
    return (
      <group>
        <Slab parts={geo.slabs.main} frame={mats.frame} back={mats.back} front={S.frontGlass} />
        <CameraModule spec={spec} geo={geo} mats={mats} />
        <Buttons geo={geo} mats={mats} />
        <Bottom geo={geo} mats={mats} />
        <Display geo={geo} screen={screen} />
        {geo.layout.backGlassAngle == null && <BackInlay spec={spec} geo={geo} mats={mats} />}
      </group>
    );
  }

  const f = duoFold(spec, fold);
  return (
    <group>
      {/* Back half (fixed): rear camera, buttons, port, inner display (right page) */}
      <group>
        <Slab parts={geo.slabs.main} frame={mats.frame} back={mats.back} front={S.frontGlass} />
        <CameraModule spec={spec} geo={geo} mats={mats} />
        <Buttons geo={geo} mats={mats} />
        <Bottom geo={geo} mats={mats} />
        {geo.inner && <mesh geometry={geo.inner.back} material={innerScreen} />}
      </group>
      {/* Front half: rotates about the hinge axis (x = -W/2, z = 0) */}
      <group position={f.pivot}>
        <group rotation={[0, f.angle, 0]}>
          <group position={f.unpivot}>
            <Slab parts={geo.slabs.front!} frame={mats.frame} back={S.frontGlass} front={S.frontGlass} />
            <Display geo={geo} screen={screen} />
            {geo.inner && <mesh geometry={geo.inner.front} material={innerScreen} />}
          </group>
        </group>
      </group>
      <Hinge spec={spec} geo={geo} mats={mats} fold={fold} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

function usePhoneMaterials(spec: PhoneSpec, geo: PhoneGeometry, color: PhoneColor): PhoneMaterials {
  const colorRef = useRef(color);
  colorRef.current = color;
  const mats = useMemo(() => {
    const frameMaps = frameDetailTextures(spec.id, geo.antennaU, 0.85 / geo.outline.perimeter, 0.3);
    return createPhoneMaterials(spec, colorRef.current, frameMaps);
    // Materials are per model; colour changes animate in useFrame below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, geo]);
  useEffect(() => () => mats.dispose(), [mats]);
  useFrame((_, dt) => {
    tickMaterials(mats, colorRef.current, 1 - Math.exp(-dt * 9));
  });
  return mats;
}

function useScreenMaterial(spec: PhoneSpec, geo: PhoneGeometry, color: PhoneColor, on: boolean, layout: 'lock' | 'inner') {
  const enabled = layout === 'lock' || !!geo.inner;
  const tex = useMemo(() => {
    if (!enabled) return null;
    if (layout === 'inner' && geo.inner) {
      return wallpaperTexture({
        widthMm: geo.inner.widthMm,
        heightMm: geo.inner.heightMm,
        tintHex: color.hex,
        islandCenterFromTopMm: 4,
        islandHeightMm: 3,
        layout: 'inner',
        seed: 21,
      });
    }
    return wallpaperTexture({
      widthMm: geo.display.widthMm,
      heightMm: geo.display.heightMm,
      tintHex: color.hex,
      islandCenterFromTopMm: geo.display.islandCenterFromTopMm,
      islandHeightMm: geo.display.islandHeightMm,
      layout: 'lock',
      seed: 7,
    });
  }, [enabled, layout, geo, color.hex]);
  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        name: `screen-${layout}`,
        color: '#000000',
        roughness: 0.05,
        metalness: 0,
        specularIntensity: 0.6,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: on ? 1 : 0,
        envMapIntensity: 0.55,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layout],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    mat.emissiveMap = tex;
    mat.needsUpdate = true;
  }, [mat, tex]);
  const target = on ? 1.12 : 0;
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 8);
    if (Math.abs(mat.emissiveIntensity - target) > 0.001) mat.emissiveIntensity += (target - mat.emissiveIntensity) * k;
    else mat.emissiveIntensity = target;
  });
  void spec;
  return mat;
}

// ---------------------------------------------------------------------------
// Parts
// ---------------------------------------------------------------------------

function Slab({ parts, frame, back, front }: { parts: SlabParts; frame: THREE.Material; back: THREE.Material; front: THREE.Material }) {
  const S = staticMaterials();
  return (
    <group>
      <mesh geometry={parts.slab.frame} material={frame} />
      <mesh geometry={parts.slab.back} material={back} />
      <mesh geometry={parts.slab.front} material={front} />
      <mesh geometry={parts.slab.seam} material={S.seam} />
    </group>
  );
}

function Display({ geo, screen }: { geo: PhoneGeometry; screen: THREE.Material }) {
  const S = staticMaterials();
  const d = geo.display;
  return (
    <group>
      <mesh geometry={d.screen} material={screen} />
      <mesh geometry={d.island} material={S.island} />
      <mesh geometry={d.frontCam} material={S.frontCam} />
      {d.earpiece && <mesh geometry={d.earpiece} material={S.earpiece} />}
    </group>
  );
}

function BackInlay({ spec, geo, mats }: { spec: PhoneSpec; geo: PhoneGeometry; mats: PhoneMaterials }) {
  // Unibody backs: glass inlay below the camera plateau (MagSafe / charging window).
  const g = useMemo(() => inlayGeometry(spec, geo), [spec, geo]);
  const S = staticMaterials();
  return (
    <group>
      <mesh geometry={g.gap} material={S.seam} />
      <mesh geometry={g.glass} material={mats.backGlass} />
    </group>
  );
}

const inlayCache = new Map<string, { glass: THREE.BufferGeometry; gap: THREE.BufferGeometry }>();
function inlayGeometry(spec: PhoneSpec, geo: PhoneGeometry) {
  const hit = inlayCache.get(spec.id);
  if (hit) return hit;
  const e = geo.layout.e;
  const margin = e + 2.4;
  const top = spec.heightMm / 2 - (spec.camera.y + spec.camera.height) - 3.2;
  const bottom = -spec.heightMm / 2 + margin;
  const w = spec.widthMm - 2 * margin;
  const h = top - bottom;
  const cy = (top + bottom) / 2;
  const r = Math.max(2, spec.cornerRadiusMm - margin);
  const mk = (grow: number, z: number) => {
    const s = new THREE.Shape();
    const ww = w / 2 + grow;
    const hh = h / 2 + grow;
    const rr = r + grow;
    s.moveTo(-ww + rr, cy - hh);
    s.lineTo(ww - rr, cy - hh);
    s.absarc(ww - rr, cy - hh + rr, rr, -Math.PI / 2, 0, false);
    s.lineTo(ww, cy + hh - rr);
    s.absarc(ww - rr, cy + hh - rr, rr, 0, Math.PI / 2, false);
    s.lineTo(-ww + rr, cy + hh);
    s.absarc(-ww + rr, cy + hh - rr, rr, Math.PI / 2, Math.PI, false);
    s.lineTo(-ww, cy - hh + rr);
    s.absarc(-ww + rr, cy - hh + rr, rr, Math.PI, Math.PI * 1.5, false);
    const g = new THREE.ShapeGeometry(s, 24);
    g.rotateY(Math.PI); // face -Z
    g.translate(0, 0, z);
    return g;
  };
  const z0 = geo.slabs.main.z0;
  const out = { gap: mk(0.16, z0 - 0.025), glass: mk(0, z0 - 0.05) };
  inlayCache.set(spec.id, out);
  return out;
}

function CameraModule({ spec, geo, mats }: { spec: PhoneSpec; geo: PhoneGeometry; mats: PhoneMaterials }) {
  const S = staticMaterials();
  const cam = spec.camera;
  const zTop = geo.module.zTop;
  const moduleDepth = cam.raise;
  return (
    <group>
      <mesh geometry={geo.module.body} material={mats.module} />
      {cam.lenses.map((l, i) => {
        const p = backToWorld(spec, l);
        const lg = lensGeometries(l.diameter, cam.lensRaise, moduleDepth, l.kind);
        return (
          <group key={i} position={[p.x, p.y, zTop]} rotation={[-Math.PI / 2, 0, 0]}>
            <mesh geometry={lg.ring} material={mats.polished} />
            <mesh geometry={lg.bezel} material={S.lensBlack} />
            <mesh geometry={lg.barrel} material={S.lensBarrel} />
            <mesh geometry={lg.glints} material={mats.polished} />
            <mesh geometry={lg.floor} material={S.lensBlack} />
            {lg.square ? (
              <mesh geometry={lg.square} material={S.lensElementSquare} />
            ) : (
              <mesh geometry={lg.element} material={S.lensElement} />
            )}
            <mesh geometry={lg.cover} material={S.coverGlass} renderOrder={2} />
          </group>
        );
      })}
      <FlushDisc spec={spec} p={cam.flash} zTop={zTop} kind="flash" />
      {cam.lidar && <FlushDisc spec={spec} p={cam.lidar} zTop={zTop} kind="lidar" />}
      {cam.mic && <FlushDisc spec={spec} p={cam.mic} zTop={zTop} kind="mic" />}
    </group>
  );
}

const discCache = new Map<string, { rim: THREE.BufferGeometry; inner: THREE.BufferGeometry }>();
function FlushDisc({ spec, p, zTop, kind }: { spec: PhoneSpec; p: { x: number; y: number; diameter: number }; zTop: number; kind: 'flash' | 'lidar' | 'mic' }) {
  const S = staticMaterials();
  const w = backToWorld(spec, p);
  const key = `${kind}:${p.diameter}`;
  let g = discCache.get(key);
  if (!g) {
    const r = p.diameter / 2;
    if (kind === 'mic') g = { rim: annulusGeometry(r * 0.999, r * 1.6, 0.03, 32), inner: discGeometry(r, 0.035, 32) };
    else g = { rim: annulusGeometry(r * 0.78, r, 0.035, 64), inner: discGeometry(r * 0.8, 0.045, 64) };
    discCache.set(key, g);
  }
  const innerMat = kind === 'flash' ? S.flash : kind === 'lidar' ? S.lidar : S.blackHole;
  return (
    <group position={[w.x, w.y, zTop]} rotation={[-Math.PI / 2, 0, 0]}>
      {kind !== 'mic' && <mesh geometry={g.rim} material={S.flashRim} />}
      <mesh geometry={g.inner} material={innerMat} />
    </group>
  );
}

function Buttons({ geo, mats }: { geo: PhoneGeometry; mats: PhoneMaterials }) {
  return (
    <group>
      {geo.buttons.map((b, i) => (
        <mesh key={i} geometry={b.geo} material={b.kind === 'sapphire' ? mats.cameraControl : mats.polished} />
      ))}
    </group>
  );
}

function Bottom({ geo, mats }: { geo: PhoneGeometry; mats: PhoneMaterials }) {
  const S = staticMaterials();
  const b = geo.bottom;
  return (
    <group>
      <mesh geometry={b.portRim} material={mats.polished} />
      <mesh geometry={b.port} material={S.blackHole} />
      <mesh geometry={b.tongue} material={S.portInner} />
      <mesh geometry={b.holes} material={S.blackHole} />
      <mesh geometry={b.screws} material={S.screw} />
    </group>
  );
}

function Hinge({ spec, geo, mats, fold }: { spec: PhoneSpec; geo: PhoneGeometry; mats: PhoneMaterials; fold: number }) {
  if (!geo.hinge) return null;
  const f = duoFold(spec, fold);
  const half = f.angle / 2;
  // Offset of the barrel centre from the hinge axis, rotated by half the fold angle,
  // so it sits in the groove when closed and tucks under the halves when open.
  const t = Math.min(1, Math.max(0, fold));
  const a = 0.4 + (-2.6 - 0.4) * t; // along local +X
  const x = a * Math.cos(half);
  const z = -a * Math.sin(half);
  return (
    <mesh
      geometry={geo.hinge.barrel}
      material={mats.polished}
      position={[f.pivot[0] + x, 0, z]}
    />
  );
}
