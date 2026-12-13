/**
 * CONTRACT (owned by the scanner agent — implementation pending).
 * Browser-side client for the scanning API.
 */
import type { CaseSpec, PhoneModelId, ScanError, ScanStage } from '../shared/types';

export interface ScanOptions {
  preferredModel?: PhoneModelId;
  /** Progress callback; the API streams stages via SSE when available. */
  onStage?: (stage: ScanStage, message: string) => void;
  signal?: AbortSignal;
}

export type ScanResult = { ok: true; spec: CaseSpec } | { ok: false; error: ScanError };

export async function scanUrl(_url: string, _opts: ScanOptions = {}): Promise<ScanResult> {
  throw new Error('not implemented');
}

export async function scanImage(_file: File, _opts: ScanOptions & { title?: string } = {}): Promise<ScanResult> {
  throw new Error('not implemented');
}

/** Detect marketplace from a URL client-side for instant UI feedback. */
export function detectMarketplace(_url: string): import('../shared/types').Marketplace | null {
  return null;
}

/** Built-in demo cases so the site works offline / when marketplaces block scraping. */
export async function listDemoCases(): Promise<CaseSpec[]> {
  return [];
}
