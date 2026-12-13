/**
 * Case cross-section profile in the (d, z) plane, where d = offset from the
 * phone outline (mm, + outward) and z = world Z (mm).
 *
 * The profile is split in two open paths that meet at the top of the screen lip:
 *   inner: back-plate inner face → back edge arc → inner wall → front arc →
 *          lip inner face → lip top (T)
 *   outer: T → shoulder → outer wall → outer back arc → back-plate outer face
 *
 * Paths are parametrised by a curvature-weighted length `w` so tight arcs get
 * proportionally more samples.
 */

type Seg =
  | { kind: 'line'; d0: number; z0: number; d1: number; z1: number }
  | { kind: 'arc'; cd: number; cz: number; rd: number; rz: number; a0: number; a1: number };

const CURV_WEIGHT = 1.6;

export class ProfilePath {
  private segs: Seg[] = [];
  private w0: number[] = [];
  private wl: number[] = [];
  total = 0;

  line(d0: number, z0: number, d1: number, z1: number) {
    const len = Math.hypot(d1 - d0, z1 - z0);
    if (len < 1e-6) return this;
    this.push({ kind: 'line', d0, z0, d1, z1 }, len);
    return this;
  }

  arc(cd: number, cz: number, rd: number, rz: number, a0: number, a1: number) {
    if (Math.abs(a1 - a0) < 1e-6) return this;
    let len = 0;
    const n = 32;
    for (let i = 0; i < n; i++) {
      const ta = a0 + ((a1 - a0) * i) / n;
      const tb = a0 + ((a1 - a0) * (i + 1)) / n;
      len += Math.hypot(rd * (Math.cos(tb) - Math.cos(ta)), rz * (Math.sin(tb) - Math.sin(ta)));
    }
    const curv = 2 / (rd + rz);
    this.push({ kind: 'arc', cd, cz, rd, rz, a0, a1 }, len * (1 + CURV_WEIGHT * curv));
    return this;
  }

  private push(s: Seg, wlen: number) {
    this.segs.push(s);
    this.w0.push(this.total);
    this.wl.push(wlen);
    this.total += wlen;
  }

  /** Evaluate at weighted length w (clamped). */
  eval(w: number, out: { d: number; z: number } = { d: 0, z: 0 }) {
    const n = this.segs.length;
    let i = 0;
    if (w <= 0) i = 0;
    else if (w >= this.total) i = n - 1;
    else while (i < n - 1 && w > this.w0[i] + this.wl[i]) i++;
    const s = this.segs[i];
    const t = Math.max(0, Math.min(1, (w - this.w0[i]) / this.wl[i]));
    if (s.kind === 'line') {
      out.d = s.d0 + (s.d1 - s.d0) * t;
      out.z = s.z0 + (s.z1 - s.z0) * t;
    } else {
      const a = s.a0 + (s.a1 - s.a0) * t;
      out.d = s.cd + s.rd * Math.cos(a);
      out.z = s.cz + s.rz * Math.sin(a);
    }
    return out;
  }

  /** First w where z crosses `target`. dir = +1 for z non-decreasing paths, -1 otherwise. */
  findZ(target: number, dir: 1 | -1): number {
    const p = { d: 0, z: 0 };
    const f = (w: number) => dir * (this.eval(w, p).z - target);
    if (f(0) >= 0) return 0;
    if (f(this.total) < 0) return this.total;
    let lo = 0;
    let hi = this.total;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (f(m) >= 0) hi = m;
      else lo = m;
    }
    return hi;
  }
}

export interface ProfileConfig {
  /** Phone back plane z (the slab the case wraps). */
  zb: number;
  /** Phone front plane z. */
  zf: number;
  /** Phone edge radius. */
  e: number;
  /** Fit clearance. */
  c: number;
  /** Side wall thickness. */
  t: number;
  /** Back plate thickness. */
  b: number;
  /** Lip height above the front plane. */
  L: number;
  /** Inward overhang of the lip measured from the phone outline. */
  ov: number;
  /** Offset where the back flange meets the flat back plate (negative). */
  dIn: number;
}

export interface ProfilePaths {
  inner: ProfilePath;
  outer: ProfilePath;
  cfg: ProfileConfig;
  zbi: number;
  zbo: number;
  /** Outer back-surface z at offset d (for parts that sit on the shell). */
  outerBackZ: (d: number) => number;
}

export function buildProfile(cfg0: ProfileConfig): ProfilePaths {
  const cfg = { ...cfg0 };
  const { zb, zf, e, c, t, b } = cfg;
  const ov = Math.min(cfg.ov, (e + c) * 0.92);
  const zbi = zb - c;
  const zbo = zb - c - b;
  const zcB = zb + e;
  const zcF = zf - e;
  const theta = Math.acos(Math.max(-1, Math.min(1, (e - ov) / (e + c))));
  const zTheta = zcF + (e + c) * Math.sin(theta);
  const L = Math.max(cfg.L, zTheta - zf + 0.22);
  cfg.L = L;
  const zL = zf + L;
  const r1 = Math.max(0.08, Math.min(0.45, (zL - zTheta) * 0.75, (c + t + ov) * 0.3));

  const inner = new ProfilePath()
    .line(cfg.dIn, zbi, -e, zbi)
    .arc(-e, zcB, e + c, e + c, -Math.PI / 2, 0)
    .line(c, zcB, c, zcF)
    .arc(-e, zcF, e + c, e + c, 0, theta)
    .line(-ov, zTheta, -ov, zL - r1)
    .arc(-ov + r1, zL - r1, r1, r1, Math.PI, Math.PI / 2);

  const outer = new ProfilePath()
    .arc(-ov + r1, zcF, c + t + ov - r1, zL - zcF, Math.PI / 2, 0)
    .line(c + t, zcF, c + t, zcB)
    .arc(-e, zcB, e + c + t, e + c + b, 0, -Math.PI / 2)
    .line(-e, zbo, cfg.dIn, zbo);

  const outerBackZ = (d: number) => {
    if (d <= -e) return zbo;
    const q = Math.min(1, (d + e) / (e + c + t));
    return zcB - (e + c + b) * Math.sqrt(Math.max(0, 1 - q * q));
  };

  return { inner, outer, cfg, zbi, zbo, outerBackZ };
}
