import { useMemo } from 'react';
import * as THREE from 'three';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';

/**
 * Self-contained product studio: softbox environment built from Lightformers
 * (no network HDRI), a gradient backdrop dome, key/rim lights and a contact
 * shadow on an invisible floor.
 */
export interface StudioProps {
  background: 'light' | 'dark';
  /** Floor height in metres (just under the phone). */
  floorY: number;
  /** Phone footprint (m) for contact shadow sizing. */
  size: number;
  shadows?: boolean;
}

const BG = {
  light: { top: '#f5f6f8', bottom: '#d9dce1', env: '#33363c', fog: '#e9ebee' },
  dark: { top: '#202227', bottom: '#060607', env: '#0b0c0e', fog: '#0d0e10' },
};

export default function Studio({ background, floorY, size, shadows = true }: StudioProps) {
  const pal = BG[background];
  const grad = useMemo(() => gradientTexture(), []);
  return (
    <>
      <color attach="background" args={[pal.fog]} />
      <Backdrop top={pal.top} bottom={pal.bottom} />
      <Environment key={background} resolution={256} frames={1} environmentIntensity={1}>
        <color attach="background" args={[pal.env]} />
        {/* Lightformers auto-aim at the origin (target defaults to [0,0,0]). */}
        {/* Overhead softbox */}
        <Lightformer form="rect" intensity={2.4} position={[0, 7, 0]} scale={[7, 7, 1]} />
        {/* Large graded front / back panels: soft top-to-bottom falloff on flat glass and metal */}
        <Lightformer form="rect" map={grad} intensity={2.8} position={[0, 5.2, 7]} scale={[12, 6, 1]} />
        <Lightformer form="rect" map={grad} intensity={2.8} position={[0, 5.2, -7]} scale={[12, 6, 1]} />
        {/* Side softboxes */}
        <Lightformer form="rect" intensity={2.2} position={[-7, 1.5, 0]} scale={[4, 9, 1]} />
        <Lightformer form="rect" intensity={1.4} position={[7, 1.5, 0]} scale={[4, 9, 1]} />
        {/* Thin strip lights on the diagonals -> crisp streaks along the frame */}
        <Lightformer form="rect" intensity={6} position={[-5, 0.5, 5]} scale={[0.5, 10, 1]} />
        <Lightformer form="rect" intensity={6} position={[5, 0.5, -5]} scale={[0.5, 10, 1]} />
        <Lightformer form="rect" intensity={4} position={[5, 0.5, 5]} scale={[0.35, 10, 1]} />
        <Lightformer form="rect" intensity={4} position={[-5, 0.5, -5]} scale={[0.35, 10, 1]} />
        {/* Floor bounce */}
        <Lightformer form="rect" intensity={background === 'dark' ? 0.3 : 0.8} position={[0, -6, 0]} scale={[10, 10, 1]} />
      </Environment>
      <ambientLight intensity={background === 'dark' ? 0.08 : 0.15} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.4} color="#ffffff" />
      <directionalLight position={[-2.5, 3.5, -3]} intensity={1.5} color="#f4f6ff" />
      <directionalLight position={[0, -3, 1]} intensity={0.25} color="#ffffff" />
      {shadows && (
        <ContactShadows
          position={[0, floorY, 0]}
          scale={size * 3}
          resolution={512}
          blur={2.6}
          far={size * 1.2}
          opacity={background === 'dark' ? 0.7 : 0.42}
          color={background === 'dark' ? '#000000' : '#1c2230'}
          frames={Infinity}
        />
      )}
    </>
  );
}

function Backdrop({ top, bottom }: { top: string; bottom: string }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(top) },
          bottom: { value: new THREE.Color(bottom) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top;
          uniform vec3 bottom;
          varying vec3 vDir;
          void main() {
            float t = smoothstep(-0.55, 0.65, vDir.y);
            vec3 c = mix(bottom, top, t);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [top, bottom],
  );
  return (
    <mesh material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[8, 48, 24]} />
    </mesh>
  );
}

let gradTex: THREE.CanvasTexture | null = null;
/** Vertical light falloff (bright top, dim bottom, soft sides) for graded softboxes. */
function gradientTexture() {
  if (gradTex) return gradTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, '#9a9a9a');
  g.addColorStop(1, '#1a1a1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const h = ctx.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,0.85)');
  h.addColorStop(0.22, 'rgba(0,0,0,0)');
  h.addColorStop(0.78, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,0.85)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 64, 256);
  gradTex = new THREE.CanvasTexture(c);
  gradTex.colorSpace = THREE.SRGBColorSpace;
  return gradTex;
}
