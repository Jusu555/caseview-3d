import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { PhoneSpec } from '../../shared/types';
import type { ViewPreset } from '../PhoneViewer';
import { backToWorld, MM } from '../shared/geometry';

/**
 * OrbitControls + animated transitions between view presets.
 * Full rotation: unrestricted azimuth, polar 0..PI (straight over the top / under the bottom).
 */
export interface CameraRigProps {
  spec: PhoneSpec;
  view: ViewPreset;
  viewNonce: number;
  autoRotate: boolean;
  /** iPhone Duo smoothed fold, used to re-centre on the open device. */
  fold: number;
  /** Pointer orbit / zoom enabled (default true). */
  interactive?: boolean;
}

const FOV = 30;

interface Pose {
  target: THREE.Vector3;
  position: THREE.Vector3;
}

function fitDistance(wM: number, hM: number, aspect: number, margin = 1.32) {
  const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const dh = hM / 2 / t;
  const dw = wM / 2 / (t * aspect);
  return Math.max(dh, dw) * margin;
}

export function poseFor(spec: PhoneSpec, view: ViewPreset, aspect: number, fold: number): Pose {
  const open = spec.foldable ? Math.min(1, Math.max(0, fold)) : 0;
  const W = spec.widthMm * MM * (1 + open);
  const H = spec.heightMm * MM;
  const D = spec.depthMm * MM;
  const cx = spec.foldable ? -open * (spec.widthMm / 2) * MM : 0;
  const target = new THREE.Vector3(cx, 0, 0);
  const dir = new THREE.Vector3();
  let d = fitDistance(W, H, aspect);
  switch (view) {
    case 'front':
      dir.set(0, 0, 1);
      break;
    case 'back':
      dir.set(0, 0, -1);
      break;
    case 'left':
      dir.set(-1, 0, 0);
      d = fitDistance(D * 4, H, aspect);
      break;
    case 'right':
      dir.set(1, 0, 0);
      d = fitDistance(D * 4, H, aspect);
      break;
    case 'top':
      dir.set(0, 1, 0.0001);
      d = fitDistance(W, W * 0.9, aspect) * 1.2;
      break;
    case 'bottom':
      dir.set(0, -1, 0.0001);
      d = fitDistance(W, W * 0.9, aspect) * 1.2;
      break;
    case 'camera-closeup': {
      const cam = spec.camera;
      // Frame the bounding box of every camera element (lenses, flash, LiDAR, mic).
      const items = [...cam.lenses, cam.flash, ...(cam.lidar ? [cam.lidar] : []), ...(cam.mic ? [cam.mic] : [])];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const it of items) {
        const p = backToWorld(spec, it);
        const r = it.diameter / 2;
        x0 = Math.min(x0, p.x - r);
        x1 = Math.max(x1, p.x + r);
        y0 = Math.min(y0, p.y - r);
        y1 = Math.max(y1, p.y + r);
      }
      const pad = 7;
      target.set(((x0 + x1) / 2) * MM + cx, ((y0 + y1) / 2) * MM, -D / 2);
      dir.set(0.3, 0.2, -1).normalize();
      d = fitDistance((x1 - x0 + 2 * pad) * MM, (y1 - y0 + 2 * pad) * MM, aspect, 1.25);
      break;
    }
    case 'three-quarter':
    default:
      dir.set(0.62, 0.24, -0.75).normalize();
      d *= 1.05;
      break;
  }
  return { target, position: target.clone().add(dir.multiplyScalar(d)) };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Slerp between two directions; falls back to rotating about Y when nearly opposite. */
function slerpDir(a: THREE.Vector3, b: THREE.Vector3, t: number, out: THREE.Vector3) {
  const dot = THREE.MathUtils.clamp(a.dot(b), -1, 1);
  if (dot > 0.9999) return out.copy(b);
  if (dot < -0.999) {
    const axis = Math.abs(a.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    return out.copy(a).applyAxisAngle(axis, Math.PI * t);
  }
  const q = new THREE.Quaternion().setFromUnitVectors(a, b);
  const qi = new THREE.Quaternion().slerp(q, t);
  return out.copy(a).applyQuaternion(qi);
}

export default function CameraRig({ spec, view, viewNonce, autoRotate, fold, interactive = true }: CameraRigProps) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const anim = useRef<{
    t: number;
    dur: number;
    fromT: THREE.Vector3;
    fromDir: THREE.Vector3;
    fromDist: number;
    to: Pose;
  } | null>(null);
  const first = useRef(true);
  const lastCx = useRef(0);
  const lastFit = useRef(0);

  const aspect = size.width / Math.max(1, size.height);

  // Initial pose + transitions on view / nonce / model change
  useEffect(() => {
    const to = poseFor(spec, view, aspect, fold);
    const c = controls.current;
    if (first.current || !c) {
      camera.position.copy(to.position);
      camera.lookAt(to.target);
      if (c) {
        c.target.copy(to.target);
        c.update();
      }
      first.current = false;
      lastCx.current = to.target.x;
      lastFit.current = fitDistance(spec.widthMm * MM * (1 + (spec.foldable ? fold : 0)), spec.heightMm * MM, aspect);
      return;
    }
    const fromDir = camera.position.clone().sub(c.target);
    const fromDist = fromDir.length();
    fromDir.normalize();
    anim.current = { t: 0, dur: 1.1, fromT: c.target.clone(), fromDir, fromDist, to };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, viewNonce, spec.id]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const cancel = () => {
      anim.current = null;
    };
    c.addEventListener('start', cancel);
    return () => c.removeEventListener('start', cancel);
  }, []);

  useFrame((_, dt) => {
    const c = controls.current;
    if (!c) return;
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt / a.dur);
      const k = ease(a.t);
      const toDir = a.to.position.clone().sub(a.to.target);
      const toDist = toDir.length();
      toDir.normalize();
      const tgt = a.fromT.clone().lerp(a.to.target, k);
      const dir = slerpDir(a.fromDir, toDir, k, new THREE.Vector3());
      const dist = THREE.MathUtils.lerp(a.fromDist, toDist, k);
      c.target.copy(tgt);
      camera.position.copy(tgt).add(dir.multiplyScalar(dist));
      if (a.t >= 1) anim.current = null;
      lastCx.current = c.target.x;
      lastFit.current = fitDistance(spec.widthMm * MM * (1 + (spec.foldable ? Math.min(1, Math.max(0, fold)) : 0)), spec.heightMm * MM, aspect);
    } else if (spec.foldable) {
      // keep the unfolding Duo centred (no pan available to the user)
      const open = Math.min(1, Math.max(0, fold));
      const cx = -open * (spec.widthMm / 2) * MM;
      if (view !== 'camera-closeup' && Math.abs(cx - lastCx.current) > 1e-6) {
        const dx = cx - lastCx.current;
        c.target.x += dx;
        camera.position.x += dx;
        lastCx.current = cx;
        // keep the same framing as the device grows / shrinks in width
        const fit = fitDistance(spec.widthMm * MM * (1 + open), spec.heightMm * MM, aspect);
        if (lastFit.current > 0) {
          const off = camera.position.clone().sub(c.target).multiplyScalar(fit / lastFit.current);
          camera.position.copy(c.target).add(off);
        }
        lastFit.current = fit;
      }
    }
    c.autoRotate = autoRotate && !anim.current;
    // drei's <OrbitControls> already calls update() each frame while enabled;
    // only drive it ourselves when interaction is disabled (avoids 2x auto-rotate speed).
    if (!c.enabled) c.update();
  });

  return (
    <OrbitControls
      ref={controls as never}
      makeDefault
      enabled={interactive}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.8}
      zoomSpeed={0.8}
      minDistance={0.045}
      maxDistance={0.9}
      minPolarAngle={0}
      maxPolarAngle={Math.PI}
      autoRotateSpeed={1.1}
    />
  );
}
