import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';

/**
 * Self-contained product studio: a softbox/strip-light environment built from
 * Lightformers (no network HDRI), an optional gradient backdrop dome, key/rim
 * lights and a contact shadow.
 *
 * The environment and the direct lights are authored for a camera looking from
 * +Z and are rotated with the camera azimuth every frame ("turntable" studio):
 * orbiting the camera therefore looks exactly like the product turning on a
 * turntable in front of fixed lights, and the rim strips always outline the
 * silhouette whatever the view.
 */
export type StudioBackground = 'light' | 'dark' | 'transparent';

export interface StudioProps {
  background: StudioBackground;
  /** Floor height in metres (just under the phone). */
  floorY: number;
  /** Phone footprint (m) for contact shadow sizing. */
  size: number;
  shadows?: boolean;
}

interface Look {
  top: string;
  bottom: string;
  clear: string;
  /** Base colour of the environment (what dark reflections show). */
  env: string;
  key: number;
  fill: number;
  rim: number;
  /** Large front softbox intensity (flat glass / screen reflections). */
  front: number;
  floor: number;
  shadow: number;
  shadowColor: string;
  dirKey: number;
  dirRim: number;
  ambient: number;
}

const LOOKS: Record<StudioBackground, Look> = {
  light: {
    top: '#f6f7f9',
    bottom: '#dfe2e6',
    clear: '#eceef1',
    env: '#16171a',
    key: 2.6,
    fill: 1.25,
    rim: 5,
    front: 1.5,
    floor: 0.9,
    shadow: 0.5,
    shadowColor: '#1c2230',
    dirKey: 1.5,
    dirRim: 1.1,
    ambient: 0.12,
  },
  dark: {
    top: '#23252a',
    bottom: '#070708',
    clear: '#0d0e10',
    env: '#050506',
    key: 2.4,
    fill: 0.9,
    rim: 8,
    front: 1.2,
    floor: 0.25,
    shadow: 0.75,
    shadowColor: '#000000',
    dirKey: 1.35,
    dirRim: 1.8,
    ambient: 0.06,
  },
  transparent: {
    top: '#000000',
    bottom: '#000000',
    clear: '#000000',
    env: '#030304',
    key: 2.5,
    fill: 0.85,
    rim: 9,
    front: 1.25,
    floor: 0.2,
    shadow: 0.8,
    shadowColor: '#000000',
    dirKey: 1.35,
    dirRim: 2.2,
    ambient: 0.05,
  },
};

export default function Studio({ background, floorY, size, shadows = true }: StudioProps) {
  const L = LOOKS[background];
  const grad = useMemo(() => gradientTexture(), []);
  const strip = useMemo(() => stripTexture(), []);
  const soft = useMemo(() => softboxTexture(), []);
  const lights = useRef<THREE.Group>(null);
  const transparent = background === 'transparent';

  // Turntable: rotate environment + direct lights with the camera azimuth.
  useFrame(({ camera, scene, controls }) => {
    const target = (controls as unknown as { target?: THREE.Vector3 } | null)?.target;
    const dx = camera.position.x - (target?.x ?? 0);
    const dz = camera.position.z - (target?.z ?? 0);
    if (dx * dx + dz * dz < 1e-10) return;
    const az = Math.atan2(dx, dz);
    scene.environmentRotation.set(0, az, 0);
    if (lights.current) lights.current.rotation.y = az;
  });

  const env = useMemo(
    () => (
      <>
        <color attach="background" args={[L.env]} />
        {/* Lightformers auto-aim at the origin. Authored for a camera on +Z looking at -Z. */}
        {/* Overhead softbox */}
        <Lightformer form="rect" intensity={L.key * 1.2} position={[0, 8, 0]} scale={[6, 6, 1]} map={soft} />
        {/* Side softboxes (soft fall-off) -> broad gradients on flat backs / glass */}
        <Lightformer form="rect" intensity={L.key * 1.7} position={[-6, 0.5, 1.5]} scale={[7.5, 9, 1]} map={soft} />
        <Lightformer form="rect" intensity={L.fill * 2.6} position={[6, 0.5, 0.2]} scale={[6.5, 9, 1]} map={soft} />
        {/* Large front panel (above the camera) for soft gradients on flat glass */}
        <Lightformer form="rect" intensity={L.front * 2.4} position={[0, 4.5, 7]} scale={[8, 3.5, 1]} map={grad} />
        {/* Strip lights on the front diagonals -> crisp highlights on the frame chamfer */}
        <Lightformer form="rect" intensity={L.rim * 1.2} position={[-4.5, 0.5, 5]} scale={[0.3, 12, 1]} map={strip} />
        <Lightformer form="rect" intensity={L.rim * 0.9} position={[4.5, 0.5, 5]} scale={[0.25, 12, 1]} map={strip} />
        {/* Rim strips BEHIND the product -> bright outline along the silhouette */}
        <Lightformer form="rect" intensity={L.rim * 1.2} position={[-3, 0.5, -6.5]} scale={[1.1, 12, 1]} map={strip} />
        <Lightformer form="rect" intensity={L.rim * 1.2} position={[3, 0.5, -6.5]} scale={[1.1, 12, 1]} map={strip} />
        <Lightformer form="rect" intensity={L.rim * 0.8} position={[-5.8, 0.5, -3.8]} scale={[0.8, 12, 1]} map={strip} />
        <Lightformer form="rect" intensity={L.rim * 0.8} position={[5.8, 0.5, -3.8]} scale={[0.8, 12, 1]} map={strip} />
        <Lightformer form="rect" intensity={L.rim * 0.6} position={[0, 6, -5]} scale={[10, 0.4, 1]} />
        {/* Floor bounce */}
        <Lightformer form="rect" intensity={L.floor * 0.8} position={[0, -7, 0]} scale={[12, 12, 1]} />
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [background],
  );

  return (
    <>
      {!transparent && <color attach="background" args={[L.clear]} />}
      {!transparent && <Backdrop top={L.top} bottom={L.bottom} />}
      <Environment key={background} resolution={512} frames={1} environmentIntensity={1}>
        {env}
      </Environment>
      <group ref={lights}>
        <ambientLight intensity={L.ambient} />
        {/* key: upper front-left */}
        <directionalLight position={[-2.5, 4, 3]} intensity={L.dirKey} color="#ffffff" />
        {/* rims from behind */}
        <directionalLight position={[3, 2.5, -3.5]} intensity={L.dirRim} color="#f2f5ff" />
        <directionalLight position={[-3, 1.5, -3.5]} intensity={L.dirRim * 0.7} color="#ffffff" />
        {/* soft fill */}
        <directionalLight position={[3, -1, 3]} intensity={L.dirKey * 0.25} color="#ffffff" />
      </group>
      {shadows && (
        <ContactShadows
          position={[0, floorY, 0]}
          scale={size * 3}
          resolution={384}
          blur={2.8}
          far={size * 1.2}
          opacity={L.shadow}
          color={L.shadowColor}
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
        toneMapped: false,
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
  g.addColorStop(0.35, '#d0d0d0');
  g.addColorStop(0.75, '#555555');
  g.addColorStop(1, '#141414');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 256);
  const h = ctx.createLinearGradient(0, 0, 64, 0);
  h.addColorStop(0, 'rgba(0,0,0,0.9)');
  h.addColorStop(0.18, 'rgba(0,0,0,0)');
  h.addColorStop(0.82, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,0.9)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 64, 256);
  gradTex = new THREE.CanvasTexture(c);
  gradTex.colorSpace = THREE.SRGBColorSpace;
  return gradTex;
}

let stripTex: THREE.CanvasTexture | null = null;
/** Strip light: bright core with soft ends (avoids hard-edged reflections). */
function stripTexture() {
  if (stripTex) return stripTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const v = ctx.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, '#000000');
  v.addColorStop(0.15, '#ffffff');
  v.addColorStop(0.85, '#ffffff');
  v.addColorStop(1, '#000000');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 32, 256);
  const h = ctx.createLinearGradient(0, 0, 32, 0);
  h.addColorStop(0, 'rgba(0,0,0,0.85)');
  h.addColorStop(0.3, 'rgba(0,0,0,0)');
  h.addColorStop(0.7, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,0.85)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 32, 256);
  stripTex = new THREE.CanvasTexture(c);
  stripTex.colorSpace = THREE.SRGBColorSpace;
  return stripTex;
}

let softTex: THREE.CanvasTexture | null = null;
/** Softbox with a bright centre and gentle fall-off towards all edges. */
function softboxTexture() {
  if (softTex) return softTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const v = ctx.createLinearGradient(0, 0, 0, 256);
  v.addColorStop(0, '#2a2a2a');
  v.addColorStop(0.3, '#d0d0d0');
  v.addColorStop(0.6, '#a8a8a8');
  // brighter horizontal band slightly below the horizon: glossy flat glass shows
  // it as a crisp sliding highlight, rough metal just blurs it into the gradient
  v.addColorStop(0.655, '#ffffff');
  v.addColorStop(0.715, '#ffffff');
  v.addColorStop(0.77, '#8c8c8c');
  v.addColorStop(1, '#1c1c1c');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, 128, 256);
  const h = ctx.createLinearGradient(0, 0, 128, 0);
  h.addColorStop(0, 'rgba(0,0,0,0.8)');
  h.addColorStop(0.25, 'rgba(0,0,0,0)');
  h.addColorStop(0.75, 'rgba(0,0,0,0)');
  h.addColorStop(1, 'rgba(0,0,0,0.8)');
  ctx.fillStyle = h;
  ctx.fillRect(0, 0, 128, 256);
  softTex = new THREE.CanvasTexture(c);
  softTex.colorSpace = THREE.SRGBColorSpace;
  return softTex;
}
