import { create } from 'zustand';
import type { CaseSpec, Marketplace, PhoneModelId, ScanError, ScanStage } from '../shared/types';
import type { ViewPreset } from '../three/PhoneViewer';
import { PHONES, PHONE_ORDER } from '../data/phones';
import { listDemoCases, scanImage, scanUrl, type ScanResult } from '../api/client';
import { MOCK_DEMO_CASES } from './mockCases';

export type ScanStatus = 'idle' | 'scanning' | 'done' | 'error';
export type Theme = 'light' | 'dark';
export type MobileTab = 'phone' | 'case';
/** intro = hero landing; studio = expanded try-on stage. */
export type Mode = 'intro' | 'studio';

export interface ScanLogLine {
  id: number;
  stage: ScanStage | 'info';
  message: string;
}

export interface HistoryEntry {
  id: string;
  /** Present for URL scans. */
  url?: string;
  /** Present for demo cases. */
  demoId?: string;
  title: string;
  marketplace: Marketplace;
  thumb?: string;
  swatch?: string;
  phoneId: PhoneModelId;
  at: number;
}

export interface ScanState {
  status: ScanStatus;
  stage: ScanStage | null;
  log: ScanLogLine[];
  error: ScanError | null;
  /** What started the current/last scan. */
  kind: 'url' | 'upload' | 'demo' | null;
  /** URL being scanned (url scans only). */
  input: string | null;
}

export interface StudioState {
  phoneId: PhoneModelId;
  colorId: string;

  caseSpec: CaseSpec | null;
  /** Source URL of the fitted case (for share links); null for uploads. */
  caseUrl: string | null;
  /** Demo case id if the fitted case is a demo. */
  caseDemoId: string | null;
  /** Local object URL of the uploaded photo (thumbnail fallback). */
  uploadPreview: string | null;
  showCase: boolean;

  view: ViewPreset;
  viewNonce: number;
  autoRotate: boolean;
  explode: number;
  fold: number;
  screenOn: boolean;
  background: 'light' | 'dark';
  captureNonce: number;

  theme: Theme;
  mode: Mode;
  mobileTab: MobileTab;
  hasInteracted: boolean;
  shortcutsOpen: boolean;

  scan: ScanState;
  demoCases: CaseSpec[];
  demoStatus: 'idle' | 'loading' | 'ready' | 'mock';
  history: HistoryEntry[];

  setPhone: (id: PhoneModelId) => void;
  setColor: (id: string) => void;
  setShowCase: (v: boolean) => void;
  toggleCase: () => void;
  setView: (v: ViewPreset) => void;
  setAutoRotate: (v: boolean) => void;
  setExplode: (v: number) => void;
  setFold: (v: number) => void;
  setScreenOn: (v: boolean) => void;
  setBackground: (v: 'light' | 'dark') => void;
  requestCapture: () => void;
  setTheme: (t: Theme) => void;
  toggleTheme: () => void;
  setMobileTab: (t: MobileTab) => void;
  setMode: (m: Mode) => void;
  markInteracted: () => void;
  setShortcutsOpen: (v: boolean) => void;

  scanFromUrl: (url: string) => Promise<void>;
  scanFromFile: (file: File, title?: string) => Promise<void>;
  cancelScan: () => void;
  applyDemo: (spec: CaseSpec) => void;
  clearCase: () => void;
  dismissScan: () => void;
  loadDemoCases: () => Promise<CaseSpec[]>;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const HISTORY_KEY = 'caseview:history';
const THEME_KEY = 'caseview:theme';
const MAX_HISTORY = 8;

export const isPhoneId = (v: unknown): v is PhoneModelId =>
  typeof v === 'string' && (PHONE_ORDER as string[]).includes(v);

export const validColor = (phoneId: PhoneModelId, colorId: string | null | undefined): string => {
  const colors = PHONES[phoneId].colors;
  return colors.some((c) => c.id === colorId) ? (colorId as string) : colors[0].id;
};

function readHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((e) => e && typeof e.title === 'string').slice(0, MAX_HISTORY) : [];
  } catch {
    return [];
  }
}

function writeHistory(h: HistoryEntry[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  } catch {
    /* storage full / disabled */
  }
}

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) return 'dark';
  return 'light';
}

let logSeq = 0;
const line = (stage: ScanLogLine['stage'], message: string): ScanLogLine => ({ id: ++logSeq, stage, message });

let controller: AbortController | null = null;

const IDLE_SCAN: ScanState = { status: 'idle', stage: null, log: [], error: null, kind: null, input: null };

function unavailableError(err: unknown): ScanError {
  console.warn('[CaseView] scan request failed:', err);
  return {
    error: 'The scanning service is not reachable right now.',
    code: 'internal',
    hint: 'Try again in a moment, or upload a product photo of the case instead.',
  };
}

function thumbOf(spec: CaseSpec): string | undefined {
  const u = spec.source.imageUrls?.[0];
  // Avoid persisting huge data URLs in localStorage.
  return u && !u.startsWith('data:') ? u : undefined;
}

const initialThemeValue = initialTheme();

// ---------------------------------------------------------------------------
// store
// ---------------------------------------------------------------------------

export const useStudio = create<StudioState>()((set, get) => {
  const pushHistory = (entry: Omit<HistoryEntry, 'id' | 'at'>) => {
    const key = entry.url ?? `demo:${entry.demoId}`;
    const next: HistoryEntry[] = [
      { ...entry, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now() },
      ...get().history.filter((h) => (h.url ?? `demo:${h.demoId}`) !== key),
    ].slice(0, MAX_HISTORY);
    writeHistory(next);
    set({ history: next });
  };

  const onStage = (stage: ScanStage, message: string) => {
    const s = get().scan;
    if (s.status !== 'scanning') return;
    set({ scan: { ...s, stage, log: message ? [...s.log, line(stage, message)] : s.log } });
  };

  const finish = (result: ScanResult, kind: 'url' | 'upload', url: string | null, myCtrl: AbortController) => {
    if (controller !== myCtrl) return; // superseded
    controller = null;
    const s = get().scan;
    if (result.ok) {
      const spec = result.spec;
      const seen = new Set(s.log.map((l) => l.message));
      const extra = (spec.notes ?? []).filter((n) => !seen.has(n)).map((n) => line('info', n));
      set({
        caseSpec: spec,
        caseUrl: kind === 'url' ? url : null,
        caseDemoId: null,
        showCase: true,
        explode: 0,
        scan: { ...s, status: 'done', stage: 'done', log: [...s.log, ...extra], error: null },
      });
      if (kind === 'url' && url) {
        pushHistory({
          url,
          title: spec.source.title || url,
          marketplace: spec.source.marketplace,
          thumb: thumbOf(spec),
          swatch: spec.palette?.[0] ?? spec.material.baseColor,
          phoneId: get().phoneId,
        });
      }
    } else {
      set({ scan: { ...s, status: 'error', error: result.error } });
    }
  };

  const fail = (err: unknown, myCtrl: AbortController) => {
    if (controller !== myCtrl) return;
    controller = null;
    if (myCtrl.signal.aborted) return;
    const s = get().scan;
    set({ scan: { ...s, status: 'error', error: unavailableError(err) } });
  };

  return {
    phoneId: 'iphone-18-pro',
    colorId: PHONES['iphone-18-pro'].colors[0].id,
    caseSpec: null,
    caseUrl: null,
    caseDemoId: null,
    uploadPreview: null,
    showCase: true,
    view: 'three-quarter',
    viewNonce: 0,
    autoRotate: false,
    explode: 0,
    fold: 0,
    screenOn: true,
    background: initialThemeValue,
    captureNonce: 0,
    theme: initialThemeValue,
    mode: 'intro',
    mobileTab: 'phone',
    hasInteracted: false,
    shortcutsOpen: false,
    scan: IDLE_SCAN,
    demoCases: [],
    demoStatus: 'idle',
    history: readHistory(),

    setPhone: (id) =>
      set((st) => ({
        phoneId: id,
        colorId: validColor(id, st.colorId),
        fold: id === 'iphone-duo' ? st.fold : 0,
      })),
    setColor: (id) => set((st) => ({ colorId: validColor(st.phoneId, id) })),
    setShowCase: (v) => set({ showCase: v }),
    toggleCase: () => set((st) => ({ showCase: !st.showCase })),
    setView: (v) => set((st) => ({ view: v, viewNonce: st.viewNonce + 1, autoRotate: false })),
    setAutoRotate: (v) => set({ autoRotate: v }),
    setExplode: (v) => set({ explode: Math.max(0, Math.min(1, v)) }),
    setFold: (v) => set({ fold: Math.max(0, Math.min(1, v)) }),
    setScreenOn: (v) => set({ screenOn: v }),
    setBackground: (v) => set({ background: v }),
    requestCapture: () => set((st) => ({ captureNonce: st.captureNonce + 1 })),
    setTheme: (t) => {
      try {
        localStorage.setItem(THEME_KEY, t);
      } catch {
        /* ignore */
      }
      set({ theme: t, background: t });
    },
    toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
    setMobileTab: (t) => set({ mobileTab: t }),
    setMode: (m) => set({ mode: m }),
    markInteracted: () => {
      if (!get().hasInteracted) set({ hasInteracted: true });
    },
    setShortcutsOpen: (v) => set({ shortcutsOpen: v }),

    scanFromUrl: async (rawUrl) => {
      const url = rawUrl.trim();
      if (!url) return;
      controller?.abort();
      const myCtrl = new AbortController();
      controller = myCtrl;
      set({
        mode: 'studio',
        mobileTab: 'case',
        scan: { status: 'scanning', stage: 'resolving', log: [line('resolving', 'Reading link…')], error: null, kind: 'url', input: url },
      });
      try {
        const result = await scanUrl(url, { preferredModel: get().phoneId, onStage, signal: myCtrl.signal });
        finish(result, 'url', url, myCtrl);
      } catch (err) {
        fail(err, myCtrl);
      }
    },

    scanFromFile: async (file, title) => {
      controller?.abort();
      const myCtrl = new AbortController();
      controller = myCtrl;
      const prev = get().uploadPreview;
      if (prev) URL.revokeObjectURL(prev);
      set({
        mode: 'studio',
        mobileTab: 'case',
        uploadPreview: URL.createObjectURL(file),
        scan: {
          status: 'scanning',
          stage: 'analyzing',
          log: [line('info', `Uploaded ${file.name || 'photo'} (${Math.max(1, Math.round(file.size / 1024))} KB)`)],
          error: null,
          kind: 'upload',
          input: null,
        },
      });
      try {
        const result = await scanImage(file, { preferredModel: get().phoneId, onStage, signal: myCtrl.signal, title });
        finish(result, 'upload', null, myCtrl);
      } catch (err) {
        fail(err, myCtrl);
      }
    },

    cancelScan: () => {
      controller?.abort();
      controller = null;
      set({ scan: IDLE_SCAN });
    },

    applyDemo: (spec) => {
      controller?.abort();
      controller = null;
      set({
        caseSpec: spec,
        caseUrl: null,
        caseDemoId: spec.id,
        showCase: true,
        explode: 0,
        mode: 'studio',
        mobileTab: 'case',
        scan: { status: 'done', stage: 'done', log: (spec.notes ?? []).map((n) => line('info', n)), error: null, kind: 'demo', input: null },
      });
      pushHistory({
        demoId: spec.id,
        title: spec.source.title,
        marketplace: spec.source.marketplace,
        thumb: thumbOf(spec),
        swatch: spec.palette?.[0] ?? spec.material.baseColor,
        phoneId: get().phoneId,
      });
    },

    clearCase: () => {
      controller?.abort();
      controller = null;
      set({ caseSpec: null, caseUrl: null, caseDemoId: null, explode: 0, scan: IDLE_SCAN });
    },

    dismissScan: () => set({ scan: IDLE_SCAN }),

    loadDemoCases: async () => {
      const st = get();
      if (st.demoStatus === 'ready' || st.demoStatus === 'mock') return st.demoCases;
      set({ demoStatus: 'loading' });
      let cases: CaseSpec[] = [];
      try {
        cases = await listDemoCases();
      } catch {
        cases = [];
      }
      if (cases.length) {
        set({ demoCases: cases, demoStatus: 'ready' });
        return cases;
      }
      // TEMPORARY: local mock while the API's demo cases are pending.
      set({ demoCases: MOCK_DEMO_CASES, demoStatus: 'mock' });
      return MOCK_DEMO_CASES;
    },

    removeHistory: (id) => {
      const next = get().history.filter((h) => h.id !== id);
      writeHistory(next);
      set({ history: next });
    },
    clearHistory: () => {
      writeHistory([]);
      set({ history: [] });
    },
  };
});
