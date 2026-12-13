import * as THREE from 'three';

/**
 * Procedurally generated textures (CanvasTexture / DataTexture). Nothing is
 * downloaded; every texture is cached by its parameters.
 */

const cache = new Map<string, THREE.Texture>();
function cached<T extends THREE.Texture>(key: string, make: () => T): T {
  let t = cache.get(key) as T | undefined;
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function hexToHsl(hex: string) {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  return hsl;
}

const hsl = (h: number, s: number, l: number, a = 1) =>
  `hsla(${((h % 1) + 1) % 1 * 360}, ${Math.round(Math.max(0, Math.min(1, s)) * 100)}%, ${Math.round(Math.max(0, Math.min(1, l)) * 100)}%, ${a})`;

// ---------------------------------------------------------------------------
// Lock-screen wallpaper
// ---------------------------------------------------------------------------

export interface WallpaperOptions {
  /** Physical size of the active display, mm (sets aspect). */
  widthMm: number;
  heightMm: number;
  /** Phone colour the art is tinted towards. */
  tintHex: string;
  /** Where the Dynamic Island / camera sits, mm from the top of the active area. */
  islandCenterFromTopMm: number;
  islandHeightMm: number;
  /** 'lock' = portrait lock screen. 'inner' = unfolded landscape-ish inner display. */
  layout?: 'lock' | 'inner';
  seed?: number;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wallpaperTexture(opt: WallpaperOptions): THREE.CanvasTexture {
  const layout = opt.layout ?? 'lock';
  const key = `wp:${layout}:${opt.widthMm.toFixed(2)}:${opt.heightMm.toFixed(2)}:${opt.tintHex}:${opt.islandCenterFromTopMm}:${opt.seed ?? 0}`;
  return cached(key, () => {
    const pxPerMm = layout === 'inner' ? 9 : 14;
    const W = Math.round(opt.widthMm * pxPerMm);
    const H = Math.round(opt.heightMm * pxPerMm);
    const { c, ctx } = canvas(W, H);
    const rnd = mulberry(opt.seed ?? 7);
    const base = hexToHsl(opt.tintHex);
    // Neutral phone colours get a signature indigo/coral palette; tinted ones lean into their hue.
    const neutral = base.s < 0.12;
    const h0 = neutral ? 0.64 : base.h;
    const deep = hsl(h0 + 0.02, neutral ? 0.55 : 0.55, 0.11);
    const mid = hsl(h0 - 0.04, neutral ? 0.7 : 0.6, 0.32);
    const glow = hsl(h0 + (neutral ? 0.36 : 0.12), 0.85, 0.62);
    const accent = hsl(h0 - (neutral ? 0.12 : 0.08), 0.9, 0.58);

    // Background gradient
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
    g.addColorStop(0, deep);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, hsl(h0 + 0.05, 0.6, 0.08));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Soft colour blooms
    ctx.save();
    ctx.filter = `blur(${Math.round(W * 0.08)}px)`;
    const blooms: [number, number, number, string][] = [
      [0.15, 0.68, 0.55, glow],
      [0.95, 0.42, 0.5, accent],
      [0.5, 1.02, 0.6, hsl(h0 + 0.08, 0.8, 0.45)],
    ];
    for (const [x, y, r, col] of blooms) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x * W, y * H, r * W, r * W * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Flowing ribbons
    const ribbons = 7;
    for (let k = 0; k < ribbons; k++) {
      const t = k / (ribbons - 1);
      const yBase = H * (0.5 + t * 0.32);
      const amp = H * (0.05 + 0.03 * rnd());
      const freq = (Math.PI * 2 * (0.6 + rnd() * 0.5)) / W;
      const phase = rnd() * Math.PI * 2;
      const thick = H * (0.05 + 0.04 * (1 - t));
      const grad = ctx.createLinearGradient(0, yBase - amp, W, yBase + amp);
      grad.addColorStop(0, hsl(h0 + 0.1 * t + (neutral ? 0.3 : 0.1), 0.85, 0.6, 0.0));
      grad.addColorStop(0.35, hsl(h0 + 0.1 * t + (neutral ? 0.33 : 0.1), 0.9, 0.66, 0.55));
      grad.addColorStop(0.7, hsl(h0 - 0.06 * t - 0.04, 0.85, 0.55, 0.45));
      grad.addColorStop(1, hsl(h0 - 0.1, 0.8, 0.5, 0.0));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.beginPath();
      const steps = 80;
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * W;
        const y = yBase + Math.sin(x * freq + phase) * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i--) {
        const x = (i / steps) * W;
        const y = yBase + Math.sin(x * freq + phase + 0.5) * amp * 0.85 + thick;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      // bright edge line
      ctx.strokeStyle = hsl(h0 + 0.15, 0.6, 0.85, 0.35);
      ctx.lineWidth = Math.max(1, W * 0.002);
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const x = (i / steps) * W;
        const y = yBase + Math.sin(x * freq + phase) * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Top vignette so the clock reads well
    const v = ctx.createLinearGradient(0, 0, 0, H * 0.45);
    v.addColorStop(0, 'rgba(0,0,0,0.35)');
    v.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H * 0.45);

    // Film grain
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rnd() - 0.5) * 6;
      d[i] += n;
      d[i + 1] += n;
      d[i + 2] += n;
    }
    ctx.putImageData(img, 0, 0);

    const font = (weight: number, px: number) =>
      `${weight} ${Math.round(px)}px -apple-system, "SF Pro Display", "Helvetica Neue", Inter, "Segoe UI", Roboto, Arial, sans-serif`;
    const mm = pxPerMm;
    const islandY = opt.islandCenterFromTopMm * mm;

    // Status bar (right side: signal, wifi, battery)
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    const sbY = islandY;
    const sbH = 1.6 * mm;
    {
      const right = W - 4.2 * mm;
      // battery
      const bw = 3.9 * mm;
      const bh = 1.75 * mm;
      const bx = right - bw;
      const by = sbY - bh / 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 0.18 * mm;
      roundRect(ctx, bx, by, bw, bh, 0.5 * mm);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      roundRect(ctx, bx + 0.3 * mm, by + 0.3 * mm, (bw - 0.6 * mm) * 0.82, bh - 0.6 * mm, 0.3 * mm);
      ctx.fill();
      ctx.fillRect(bx + bw + 0.15 * mm, sbY - 0.35 * mm, 0.25 * mm, 0.7 * mm);
      // wifi
      const wx = bx - 2.6 * mm;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 0.3 * mm;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(wx, sbY + 0.75 * mm, (0.45 + i * 0.5) * mm, -Math.PI * 0.75, -Math.PI * 0.25);
        ctx.stroke();
      }
      // signal
      const sx = wx - 4.4 * mm;
      for (let i = 0; i < 4; i++) {
        const hh = (0.5 + i * 0.32) * mm;
        roundRect(ctx, sx + i * 0.65 * mm, sbY + sbH / 2 - hh - 0.1 * mm, 0.45 * mm, hh, 0.12 * mm);
        ctx.fill();
      }
    }

    if (layout === 'lock') {
      // Date + time
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.font = font(600, 2.6 * mm);
      const dateY = islandY + opt.islandHeightMm * mm * 0.5 + 6.2 * mm;
      ctx.fillText('Friday, September 18', W / 2, dateY);
      ctx.fillStyle = 'rgba(255,255,255,0.94)';
      ctx.font = font(700, 15.5 * mm);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = 2 * mm;
      ctx.fillText('9:41', W / 2, dateY + 15 * mm);
      ctx.restore();

      // Bottom quick-action buttons (torch + camera)
      const r = 3.3 * mm;
      const by = H - 9.5 * mm;
      for (const bx of [8.4 * mm, W - 8.4 * mm]) {
        ctx.fillStyle = 'rgba(20,20,28,0.42)';
        ctx.beginPath();
        ctx.arc(bx, by, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 0.28 * mm;
      ctx.lineJoin = 'round';
      // torch glyph
      {
        const x = 8.4 * mm;
        ctx.beginPath();
        ctx.moveTo(x - 0.9 * mm, by - 1.6 * mm);
        ctx.lineTo(x + 0.9 * mm, by - 1.6 * mm);
        ctx.lineTo(x + 0.9 * mm, by - 0.8 * mm);
        ctx.lineTo(x + 0.5 * mm, by - 0.1 * mm);
        ctx.lineTo(x + 0.5 * mm, by + 1.7 * mm);
        ctx.lineTo(x - 0.5 * mm, by + 1.7 * mm);
        ctx.lineTo(x - 0.5 * mm, by - 0.1 * mm);
        ctx.lineTo(x - 0.9 * mm, by - 0.8 * mm);
        ctx.closePath();
        ctx.stroke();
      }
      // camera glyph
      {
        const x = W - 8.4 * mm;
        roundRect(ctx, x - 1.7 * mm, by - 1.1 * mm, 3.4 * mm, 2.4 * mm, 0.45 * mm);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, by + 0.1 * mm, 0.7 * mm, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Home indicator
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      roundRect(ctx, W / 2 - 11 * mm, H - 2.2 * mm, 22 * mm, 0.85 * mm, 0.45 * mm);
      ctx.fill();
    } else {
      // Inner display: large clock on the left page, widgets on the right page.
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(255,255,255,0.86)';
      ctx.font = font(600, 3.2 * mm);
      ctx.fillText('Friday, September 18', 9 * mm, 20 * mm);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.font = font(700, 20 * mm);
      ctx.fillText('9:41', 8 * mm, 40 * mm);
      // widget cards
      const cardW = 30 * mm;
      const cardH = 30 * mm;
      const x0 = W - 2 * cardW - 14 * mm;
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          roundRect(ctx, x0 + i * (cardW + 5 * mm), 14 * mm + j * (cardH + 5 * mm), cardW, cardH, 6 * mm);
          ctx.fill();
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      roundRect(ctx, W / 2 - 16 * mm, H - 2.6 * mm, 32 * mm, 1.0 * mm, 0.5 * mm);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// Frame detail: antenna bands + brushed streaks (u = perimeter, v = profile)
// ---------------------------------------------------------------------------

export interface FrameDetail {
  map: THREE.CanvasTexture;
  /** G = roughness, B = metalness */
  rm: THREE.CanvasTexture;
}

/**
 * @param bands  antenna band centres as u (0..1 along the outline perimeter)
 * @param bandWidthU width of each band in u
 */
export function frameDetailTextures(key: string, bands: number[], bandWidthU: number, roughness: number): FrameDetail {
  const map = cached(`fm:${key}`, () => {
    const W = 4096;
    const H = 8;
    const { c, ctx } = canvas(W, H);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#b9b9b9';
    for (const b of bands) ctx.fillRect((b - bandWidthU / 2) * W, 0, Math.max(2, bandWidthU * W), H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  const rm = cached(`frm:${key}:${roughness.toFixed(3)}`, () => {
    const W = 4096;
    const H = 64;
    const { c, ctx } = canvas(W, H);
    const rnd = mulberry(11);
    // brushed streaks run along u (rows vary slightly in roughness)
    for (let y = 0; y < H; y++) {
      const r = Math.max(0.02, Math.min(1, roughness + (rnd() - 0.5) * 0.05));
      ctx.fillStyle = `rgb(0, ${Math.round(r * 255)}, 255)`;
      ctx.fillRect(0, y, W, 1);
    }
    ctx.fillStyle = `rgb(0, ${Math.round(0.62 * 255)}, 0)`;
    for (const b of bands) ctx.fillRect((b - bandWidthU / 2) * W, 0, Math.max(2, bandWidthU * W), H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  });
  return { map, rm };
}

// ---------------------------------------------------------------------------
// Micro-grain normal map (bead-blasted aluminium / frosted glass)
// ---------------------------------------------------------------------------

export function grainNormalMap(): THREE.DataTexture {
  return cached('grain', () => {
    const S = 256;
    const data = new Uint8Array(S * S * 4);
    const rnd = mulberry(3);
    const hgt = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) hgt[i] = rnd();
    // blur once for softer grain
    const hb = new Float32Array(S * S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) s += hgt[((y + dy + S) % S) * S + ((x + dx + S) % S)];
        hb[y * S + x] = s / 9;
      }
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const hx = hb[y * S + ((x + 1) % S)] - hb[y * S + ((x - 1 + S) % S)];
        const hy = hb[((y + 1) % S) * S + x] - hb[((y - 1 + S) % S) * S + x];
        const n = new THREE.Vector3(-hx * 2.5, -hy * 2.5, 1).normalize();
        const i = (y * S + x) * 4;
        data[i] = (n.x * 0.5 + 0.5) * 255;
        data[i + 1] = (n.y * 0.5 + 0.5) * 255;
        data[i + 2] = (n.z * 0.5 + 0.5) * 255;
        data[i + 3] = 255;
      }
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(10, 20);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  });
}

// ---------------------------------------------------------------------------
// Lens internals
// ---------------------------------------------------------------------------

/** 1D radial coating gradient for the front lens element (v = 0 centre .. 1 rim). */
export function lensCoatingTexture(): THREE.CanvasTexture {
  return cached('lensCoat', () => {
    const { c, ctx } = canvas(4, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#010102');
    g.addColorStop(0.22, '#020205');
    g.addColorStop(0.3, '#0b0a1d');
    g.addColorStop(0.45, '#1a1238');
    g.addColorStop(0.6, '#0d1a2a');
    g.addColorStop(0.75, '#08090d');
    g.addColorStop(0.88, '#16161a');
    g.addColorStop(1.0, '#050506');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** Planar radial version of the coating, for square (periscope) elements. */
export function lensCoatingRadialTexture(): THREE.CanvasTexture {
  return cached('lensCoatRadial', () => {
    const S = 256;
    const { c, ctx } = canvas(S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0.0, '#010102');
    g.addColorStop(0.3, '#03030a');
    g.addColorStop(0.5, '#15103a');
    g.addColorStop(0.7, '#0c1828');
    g.addColorStop(1.0, '#060608');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** Flash diffuser: fine Fresnel rings with a warm frosted tone. */
export function flashTexture(): THREE.CanvasTexture {
  return cached('flash', () => {
    const S = 256;
    const { c, ctx } = canvas(S, S);
    ctx.fillStyle = '#efe6cc';
    ctx.fillRect(0, 0, S, S);
    for (let r = S / 2; r > 0; r -= 6) {
      ctx.strokeStyle = r % 12 === 0 ? 'rgba(160,140,90,0.28)' : 'rgba(255,255,240,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // two LED dies hint
    ctx.fillStyle = 'rgba(214,190,120,0.55)';
    ctx.fillRect(S * 0.36, S * 0.44, S * 0.11, S * 0.12);
    ctx.fillRect(S * 0.53, S * 0.44, S * 0.11, S * 0.12);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}
