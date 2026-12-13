import { describe, expect, it } from 'vitest';
import { detectCaseHints, detectModels } from '../../server/lib/models';

describe('detectModels', () => {
  const cases: Array<[string, string[]]> = [
    ['Clear Case for iPhone 18 Pro Max', ['iphone-18-pro-max']],
    ['Case for iPhone 18 Pro, MagSafe', ['iphone-18-pro']],
    ['Case for iPhone 18 / 18 Pro / 18 Pro Max', ['iphone-18-pro', 'iphone-18-pro-max', 'iphone-18']],
    ['iPhone 18 Pro/Pro Max Shockproof Case', ['iphone-18-pro', 'iphone-18-pro-max']],
    ['Ốp lưng iP18PM trong suốt', ['iphone-18-pro-max']],
    ['Casing iPhone18ProMax bening', ['iphone-18-pro-max']],
    ['เคสใส iPhone 18e', ['iphone-18e']],
    ['Slim case for iPhone Air 2', ['iphone-air-2']],
    ['Leather folio for iPhone Duo (foldable)', ['iphone-duo']],
    ['Protective case Apple iPhone Fold', ['iphone-duo']],
    ['Case compatible with iPhone 18 Series', ['iphone-18-pro', 'iphone-18-pro-max', 'iphone-18']],
    ['iPhone 17 Pro Max / 18 Pro Max case', ['iphone-18-pro-max']],
    ['for i18 PM and 18P', ['iphone-18-pro', 'iphone-18-pro-max']],
    ['Samsung Galaxy S26 Ultra case 18W charger', []],
  ];
  for (const [title, expected] of cases) {
    it(title, () => {
      const r = detectModels(title);
      expect([...r.compatibleModels].sort()).toEqual([...expected].sort());
    });
  }

  it('ignores "18 pcs" style counts', () => {
    expect(detectModels('iPhone 16 case pack of 18 pcs').compatibleModels).toEqual([]);
    expect(detectModels('iPhone 16 case pack of 18 pcs').otherGenerations).toEqual([16]);
  });

  it('prefers the preferred model when compatible', () => {
    expect(detectModels('iPhone 18 Pro / 18 Pro Max', 'iphone-18-pro-max').suggestedModel).toBe('iphone-18-pro-max');
    expect(detectModels('iPhone 18 Pro / 18 Pro Max', 'iphone-18e').suggestedModel).toBe('iphone-18-pro');
    expect(detectModels('Phone case', 'iphone-18e').suggestedModel).toBe('iphone-18e');
  });
});

describe('detectCaseHints', () => {
  it('detects English style keywords', () => {
    const h = detectCaseHints('Crystal Clear Case with MagSafe, Military Grade Shockproof, Kickstand, Lanyard Strap, Camera Slide Cover');
    expect(h).toMatchObject({ clear: true, magsafe: true, rugged: true, kickstand: true, lanyard: true, cameraSlider: true, cornerBumpers: true });
    expect(h.leather).toBe(false);
  });
  it('detects frosted, silicone, leather, glitter, chrome, wallet', () => {
    expect(detectCaseHints('Matte Translucent Frosted Case').frosted).toBe(true);
    expect(detectCaseHints('Matte clear back case').frosted).toBe(true);
    expect(detectCaseHints('Liquid Silicone Case with microfiber').silicone).toBe(true);
    expect(detectCaseHints('Vegan Leather Case').leather).toBe(true);
    expect(detectCaseHints('Bling Glitter sparkle case').glitter).toBe(true);
    expect(detectCaseHints('Electroplated chrome bumper').chrome).toBe(true);
    expect(detectCaseHints('Wallet case with card holder').cardHolder).toBe(true);
    expect(detectCaseHints('Ultra-thin 0.3mm case').slim).toBe(true);
    expect(detectCaseHints('Smoke tinted case').tinted).toBe(true);
  });
  it('does not confuse "standard" with a stand, or "design for" with print', () => {
    expect(detectCaseHints('Standard fit case').kickstand).toBe(false);
    expect(detectCaseHints('Designed for iPhone 18 Pro').printed).toBe(false);
  });
  it('handles SEA languages', () => {
    expect(detectCaseHints('Casing Bening Anti Crack iPhone 18').clear).toBe(true);
    expect(detectCaseHints('Casing Bening Anti Crack iPhone 18').cornerBumpers).toBe(true);
    expect(detectCaseHints('Ốp lưng trong suốt chống sốc').clear).toBe(true);
    expect(detectCaseHints('Ốp lưng trong suốt chống sốc').rugged).toBe(true);
    expect(detectCaseHints('เคสใส กันกระแทก').clear).toBe(true);
    expect(detectCaseHints('เคสใส กันกระแทก').rugged).toBe(true);
    expect(detectCaseHints('เคสใส่ได้').clear).toBe(false); // "ใส่" (to put on) is not "ใส" (clear)
    expect(detectCaseHints('Casing Kulit Coklat').leather).toBe(true);
    expect(detectCaseHints('Ốp da nam châm').magsafe).toBe(true);
  });
  it('extracts colour words in order', () => {
    expect(detectCaseHints('Lavender Silicone Case, also in Black').colors.map((c) => c.name)).toEqual(['lavender', 'black']);
    expect(detectCaseHints('Rose Gold glitter').colors.map((c) => c.name)).toEqual(['rose gold']);
    expect(detectCaseHints('Casing hitam').colors[0].name).toBe('black');
  });
});
