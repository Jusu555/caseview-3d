/** Style classification and material / feature parameters derived from image stats + keywords. */
import type { CameraGuard, CaseFeatures, CaseMaterial, CaseStyle } from '../../src/shared/types';
import type { CaseHints } from '../lib/models';
import { hexToRgb, mixHex, saturation } from './raster';

export interface ImageStats {
  /** Mean see-through-ness of the interior (0 = opaque, 1 = fully background-coloured). */
  seeThrough: number;
  /** Lab standard deviation over opaque interior pixels. */
  labStd: number;
  /** Fraction of strong-edge pixels over the opaque interior. */
  edgeDensity: number;
  /** Mean Lab chroma over the opaque interior. */
  chroma: number;
  /** Fraction of the interior that is opaque. */
  opaqueFrac: number;
  /** Dominant colour of the opaque interior. */
  interiorColor?: string;
  /** Dominant colour of the rim band if it differs strongly from the interior (two-tone). */
  rimColor?: string;
  rimOpaque: boolean;
}

export interface StyleDecision {
  style: CaseStyle;
  hasArtwork: boolean;
  reason: string;
}

export function detectArtwork(s: ImageStats): boolean {
  if (s.opaqueFrac < 0.06) return false;
  return (s.labStd > 15 && s.edgeDensity > 0.05) || s.labStd > 26 || (s.edgeDensity > 0.14 && s.labStd > 9);
}

export function classifyStyle(stats: ImageStats | null, h: CaseHints): StyleDecision {
  const art = stats ? detectArtwork(stats) : false;
  const see = stats?.seeThrough ?? 0;
  if (h.leather) return { style: 'leather', hasArtwork: art, reason: 'listing mentions leather' };
  if (h.rugged && !h.clear) return { style: 'rugged', hasArtwork: art, reason: 'listing mentions rugged/armor protection' };
  if (h.chrome && !h.clear && !(stats && see > 0.45)) return { style: 'metallic', hasArtwork: false, reason: 'listing mentions chrome/electroplating' };
  if (h.frosted) return { style: 'frosted', hasArtwork: art && (stats?.opaqueFrac ?? 0) > 0.3, reason: 'listing mentions frosted/translucent' };

  // Clear-case photos usually show a phone through the case; its camera/colour would look like
  // "artwork", so with clear keywords we only call it printed if the listing mentions a print.
  const printKw = h.printed || h.glitter;
  if (stats && (see > 0.45 || (h.clear && see > 0.2))) {
    if (art && (!h.clear || printKw)) return { style: 'printed', hasArtwork: true, reason: 'see-through case with printed artwork' };
    const tinted = h.tinted || (stats.chroma > 14 && stats.opaqueFrac > 0.25);
    return { style: tinted ? 'tinted' : 'clear', hasArtwork: false, reason: 'background visible through the case' };
  }
  if (h.clear) {
    if (art && printKw && !h.tinted) return { style: 'printed', hasArtwork: true, reason: 'clear case with printed design' };
    return { style: h.tinted ? 'tinted' : 'clear', hasArtwork: false, reason: art ? 'listing says clear — the phone shows through' : 'listing says clear/transparent' };
  }
  if (art || h.glitter) return { style: 'printed', hasArtwork: art, reason: art ? 'high colour variance and detail inside the case' : 'glitter finish' };
  if (h.rugged) return { style: 'rugged', hasArtwork: false, reason: 'rugged keywords' };
  if (h.printed && !stats) return { style: 'printed', hasArtwork: false, reason: 'listing mentions a print/pattern' };
  return { style: 'solid', hasArtwork: false, reason: h.silicone ? 'silicone, near-uniform colour' : 'near-uniform colour' };
}

const WHITE = { r: 255, g: 255, b: 255 };

export function materialFor(style: CaseStyle, color: string | undefined, h: CaseHints, rim?: string): CaseMaterial {
  const base = color ?? h.colors[0]?.hex ?? '#2b2b2e';
  let m: CaseMaterial;
  switch (style) {
    case 'clear':
      m = { baseColor: '#f4f7fa', opacity: 0.2, transmission: 0.92, roughness: 0.06, metalness: 0, clearcoat: 1 };
      break;
    case 'tinted': {
      const tint = color && saturation(hexToRgb(color)) > 0.05 ? color : (h.colors[0]?.hex ?? '#5b5f66');
      m = { baseColor: tint, opacity: 0.45, transmission: 0.7, roughness: 0.08, metalness: 0, clearcoat: 1 };
      break;
    }
    case 'frosted':
      m = { baseColor: mixHex(base, WHITE, 0.15), opacity: 0.62, transmission: 0.5, roughness: 0.68, metalness: 0, clearcoat: 0 };
      break;
    case 'printed':
      m = { baseColor: base, opacity: 1, transmission: 0, roughness: h.matte ? 0.6 : 0.32, metalness: 0, clearcoat: h.matte ? 0.1 : 0.7 };
      if (h.clear) Object.assign(m, { baseColor: '#f4f7fa', opacity: 0.25, transmission: 0.85, roughness: 0.08, clearcoat: 1 });
      if (h.glitter) Object.assign(m, { metalness: 0.35, roughness: 0.25, clearcoat: 1 });
      break;
    case 'leather':
      m = { baseColor: base, opacity: 1, transmission: 0, roughness: 0.62, metalness: 0, clearcoat: 0.12 };
      break;
    case 'rugged':
      m = { baseColor: base, opacity: 1, transmission: 0, roughness: 0.82, metalness: 0.04, clearcoat: 0 };
      break;
    case 'metallic':
      m = { baseColor: base, opacity: 1, transmission: 0, roughness: 0.18, metalness: 0.9, clearcoat: 0.8 };
      break;
    case 'solid':
    default:
      m = h.silicone || h.matte
        ? { baseColor: base, opacity: 1, transmission: 0, roughness: h.silicone ? 0.78 : 0.6, metalness: 0, clearcoat: 0 }
        : { baseColor: base, opacity: 1, transmission: 0, roughness: 0.4, metalness: 0, clearcoat: 0.35 };
  }
  if (rim) m.edgeColor = rim;
  else if (h.chrome && (style === 'clear' || style === 'tinted' || style === 'printed' || style === 'frosted')) m.edgeColor = '#d6dade';
  return m;
}

export function featuresFor(style: CaseStyle, h: CaseHints, magsafeDetected: boolean): CaseFeatures {
  const rugged = style === 'rugged';
  const slim = h.slim && !rugged;
  const cameraGuard: CameraGuard = h.cameraSlider ? 'slider' : h.lensRing ? 'covered-ring' : 'raised-lip';
  const wall = rugged ? 3.0 : slim ? 0.8 : style === 'leather' ? 1.6 : style === 'solid' && h.silicone ? 1.5 : 1.3;
  return {
    magsafeRing: h.magsafe || magsafeDetected,
    cameraGuard,
    wallThicknessMm: wall,
    backThicknessMm: rugged ? 2.6 : slim ? 0.7 : h.wallet || h.cardHolder ? 2.2 : style === 'leather' ? 1.5 : 1.2,
    screenLipMm: rugged ? 1.5 : slim ? 0.4 : 0.7,
    cameraLipMm: rugged ? 1.6 : slim ? 0.5 : 0.9,
    buttons: style === 'metallic' || (slim && !h.silicone) ? 'cutout' : 'covered',
    kickstand: h.kickstand,
    lanyardHoles: h.lanyard,
    cornerBumpers: h.cornerBumpers || rugged,
  };
}
