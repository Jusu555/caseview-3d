import { useId } from 'react';
import type { CaseSpec } from '../shared/types';

/**
 * A flat, studio-style rendering of a case seen from the back (iPhone 18 Pro proportions).
 * Pure SVG: uses the case's material, palette, edge colour, textures and features,
 * so it needs no WebGL and stays crisp at any size.
 */
export function CasePreview({ spec, className }: { spec: CaseSpec; className?: string }) {
  const uid = useId().replace(/[:«»]/g, '');
  const W = 72;
  const H = 150;
  const R = 12.5;
  const m = spec.material;
  const f = spec.features;
  const wall = Math.max(1.4, Math.min(4, f.wallThicknessMm * 1.15));
  const see = m.opacity < 0.85; // translucent: show the phone through the shell
  const edge = m.edgeColor ?? m.baseColor;
  const back = spec.textures.back;
  const surface = spec.textures.surface;
  const camH = 37;
  const lensFill = '#16171a';

  return (
    <svg viewBox={`-6 -6 ${W + 12} ${H + 12}`} className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`clip-${uid}`}>
          <rect x={0} y={0} width={W} height={H} rx={R} />
        </clipPath>
        <linearGradient id={`gloss-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0.34 * (1 - m.roughness) + 0.04} />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity={0.1 + 0.08 * m.roughness} />
        </linearGradient>
        <linearGradient id={`phone-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e4e5e7" />
          <stop offset="1" stopColor="#c9cbce" />
        </linearGradient>
        {surface && (
          <pattern id={`surf-${uid}`} patternUnits="userSpaceOnUse" width="36" height="36">
            <image href={surface} width="36" height="36" preserveAspectRatio="none" />
          </pattern>
        )}
      </defs>

      <g clipPath={`url(#clip-${uid})`}>
        {/* Phone underneath (only visible through translucent cases) */}
        {see && (
          <>
            <rect x={0} y={0} width={W} height={H} fill={`url(#phone-${uid})`} />
            <rect x={wall} y={4} width={W - wall * 2} height={camH} rx={7} fill="#b9bcc0" />
          </>
        )}

        {/* Shell */}
        <rect x={0} y={0} width={W} height={H} fill={m.baseColor} fillOpacity={see ? Math.max(0.18, m.opacity) : 1} />
        {surface && <rect x={0} y={0} width={W} height={H} fill={`url(#surf-${uid})`} opacity={0.55} style={{ mixBlendMode: 'multiply' }} />}
        {back && <image href={back} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />}

        {/* Camera plateau cut-out + lenses */}
        <rect
          x={wall - 0.4}
          y={3.6}
          width={W - (wall - 0.4) * 2}
          height={camH + 0.8}
          rx={7.4}
          fill={f.cameraGuard === 'slider' ? '#2a2c30' : 'rgba(20,21,24,.14)'}
        />
        <rect x={wall} y={4} width={W - wall * 2} height={camH} rx={7} fill={see ? 'rgba(255,255,255,.08)' : '#2b2c30'} />
        {[
          [13.5, 13],
          [13.5, 31],
          [30.5, 22],
        ].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r={8.1} fill="#3a3c41" />
            <circle cx={cx} cy={cy} r={6.4} fill={lensFill} />
            <circle cx={cx - 1.8} cy={cy - 1.8} r={1.5} fill="#fff" fillOpacity={0.22} />
          </g>
        ))}
        <circle cx={W - 12.5} cy={13} r={3.1} fill="#d9d4c4" />
        <circle cx={W - 12.5} cy={31} r={3.1} fill="#1d1e21" />
        {f.cameraGuard === 'slider' && <rect x={wall + 1} y={camH + 6} width={22} height={3} rx={1.5} fill="#3b3e44" />}

        {/* MagSafe ring */}
        {f.magsafeRing && (
          <g fill="none" stroke={see ? 'rgba(255,255,255,.75)' : 'rgba(0,0,0,.16)'} strokeWidth={1.1}>
            <circle cx={W / 2} cy={88} r={21} />
            <path d={`M${W / 2} ${88 + 21} v 8`} />
          </g>
        )}

        {/* Kickstand */}
        {f.kickstand && <rect x={W / 2 - 13} y={70} width={26} height={44} rx={6} fill="rgba(0,0,0,.18)" stroke="rgba(255,255,255,.08)" />}

        {/* Gloss / shading */}
        <rect x={0} y={0} width={W} height={H} fill={`url(#gloss-${uid})`} />
      </g>

      {/* Bumper / edge */}
      <rect
        x={wall / 2}
        y={wall / 2}
        width={W - wall}
        height={H - wall}
        rx={R - wall / 2}
        fill="none"
        stroke={edge}
        strokeOpacity={see ? Math.min(1, m.opacity + 0.45) : 1}
        strokeWidth={wall}
      />
      {f.cornerBumpers && (
        <g fill="none" stroke={edge} strokeWidth={wall * 2.4} strokeLinecap="round">
          {[
            `M${wall} ${R + 7} V${R} A${R - wall} ${R - wall} 0 0 1 ${R} ${wall} H${R + 7}`,
            `M${W - R - 7} ${wall} H${W - R} A${R - wall} ${R - wall} 0 0 1 ${W - wall} ${R} V${R + 7}`,
            `M${W - wall} ${H - R - 7} V${H - R} A${R - wall} ${R - wall} 0 0 1 ${W - R} ${H - wall} H${W - R - 7}`,
            `M${R + 7} ${H - wall} H${R} A${R - wall} ${R - wall} 0 0 1 ${wall} ${H - R} V${H - R - 7}`,
          ].map((d) => (
            <path key={d} d={d} strokeOpacity={see ? 0.85 : 1} />
          ))}
        </g>
      )}
      <rect x={0.25} y={0.25} width={W - 0.5} height={H - 0.5} rx={R} fill="none" stroke="rgba(0,0,0,.18)" strokeWidth={0.5} />
    </svg>
  );
}
