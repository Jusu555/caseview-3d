/**
 * Shared contracts between the 3D engine (src/three), the UI (src/components)
 * and the scanning API (server/). Keep this file dependency-free so it can be
 * imported from both the browser bundle and the Node server.
 *
 * Coordinate conventions (used everywhere in src/three):
 *  - All phone/case geometry is authored in MILLIMETRES, centred at the origin.
 *  - +Y is up (phone height), +X is the phone's right edge when looking at the
 *    SCREEN, +Z points out of the screen. The back faces -Z.
 *  - "Back-view" coordinates (BackPoint) are measured in mm from the top-left
 *    corner of the back as you look AT the back. Convert with backToWorld().
 *  - The <PhoneViewer> wraps everything in a group scaled by 0.001 (mm -> m).
 */

export type PhoneModelId =
  | 'iphone-18-pro'
  | 'iphone-18-pro-max'
  | 'iphone-duo'
  | 'iphone-18'
  | 'iphone-18e'
  | 'iphone-air-2';

export type ReleaseStatus = 'available' | 'expected';

export interface PhoneColor {
  id: string;
  name: string;
  /** Main frame / back colour. */
  hex: string;
  /** Optional slightly different tone for the frame/edges. */
  frameHex?: string;
  finish: 'anodized-aluminum' | 'titanium' | 'glass-matte' | 'glass-gloss';
}

/** A point on the back of the phone, in mm from the back's top-left corner (viewed from behind). */
export interface BackPoint {
  x: number;
  y: number;
}

export interface Lens extends BackPoint {
  /** Outer diameter of the lens ring, mm. */
  diameter: number;
  kind: 'main' | 'ultrawide' | 'telephoto';
}

export interface CameraModule {
  /**
   * plateau-full : edge-to-edge raised bar (iPhone 17/18 Pro, Air).
   * island       : rounded-square raised island (iPhone 16/17/18 style).
   * pill         : vertical or horizontal pill-shaped island.
   */
  kind: 'plateau-full' | 'island' | 'pill';
  /** Bounding rect of the raised module, back-view mm. For plateau-full, x=0 and width=phone width. */
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadius: number;
  /** How far the module stands proud of the back glass, mm. */
  raise: number;
  /** Extra protrusion of each lens ring above the module, mm. */
  lensRaise: number;
  lenses: Lens[];
  flash: BackPoint & { diameter: number };
  lidar?: BackPoint & { diameter: number };
  mic?: BackPoint & { diameter: number };
}

export type ButtonKind = 'action' | 'volume-up' | 'volume-down' | 'side' | 'camera-control';

export interface SideButton {
  kind: ButtonKind;
  /** Side as seen from the SCREEN: left = -X, right = +X. */
  side: 'left' | 'right';
  /** Distance from the top edge to the button's top end, mm. */
  fromTop: number;
  length: number;
  /** Button cross-section height (along Z), mm. */
  thickness: number;
  /** camera-control is a flush sapphire button; others protrude. */
  flush?: boolean;
}

export interface PhoneSpec {
  id: PhoneModelId;
  name: string;
  status: ReleaseStatus;
  /** Short marketing-free description for the UI. */
  tagline: string;
  displayInches: number;
  heightMm: number;
  widthMm: number;
  depthMm: number;
  weightG?: number;
  /** Plan-view corner radius of the body (continuous-curvature approximated). */
  cornerRadiusMm: number;
  /** Radius of the rounded side edge where frame meets glass. */
  edgeRadiusMm: number;
  /** Black border around the active display area, mm. */
  bezelMm: number;
  dynamicIsland: { width: number; height: number; fromTop: number };
  camera: CameraModule;
  buttons: SideButton[];
  /** USB-C port on the bottom edge. */
  port: { width: number; height: number };
  colors: PhoneColor[];
  /** Foldable data (iPhone Duo). Closed dimensions are the main dims above. */
  foldable?: {
    openWidthMm: number;
    openDepthMm: number;
    /** Cover (outer) display bezel and size are the main display; inner display spans open width. */
    innerDisplayInches: number;
  };
  /** Notes shown in the UI, e.g. that dimensions are estimates for unreleased models. */
  notes?: string;
}

// ---------------------------------------------------------------------------
// Case scanning contract
// ---------------------------------------------------------------------------

export type Marketplace =
  | 'amazon'
  | 'shopee'
  | 'lazada'
  | 'aliexpress'
  | 'temu'
  | 'tokopedia'
  | 'ebay'
  | 'walmart'
  | 'etsy'
  | 'upload'
  | 'generic';

export type CaseStyle =
  | 'clear' // fully transparent TPU/PC
  | 'tinted' // transparent with colour tint
  | 'frosted' // matte translucent
  | 'solid' // opaque single colour (silicone, plastic)
  | 'printed' // artwork / pattern on the back
  | 'leather' // leather or faux leather texture
  | 'rugged' // thick bumper, armour style
  | 'metallic'; // chrome / electroplated

export type CameraGuard = 'open' | 'raised-lip' | 'covered-ring' | 'slider';

export interface CaseMaterial {
  /** Base colour of the case shell (#rrggbb). */
  baseColor: string;
  /** 0 = invisible, 1 = opaque. Clear cases ~0.15–0.3. */
  opacity: number;
  /** Physical transmission for glass-like clear cases (0..1). */
  transmission: number;
  roughness: number;
  metalness: number;
  clearcoat: number;
  /** Colour of the bumper/edge if different (two-tone cases). */
  edgeColor?: string;
}

export interface CaseFeatures {
  magsafeRing: boolean;
  cameraGuard: CameraGuard;
  /** Wall thickness around the frame, mm (slim ~0.8, standard ~1.4, rugged ~3). */
  wallThicknessMm: number;
  /** Thickness of the back plate, mm. */
  backThicknessMm: number;
  /** Lip that rises above the screen, mm. */
  screenLipMm: number;
  /** Lip around the camera module, mm. */
  cameraLipMm: number;
  buttons: 'covered' | 'cutout';
  kickstand: boolean;
  lanyardHoles: boolean;
  /** Reinforced air-cushion corners. */
  cornerBumpers: boolean;
}

export interface CaseSource {
  url?: string;
  marketplace: Marketplace;
  title: string;
  brand?: string;
  price?: string;
  currency?: string;
  rating?: number;
  /** Product images (proxied through /api/image when served to the browser). */
  imageUrls: string[];
}

export interface CaseTextures {
  /**
   * Rectified artwork for the back panel, as a data: URL (PNG with alpha) or
   * an /api/image?... URL. Aspect ratio matches the target phone's back.
   * Fully transparent pixels = see-through (shows the phone).
   */
  back?: string;
  /** Optional tileable texture for leather/fabric surfaces. */
  surface?: string;
}

export interface CaseSpec {
  id: string;
  source: CaseSource;
  /** Models detected from the listing title/variants. Empty = unknown. */
  compatibleModels: PhoneModelId[];
  /** Best-guess model the user probably wants to preview. */
  suggestedModel?: PhoneModelId;
  style: CaseStyle;
  material: CaseMaterial;
  /** Dominant colours, most prominent first. */
  palette: string[];
  textures: CaseTextures;
  features: CaseFeatures;
  /** 0..1 how confident the scanner is in the extracted look. */
  confidence: number;
  /** Human-readable scan log lines ("Found 7 product images", ...). */
  notes: string[];
}

export interface ScanRequest {
  url: string;
  /** Model the user currently has selected; helps choose a variant image. */
  preferredModel?: PhoneModelId;
}

export interface ScanError {
  error: string;
  code: 'invalid_url' | 'blocked' | 'not_found' | 'no_images' | 'timeout' | 'internal';
  /** Partial data if any (e.g. title found but images blocked). */
  partial?: Partial<CaseSpec>;
  hint?: string;
}

export type ScanStage =
  | 'resolving'
  | 'fetching'
  | 'extracting'
  | 'analyzing'
  | 'segmenting'
  | 'fitting'
  | 'done';
