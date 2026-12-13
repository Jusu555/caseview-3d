/**
 * CONTRACT (owned by the 3D agent).
 * The UI imports ONLY this component from src/three.
 */
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CaseSpec, PhoneModelId } from '../shared/types';
import { getPhone, PHONE_ORDER } from '../data/phones';
import { getPhoneGeometry } from './phone/phoneGeometry';
import { MM } from './shared/geometry';
import PhoneModel from './phone/PhoneModel';
import Studio from './scene/Studio';
import CameraRig from './scene/CameraRig';
import CaseMesh from './case/CaseMesh';

export type ViewPreset = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'three-quarter' | 'camera-closeup';

export interface PhoneViewerProps {
  phoneId: PhoneModelId;
  colorId: string;
  /** Case to fit; null = bare phone. */
  caseSpec: CaseSpec | null;
  /** Toggle the case visibility without unloading it (for before/after). */
  showCase: boolean;
  /** Animate the camera to a preset; change `viewNonce` to re-trigger the same preset. */
  view?: ViewPreset;
  viewNonce?: number;
  autoRotate?: boolean;
  /** 0 = phone/case fitted, 1 = case pulled away from the phone (exploded view). */
  explode?: number;
  /** iPhone Duo only: 0 = closed, 1 = fully open. */
  fold?: number;
  /** Show the lock screen wallpaper on the display. */
  screenOn?: boolean;
  /** Studio background tone. 'transparent' = no backdrop (page colour shows through), lighting tuned for a dark page. */
  background?: 'light' | 'dark' | 'transparent';
  className?: string;
  /** Called with a PNG data URL when `captureNonce` changes (for "Save image"). */
  captureNonce?: number;
  onCapture?: (dataUrl: string) => void;
  /** Optional: called once the first frames (environment + model) have rendered (e.g. to fade the canvas in). */
  onReady?: () => void;
  /** Optional: allow orbit / zoom with pointer + wheel (default true). false = pointer events pass through to the page. */
  interactive?: boolean;
  /** Optional: contact shadow under the phone (default true). */
  shadows?: boolean;
  /** Optional: animate fold/explode changes smoothly (default true). Set false for exact stills. */
  smooth?: boolean;
}

/** Tone-mapping exposure per background. */
const EXPOSURE: Record<NonNullable<PhoneViewerProps['background']>, number> = {
  light: 0.95,
  dark: 1.0,
  transparent: 0.98,
};

export default function PhoneViewer(props: PhoneViewerProps) {
  const { className, background = 'light', interactive = true } = props;
  return (
    <div
      className={className}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        touchAction: interactive ? 'none' : 'auto',
        pointerEvents: interactive ? undefined : 'none',
      }}
    >
      <Canvas
        dpr={[1, 2]}
        frameloop="demand"
        gl={{
          antialias: true,
          alpha: true,
          premultipliedAlpha: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.NeutralToneMapping,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          gl.toneMappingExposure = EXPOSURE[background];
          gl.setClearColor(0x000000, 0);
        }}
        camera={{ fov: 30, near: 0.004, far: 30, position: [0.2, 0.08, -0.35] }}
        style={{ width: '100%', height: '100%', display: 'block', background: 'transparent' }}
      >
        <Suspense fallback={null}>
          <Scene {...props} background={background} interactive={interactive} />
        </Suspense>
      </Canvas>
    </div>
  );
}

function Scene({
  phoneId,
  colorId,
  caseSpec,
  showCase,
  view = 'three-quarter',
  viewNonce = 0,
  autoRotate = false,
  explode = 0,
  fold = 0,
  screenOn = true,
  background = 'light',
  captureNonce,
  onCapture,
  onReady,
  shadows = true,
  smooth = true,
  interactive = true,
}: PhoneViewerProps) {
  const spec = getPhone(phoneId);
  const color = useMemo(() => spec.colors.find((c) => c.id === colorId) ?? spec.colors[0], [spec, colorId]);
  const targetFold = spec.foldable ? fold : 0;
  const sFold = useSmoothed(targetFold, smooth, 7);
  const sExplode = useSmoothed(explode, smooth, 7);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    gl.toneMappingExposure = EXPOSURE[background];
    gl.setClearColor(0x000000, 0);
  }, [gl, background]);

  // Render on demand: keep the loop alive for a while after any prop change
  // (camera transitions, colour fades, case explode/fold easing, model swap).
  const invalidate = useThree((s) => s.invalidate);
  const busyUntil = useRef(0);
  useEffect(() => {
    busyUntil.current = performance.now() + 2600;
    invalidate();
  }, [invalidate, phoneId, colorId, caseSpec, showCase, view, viewNonce, explode, fold, screenOn, background, shadows]);
  useFrame(() => {
    if (autoRotate || performance.now() < busyUntil.current) invalidate();
  });

  // Pre-build every model's geometry while idle so switching models is instant.
  useEffect(() => {
    const ric: (cb: () => void) => number =
      (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback ??
      ((cb: () => void) => window.setTimeout(cb, 200));
    let cancelled = false;
    const queue = [...PHONE_ORDER];
    const step = () => {
      if (cancelled) return;
      const id = queue.shift();
      if (!id) return;
      getPhoneGeometry(getPhone(id));
      ric(step);
    };
    const t = window.setTimeout(() => ric(step), 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, []);

  // Model swap: quick settle animation (scale + slight turn)
  const swap = useRef<THREE.Group>(null);
  const swapT = useRef(1);
  useEffect(() => {
    swapT.current = 0;
  }, [phoneId]);
  useFrame((_, dt) => {
    const g = swap.current;
    if (!g) return;
    if (swapT.current < 1) {
      swapT.current = Math.min(1, swapT.current + dt / 0.55);
      const k = 1 - Math.pow(1 - swapT.current, 3);
      const s = 0.94 + 0.06 * k;
      g.scale.setScalar(s);
      g.rotation.y = (1 - k) * 0.25;
    } else if (g.scale.x !== 1) {
      g.scale.setScalar(1);
      g.rotation.y = 0;
    }
  });

  const floorY = -(spec.heightMm / 2 + 8) * MM;
  const size = Math.max(spec.widthMm, spec.heightMm) * MM;

  return (
    <>
      <Studio background={background} floorY={floorY} size={size} shadows={shadows} />
      <group ref={swap}>
        <group scale={MM}>
          <PhoneModel key={spec.id} spec={spec} color={color} fold={sFold} screenOn={screenOn} />
          {caseSpec && <CaseMesh phone={spec} caseSpec={caseSpec} explode={sExplode} fold={sFold} visible={showCase} />}
        </group>
      </group>
      <CameraRig spec={spec} view={view} viewNonce={viewNonce} autoRotate={autoRotate} fold={sFold} interactive={interactive} />
      <Capture nonce={captureNonce} onCapture={onCapture} />
      <ReadySignal onReady={onReady} />
    </>
  );
}

/** Critically-damped follow of a scalar prop; re-renders only while moving. */
function useSmoothed(target: number, enabled: boolean, rate: number) {
  const [value, setValue] = useState(target);
  const cur = useRef(target);
  useFrame((_, dt) => {
    if (!enabled) {
      if (cur.current !== target) {
        cur.current = target;
        setValue(target);
      }
      return;
    }
    const d = target - cur.current;
    if (d === 0) return;
    if (Math.abs(d) < 0.0015) cur.current = target;
    else cur.current += d * (1 - Math.exp(-dt * rate));
    setValue(cur.current);
  });
  return enabled ? value : target;
}

function Capture({ nonce, onCapture }: { nonce?: number; onCapture?: (dataUrl: string) => void }) {
  const { gl, scene, camera } = useThree();
  const last = useRef(nonce);
  useEffect(() => {
    if (nonce === undefined || nonce === last.current) return;
    last.current = nonce;
    if (!onCapture) return;
    gl.render(scene, camera);
    onCapture(gl.domElement.toDataURL('image/png'));
  }, [nonce, onCapture, gl, scene, camera]);
  return null;
}

function ReadySignal({ onReady }: { onReady?: () => void }) {
  const frames = useRef(0);
  const done = useRef(false);
  const cb = useRef(onReady);
  cb.current = onReady;
  useFrame(({ invalidate }) => {
    if (done.current) return;
    invalidate();
    frames.current++;
    if (frames.current >= 4) {
      done.current = true;
      cb.current?.();
    }
  });
  return null;
}
