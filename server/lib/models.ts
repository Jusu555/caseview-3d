/**
 * Detect compatible iPhone 18-family models and case style hints from listing text
 * (title, variants, description). Includes basic multilingual keywords for SEA markets.
 */
import type { PhoneModelId } from '../../src/shared/types';
import { PHONE_ORDER } from '../../src/data/phones';

export interface ModelDetection {
  compatibleModels: PhoneModelId[];
  suggestedModel?: PhoneModelId;
  /** Other iPhone generations mentioned (e.g. 16, 17) — useful for notes. */
  otherGenerations: number[];
}

function normaliseForModels(text: string): string {
  let s = ` ${text.toLowerCase()} `;
  s = s.normalize('NFKC');
  s = s.replace(/iphone/g, ' iphone ');
  s = s.replace(/pro\s*-?\s*max/g, ' pro max ');
  s = s.replace(/promax/g, ' pro max ');
  // ip18pm / i18pm / ip18 pro max / 18pm / 18 pm
  s = s.replace(/\b(?:ip|i)(1\d)(?=[\s\-/,|pe]|$)/g, ' iphone $1');
  s = s.replace(/\b(1\d)\s*pm\b/g, ' $1 pro max ');
  s = s.replace(/\b(1\d)\s*p\b/g, ' $1 pro ');
  s = s.replace(/\b(1\d)\s*plus\b/g, ' $1 plus ');
  s = s.replace(/\b(1\d)\s*e\b/g, ' $1e ');
  s = s.replace(/\bair\s*-?\s*2\b/g, ' air2 ');
  s = s.replace(/[^a-z0-9À-￿]+/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function mentionsIphone(text: string): boolean {
  return /iphone|apple|\bip\s?1\d|\bi1\d/i.test(text);
}

/**
 * Parse model mentions. Handles: "iPhone 18 Pro Max", "18 Pro", "iP18PM", "18 Pro/Pro Max",
 * "iPhone 18/18 Pro/18 Pro Max", "iPhone 18e", "Air 2", "iPhone Duo/Fold", "iPhone 18 Series".
 */
export function detectModels(text: string, preferred?: PhoneModelId): ModelDetection {
  const found = new Set<PhoneModelId>();
  const other = new Set<number>();
  if (!text || !mentionsIphone(text)) {
    return { compatibleModels: [], suggestedModel: preferred, otherGenerations: [] };
  }
  const norm = normaliseForModels(text);
  const toks = norm.split(' ');

  const emit = (gen: number, variant: string) => {
    if (gen !== 18) {
      other.add(gen);
      return;
    }
    if (variant === 'pro max' || variant === 'max') found.add('iphone-18-pro-max');
    else if (variant === 'pro') found.add('iphone-18-pro');
    else if (variant === 'e') found.add('iphone-18e');
    else if (variant === 'series') {
      found.add('iphone-18');
      found.add('iphone-18-pro');
      found.add('iphone-18-pro-max');
    } else if (variant === '') found.add('iphone-18');
    // 'plus' / 'mini' don't exist for 18
  };

  let currentGen: number | null = null;
  let lastEnd = -10;
  for (let i = 0; i < toks.length; ) {
    const t = toks[i];
    const num = t.match(/^(1[1-9])(e)?$/);
    // Number tokens count when preceded by "iphone" or when an iPhone context already exists
    if (num && (toks[i - 1] === 'iphone' || currentGen !== null || /\biphone\b/.test(norm))) {
      // Guard against "18 pcs", "18w", "18 months"
      const nxt = toks[i + 1];
      if (nxt && /^(pcs|pc|w|watt|months?|mm|cm|inch|k|karat|ct|x|pack)$/.test(nxt)) {
        i++;
        continue;
      }
      const gen = Number(num[1]);
      let variant = num[2] ? 'e' : '';
      let j = i + 1;
      if (!num[2] && toks[j] === 'pro') {
        variant = 'pro';
        j++;
        if (toks[j] === 'max') {
          variant = 'pro max';
          j++;
        }
      } else if (!num[2] && (toks[j] === 'plus' || toks[j] === 'mini')) {
        variant = toks[j];
        j++;
      } else if (!num[2] && toks[j] === 'series') {
        variant = 'series';
        j++;
      }
      emit(gen, variant);
      currentGen = gen;
      lastEnd = j;
      i = j;
      continue;
    }
    // Continuations like "18 Pro/Pro Max" or "18 / Pro Max"
    if ((t === 'pro' || t === 'max' || t === 'plus') && currentGen !== null && i - lastEnd <= 2) {
      let variant = t;
      let j = i + 1;
      if (t === 'pro' && toks[j] === 'max') {
        variant = 'pro max';
        j++;
      }
      emit(currentGen, variant);
      lastEnd = j;
      i = j;
      continue;
    }
    if (t === 'air2') found.add('iphone-air-2');
    if ((t === 'duo' || t === 'fold' || t === 'foldable') && (toks[i - 1] === 'iphone' || /\biphone\b/.test(norm))) {
      found.add('iphone-duo');
    }
    i++;
  }

  const compatibleModels = PHONE_ORDER.filter((m) => found.has(m));
  let suggestedModel: PhoneModelId | undefined;
  if (preferred && (compatibleModels.length === 0 || compatibleModels.includes(preferred))) suggestedModel = preferred;
  else suggestedModel = compatibleModels[0];
  return { compatibleModels, suggestedModel, otherGenerations: [...other].sort((a, b) => a - b) };
}

// ---------------------------------------------------------------------------
// Style / feature keywords
// ---------------------------------------------------------------------------

export interface CaseHints {
  clear: boolean;
  tinted: boolean;
  frosted: boolean;
  silicone: boolean;
  leather: boolean;
  rugged: boolean;
  glitter: boolean;
  chrome: boolean;
  matte: boolean;
  magsafe: boolean;
  kickstand: boolean;
  lanyard: boolean;
  cameraSlider: boolean;
  lensRing: boolean;
  wallet: boolean;
  cardHolder: boolean;
  slim: boolean;
  cornerBumpers: boolean;
  printed: boolean;
  /** Colour words found, as hex, in order of appearance. */
  colors: { name: string; hex: string }[];
  /** Human-readable list of matched keywords for notes. */
  matched: string[];
}

type Rule = [keyof Omit<CaseHints, 'colors' | 'matched'>, RegExp];

/**
 * Build a case-insensitive regex with Unicode-aware word boundaries (JS \b is ASCII-only,
 * which breaks Vietnamese words like "ốp"). `glued` are substrings for scripts written
 * without spaces (Thai, Chinese) and are matched anywhere.
 */
function kw(words: string, glued?: string): RegExp {
  const bounded = `(?<![\\p{L}\\p{N}])(?:${words})(?![\\p{L}\\p{N}])`;
  return new RegExp(glued ? `${bounded}|${glued}` : bounded, 'iu');
}

const RULES: Rule[] = [
  ['clear', kw('clear|transparent|crystal|see[\\s-]?through|transparente|transparan|bening|jernih|kristal|trong suốt|ốp trong|trong veo', 'ใส(?![\u0e48-\u0e4b])|透明')],
  ['tinted', kw('smoke|smoky|smoked|tint|tinted|colou?red transparent|gradient clear|khói')],
  ['frosted', kw('frost|frosted|translucent|semi[\\s-]?transparent|semi[\\s-]?clear|skin[\\s-]?feel|matte clear|clear matte|nhám mờ', '磨砂')],
  ['matte', kw('matte|matt|doff|nhám', 'ด้าน')],
  ['silicone', kw('liquid silicone|silicone|silicon|silikon|soft[\\s-]?touch|silicona', 'ซิลิโคน|硅胶')],
  ['leather', kw('leather|pu leather|vegan leather|faux leather|kulit|bao da|ốp da|cuero|leder|saffiano', 'หนัง|皮革')],
  ['rugged', kw('rugged|armou?r|shock[\\s-]?proof|military|mil[\\s-]?std|heavy[\\s-]?duty|defender|tough|drop[\\s-]?(?:proof|tested)|full[\\s-]?body|anti[\\s-]?shock|antishock|chống sốc', 'กันกระแทก|防摔')],
  ['glitter', kw('glitter|sparkle|sparkly|bling|shimmer|kim tuyến|quicksand', 'กากเพชร')],
  ['chrome', kw('chrome|electroplat(?:ed|ing)|plating|plated|metallic|mirror|xi mạ', 'ชุบ|电镀')],
  ['magsafe', kw('mag[\\s-]?safe|magnetic|magnet|magnetik|nam châm', 'แม่เหล็ก|磁吸')],
  ['kickstand', kw('kickstand|kick[\\s-]?stand|ring[\\s-]?stand|ring holder|stand|holder ring|giá đỡ', 'ขาตั้ง|支架')],
  ['lanyard', kw('lanyard|strap|crossbody|cross[\\s-]?body|wrist strap|tali|dây đeo|necklace', 'สายคล้อง|挂绳')],
  ['cameraSlider', kw('camera slide|slide camera|sliding|lens cover|camera cover|push window|slide cover|camera shutter|lens slide')],
  ['lensRing', kw('lens protector|camera ring|lens ring|camera protector|lens film|camera lens protection|metal lens')],
  ['wallet', kw('wallet|flip|folio|dompet|ví')],
  ['cardHolder', kw('card holder|card slot|cardholder|card pocket|kartu')],
  ['slim', kw('slim|thin|ultra[\\s-]?thin|0\\.\\d\\s?mm|lightweight|tipis|mỏng|minimalist', 'บาง')],
  ['cornerBumpers', kw('air[\\s-]?cushion|airbag|air bag|bumper|corner protection|reinforced corners|anti[\\s-]?crack|anticrack|shock[\\s-]?proof|drop protection')],
  ['printed', kw('print|printed|pattern|art|artwork|marble|floral|flower|cartoon|cute|motif|graphic|illustration|aesthetic|painting|họa tiết', 'ลาย')],
];

const COLOR_WORDS: Array<[RegExp, string, string]> = [
  [kw('rose gold'), 'rose gold', '#e0bfb8'],
  [kw('space gr[ae]y'), 'space grey', '#535150'],
  [kw('black|hitam|đen|negro|schwarz|noir', 'สีดำ'), 'black', '#1d1d1f'],
  [kw('white|putih|trắng|blanco|weiss', 'สีขาว'), 'white', '#f2f2f0'],
  [kw('navy|midnight blue|dark blue'), 'navy', '#1f2a44'],
  [kw('sky blue|light blue|baby blue|sierra blue'), 'light blue', '#a7c7e7'],
  [kw('blue|biru|xanh dương|azul', 'สีน้ำเงิน|สีฟ้า'), 'blue', '#2f5d9e'],
  [kw('sage|olive|army green'), 'sage', '#9caf88'],
  [kw('mint'), 'mint', '#b5e3cf'],
  [kw('green|hijau|xanh lá|verde', 'สีเขียว'), 'green', '#3b7a57'],
  [kw('teal|turquoise|cyan'), 'teal', '#2a9d8f'],
  [kw('lavender|lilac|light purple'), 'lavender', '#c8b6e2'],
  [kw('purple|violet|ungu|tím|morado', 'สีม่วง'), 'purple', '#6a4c93'],
  [kw('pink|hồng|rosa|blush', 'สีชมพู'), 'pink', '#f4b6c2'],
  [kw('burgundy|wine red|maroon|bordeaux'), 'burgundy', '#6d1f2f'],
  [kw('red|merah|đỏ|rojo', 'สีแดง'), 'red', '#c0392b'],
  [kw('orange|oranye|naranja', 'สีส้ม'), 'orange', '#e67e22'],
  [kw('yellow|kuning|vàng|amarillo', 'สีเหลือง'), 'yellow', '#f4d03f'],
  [kw('saddle brown|saddle|tan|camel|cognac'), 'saddle', '#8b5a2b'],
  [kw('brown|coklat|nâu|marrón', 'สีน้ำตาล'), 'brown', '#6b4423'],
  [kw('beige|cream|ivory|sand|nude'), 'beige', '#e8dcc4'],
  [kw('gr[ae]y|abu[\\s-]?abu|xám|gris|charcoal|graphite', 'สีเทา'), 'grey', '#7d7d7d'],
  [kw('silver|bạc|perak', 'สีเงิน'), 'silver', '#c0c0c0'],
  [kw('gold|emas', 'สีทอง'), 'gold', '#d4af37'],
];

export function detectCaseHints(text: string): CaseHints {
  const t = (text || '').normalize('NFC');
  const hints = { colors: [], matched: [] } as unknown as CaseHints;
  for (const [key, re] of RULES) {
    const m = t.match(re);
    (hints as unknown as Record<string, boolean>)[key] = !!m;
    if (m) hints.matched.push(m[0].trim().toLowerCase());
  }
  // Frosted implies matte translucent; plain "matte" + clear also means frosted.
  if (hints.matte && hints.clear) hints.frosted = true;
  // Rugged cases always have reinforced corners.
  if (hints.rugged) hints.cornerBumpers = true;
  const seen = new Set<string>();
  // Order of appearance
  const positioned: Array<{ idx: number; name: string; hex: string }> = [];
  for (const [re, name, hex] of COLOR_WORDS) {
    const m = re.exec(t);
    if (m && !seen.has(name)) {
      // Avoid "rose gold" also producing "gold"
      if (name === 'gold' && seen.has('rose gold')) continue;
      if (name === 'grey' && seen.has('space grey')) continue;
      seen.add(name);
      positioned.push({ idx: m.index, name, hex });
    }
  }
  positioned.sort((a, b) => a.idx - b.idx);
  hints.colors = positioned.map(({ name, hex }) => ({ name, hex }));
  return hints;
}
