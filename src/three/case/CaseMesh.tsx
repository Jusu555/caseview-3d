/**
 * <CaseMesh> — procedurally generated phone case fitted to a PhoneSpec.
 * Rendered by PhoneViewer inside the same mm-space group as the phone.
 *
 * Rendering assumptions (for the viewer):
 *  - Geometry is in mm, origin = phone centre, +Z = screen (same as the phone).
 *  - Clear / tinted / frosted cases use MeshPhysicalMaterial.transmission. three.js
 *    renders OPAQUE objects into its transmission target first, so the phone (and
 *    anything else that should be visible through the case) must be opaque
 *    (transparent: false). Transparent phone parts will not show through it.
 *  - The case shell is a closed solid drawn FrontSide; the artwork decal is a
 *    transparent, depthWrite=false layer with renderOrder 3.
 *  - The case casts shadows only when opaque.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CaseSpec, PhoneSpec } from '../../shared/types';
import { duoFold } from '../shared/fold';
import { buildCaseGeometry, caseGeometryKey, type CasePieceGeometry } from './caseGeometry';
import { createCaseMaterials, type CaseMaterials } from './materials';

export interface CaseMeshProps {
  phone: PhoneSpec;
  caseSpec: CaseSpec;
  /** 0 = fitted on the phone, 1 = pulled back along -Z for an exploded view. */
  explode: number;
  /** iPhone Duo only: 0 closed .. 1 open (see src/three/shared/fold.ts). */
  fold: number;
  visible: boolean;
  /** Skip easing (explode / fade jump straight to their targets). */
  immediate?: boolean;
  /** Maximum explode distance in mm (default 40). */
  explodeDistanceMm?: number;
  /** Called after (re)building geometry with the triangle count. */
  onBuilt?: (info: { triangles: number; key: string }) => void;
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function CaseMesh({
  phone,
  caseSpec,
  explode,
  fold,
  visible,
  immediate = false,
  explodeDistanceMm = 40,
  onBuilt,
}: CaseMeshProps) {
  const { features, style } = caseSpec;
  const geoKey = caseGeometryKey(phone, features, style);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => buildCaseGeometry(phone, features, style), [geoKey]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => {
    onBuilt?.({ triangles: geo.triangles, key: geo.key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);

  const surfaceTex = useCaseTexture(caseSpec.textures.surface, true);
  const artTex = useCaseTexture(caseSpec.textures.back, false);
  const matKey = JSON.stringify([style, caseSpec.material, !!caseSpec.textures.back]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mats = useMemo(() => createCaseMaterials(caseSpec, surfaceTex), [matKey, surfaceTex]);
  useEffect(() => () => mats.dispose(), [mats]);
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => {
    mats.decal.map = artTex;
    mats.decal.needsUpdate = true;
    invalidate();
  }, [mats, artTex, invalidate]);

  const root = useRef<THREE.Group>(null);
  const backGroup = useRef<THREE.Group>(null);
  const frontExplode = useRef<THREE.Group>(null);
  const anim = useRef({ explode, fade: visible ? 1 : 0, appliedFade: -1 });

  useFrame((_, dtRaw) => {
    const dt = Math.min(0.1, dtRaw);
    const s = anim.current;
    const te = Math.max(0, Math.min(1, explode));
    const tf = visible ? 1 : 0;
    if (immediate) {
      s.explode = te;
      s.fade = tf;
    } else {
      s.explode += (te - s.explode) * (1 - Math.exp(-dt * 7));
      s.fade += (tf - s.fade) * (1 - Math.exp(-dt * 12));
      if (Math.abs(te - s.explode) < 1e-4) s.explode = te;
      if (Math.abs(tf - s.fade) < 2e-3) s.fade = tf;
    }
    const z = explodeDistanceMm * easeInOut(s.explode);
    if (backGroup.current) backGroup.current.position.z = -z;
    if (frontExplode.current) frontExplode.current.position.z = z;
    if (root.current) root.current.visible = s.fade > 0.002;
    if (s.fade !== s.appliedFade) {
      applyFade(mats, s.fade);
      s.appliedFade = s.fade;
    }
  });
  useEffect(() => {
    anim.current.appliedFade = -1;
  }, [mats]);

  const f = duoFold(phone, fold);
  const main = geo.pieces.find((p) => p.id !== 'front')!;
  const front = geo.pieces.find((p) => p.id === 'front');

  return (
    <group ref={root} name="case">
      <group ref={backGroup}>
        <Piece piece={main} mats={mats} art={!!artTex} />
      </group>
      {front && (
        <group position={f.pivot}>
          <group rotation={[0, f.angle, 0]}>
            <group position={f.unpivot}>
              <group ref={frontExplode}>
                <Piece piece={front} mats={mats} art={false} />
              </group>
            </group>
          </group>
        </group>
      )}
    </group>
  );
}

function Piece({ piece, mats, art }: { piece: CasePieceGeometry; mats: CaseMaterials; art: boolean }) {
  const shellMats = useMemo(() => [mats.rim, mats.back], [mats]);
  const opaque = !mats.isClear;
  const ms = piece.magsafeAt;
  return (
    <group>
      <mesh geometry={piece.shell} material={shellMats} castShadow={opaque} receiveShadow renderOrder={1} />
      {piece.cameraLip && <mesh geometry={piece.cameraLip} material={mats.trim} castShadow={opaque} renderOrder={1} />}
      {piece.slider && <mesh geometry={piece.slider} material={mats.trim} castShadow={opaque} renderOrder={1} />}
      {piece.lanyards && <mesh geometry={piece.lanyards} material={mats.trim} castShadow={opaque} renderOrder={1} />}
      {piece.lensRings && <mesh geometry={piece.lensRings} material={mats.metal} castShadow />}
      {piece.stitching && <mesh geometry={piece.stitching} material={mats.thread} />}
      {ms && piece.magsafeRing && mats.seeThroughBack && (
        <mesh geometry={piece.magsafeRing} material={mats.magsafe} position={[ms.x, ms.y, ms.zRing]} />
      )}
      {ms && piece.magsafeEmboss && !mats.seeThroughBack && (
        <mesh geometry={piece.magsafeEmboss} material={mats.emboss} position={[ms.x, ms.y, ms.zSurface - 0.012]} />
      )}
      {ms && piece.kickstand && <mesh geometry={piece.kickstand} material={mats.metal} position={[ms.x, ms.y, piece.zbo]} castShadow />}
      {art && piece.decal && <mesh geometry={piece.decal} material={mats.decal} renderOrder={3} />}
    </group>
  );
}

function applyFade(mats: CaseMaterials, fade: number) {
  for (const m of mats.all) {
    const baseT = !!m.userData.baseTransparent;
    const baseO = (m.userData.baseOpacity as number) ?? 1;
    const wantT = baseT || fade < 0.999;
    if (m.transparent !== wantT) {
      m.transparent = wantT;
      m.needsUpdate = true;
    }
    m.opacity = baseO * fade;
    // keep depth writes for opaque parts while fully visible
    if (!baseT) m.depthWrite = fade > 0.98;
  }
}

/** Load a texture URL (data: or http) once; disposes on change/unmount. */
function useCaseTexture(url: string | undefined, tile: boolean): THREE.Texture | null {
  const gl = useThree((s) => s.gl);
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    setTex(null);
    if (!url) return;
    let cancelled = false;
    let loaded: THREE.Texture | null = null;
    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (t) => {
        if (cancelled) {
          t.dispose();
          return;
        }
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = gl.capabilities.getMaxAnisotropy();
        if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
        t.needsUpdate = true;
        loaded = t;
        setTex(t);
      },
      undefined,
      () => {
        if (!cancelled) setTex(null);
      },
    );
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [url, gl]);
  return tex;
}
