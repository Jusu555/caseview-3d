import type { CaseSpec, ScanError } from '../../src/shared/types';

export type ScanErrorCode = ScanError['code'];

const STATUS: Record<ScanErrorCode, number> = {
  invalid_url: 400,
  not_found: 404,
  no_images: 422,
  blocked: 502,
  timeout: 504,
  internal: 500,
};

/** Error carrying a ScanError body; thrown anywhere in the scan pipeline. */
export class ScanFailure extends Error {
  readonly code: ScanErrorCode;
  readonly hint?: string;
  partial?: Partial<CaseSpec>;

  constructor(code: ScanErrorCode, message: string, opts: { hint?: string; partial?: Partial<CaseSpec> } = {}) {
    super(message);
    this.name = 'ScanFailure';
    this.code = code;
    this.hint = opts.hint;
    this.partial = opts.partial;
  }

  get status(): number {
    return STATUS[this.code];
  }

  toJSON(): ScanError {
    const body: ScanError = { error: this.message, code: this.code };
    if (this.hint) body.hint = this.hint;
    if (this.partial) body.partial = this.partial;
    return body;
  }
}

/** Thrown by the network layer when a target URL is not allowed (SSRF guard). */
export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafeUrlError';
  }
}

export function toScanFailure(err: unknown): ScanFailure {
  if (err instanceof ScanFailure) return err;
  if (err instanceof UnsafeUrlError) return new ScanFailure('invalid_url', err.message);
  const e = err as { name?: string; message?: string };
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError') {
    return new ScanFailure('timeout', 'The marketplace took too long to respond.', {
      hint: 'Try again in a moment, or upload a screenshot of the product photo instead.',
    });
  }
  return new ScanFailure('internal', 'Unexpected scanner error.');
}

export function statusForCode(code: ScanErrorCode): number {
  return STATUS[code];
}
