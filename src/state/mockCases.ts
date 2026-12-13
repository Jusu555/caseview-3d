/**
 * TEMPORARY UI mock. Used ONLY when listDemoCases() from src/api/client.ts
 * returns [] or throws (i.e. while the scanner's demo cases are pending).
 * Safe to delete once src/api/demoCases.ts ships.
 */
import type { CaseFeatures, CaseSpec } from '../shared/types';

const baseFeatures: CaseFeatures = {
  magsafeRing: true,
  cameraGuard: 'raised-lip',
  wallThicknessMm: 1.2,
  backThicknessMm: 1.2,
  screenLipMm: 0.6,
  cameraLipMm: 0.8,
  buttons: 'covered',
  kickstand: false,
  lanyardHoles: false,
  cornerBumpers: false,
};

export const MOCK_DEMO_CASES: CaseSpec[] = [
  {
    id: 'mock-clear-magsafe',
    source: { marketplace: 'amazon', title: 'Crystal Clear MagSafe Case', brand: 'Lumen', price: '$19.99', rating: 4.6, imageUrls: [] },
    compatibleModels: ['iphone-18-pro'],
    suggestedModel: 'iphone-18-pro',
    style: 'clear',
    material: { baseColor: '#e8eef5', opacity: 0.2, transmission: 0.9, roughness: 0.05, metalness: 0, clearcoat: 1 },
    palette: ['#e8eef5', '#c9d3de', '#9aa7b5'],
    textures: {},
    features: baseFeatures,
    confidence: 0.92,
    notes: ['Demo case (local mock)', 'Detected clear polycarbonate shell with MagSafe ring'],
  },
  {
    id: 'mock-sage-silicone',
    source: { marketplace: 'shopee', title: 'Soft-touch Silicone Case — Sage', brand: 'Moss & Co', price: 'RM 39.00', rating: 4.8, imageUrls: [] },
    compatibleModels: ['iphone-18-pro', 'iphone-18-pro-max'],
    suggestedModel: 'iphone-18-pro',
    style: 'solid',
    material: { baseColor: '#8fa58a', opacity: 1, transmission: 0, roughness: 0.75, metalness: 0, clearcoat: 0 },
    palette: ['#8fa58a', '#6f8669', '#c9d6c3'],
    textures: {},
    features: { ...baseFeatures, cameraGuard: 'raised-lip', screenLipMm: 0.8 },
    confidence: 0.88,
    notes: ['Demo case (local mock)', 'Matte silicone, microfibre lining'],
  },
  {
    id: 'mock-rugged-kickstand',
    source: { marketplace: 'lazada', title: 'Armor Pro Rugged Case with Kickstand', brand: 'Tectonic', price: '₱899', rating: 4.4, imageUrls: [] },
    compatibleModels: ['iphone-18-pro-max'],
    suggestedModel: 'iphone-18-pro-max',
    style: 'rugged',
    material: { baseColor: '#2b2d31', opacity: 1, transmission: 0, roughness: 0.6, metalness: 0.1, clearcoat: 0.2, edgeColor: '#e0662f' },
    palette: ['#2b2d31', '#e0662f', '#5b5e64'],
    textures: {},
    features: { ...baseFeatures, wallThicknessMm: 3, backThicknessMm: 2.4, kickstand: true, cornerBumpers: true, cameraGuard: 'slider', lanyardHoles: true },
    confidence: 0.81,
    notes: ['Demo case (local mock)', 'Two-tone armour with integrated kickstand'],
  },
  {
    id: 'mock-leather-burgundy',
    source: { marketplace: 'etsy', title: 'Handmade Leather Case — Oxblood', brand: 'Atelier North', price: '$64.00', rating: 4.9, imageUrls: [] },
    compatibleModels: ['iphone-duo'],
    suggestedModel: 'iphone-duo',
    style: 'leather',
    material: { baseColor: '#5c2430', opacity: 1, transmission: 0, roughness: 0.55, metalness: 0, clearcoat: 0.15 },
    palette: ['#5c2430', '#3f1820', '#a8705e'],
    textures: {},
    features: { ...baseFeatures, buttons: 'cutout', cameraGuard: 'open' },
    confidence: 0.77,
    notes: ['Demo case (local mock)', 'Full-grain leather wrap'],
  },
  {
    id: 'mock-frosted-lilac',
    source: { marketplace: 'temu', title: 'Frosted Matte Translucent Case', price: '$6.49', rating: 4.2, imageUrls: [] },
    compatibleModels: [],
    style: 'frosted',
    material: { baseColor: '#c9b8e6', opacity: 0.55, transmission: 0.4, roughness: 0.8, metalness: 0, clearcoat: 0 },
    palette: ['#c9b8e6', '#a995cf', '#ece6f6'],
    textures: {},
    features: { ...baseFeatures, magsafeRing: false },
    confidence: 0.7,
    notes: ['Demo case (local mock)', 'Compatibility not stated in listing'],
  },
];
