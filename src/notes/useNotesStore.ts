import { create } from 'zustand';
import { getAllStrokes, getPageStrokes, putPageStrokes } from '../store/db';
import {
  MARKER_COLORS,
  type NotesToolMode,
  PEN_COLORS,
  PEN_WIDTHS,
  type Stroke,
} from './types';

interface PageHistory {
  past: Stroke[][];
  future: Stroke[][];
}

interface NotesState {
  strokesByPage: Record<number, Stroke[]>;
  historyByPage: Record<number, PageHistory>;
  loaded: boolean;
  tool: NotesToolMode;
  penColor: string;
  penWidth: number;
  markerColor: string;
  activePage: number | null;
  liveStroke: { page: number; stroke: Stroke } | null;
  loadAllStrokes: () => Promise<void>;
  ensurePageLoaded: (page: number) => Promise<void>;
  setTool: (tool: NotesToolMode) => void;
  setPenColor: (color: string) => void;
  setPenWidth: (width: number) => void;
  setMarkerColor: (color: string) => void;
  setActivePage: (page: number | null) => void;
  setLiveStroke: (live: { page: number; stroke: Stroke } | null) => void;
  addStroke: (page: number, stroke: Stroke) => void;
  eraseStrokes: (page: number, strokeIds: string[]) => void;
  eraseStrokesLive: (page: number, strokeIds: string[]) => void;
  commitEraseSession: (page: number, snapshotBefore: Stroke[]) => void;
  undo: (page: number) => void;
  redo: (page: number) => void;
  clearPage: (page: number) => void;
  flushPendingSaves: () => Promise<void>;
  resetForTests: () => void;
}

const MAX_HISTORY = 50;
const SAVE_DEBOUNCE_MS = 500;
const pendingTimers = new Map<number, ReturnType<typeof setTimeout>>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function pushPast(
  historyByPage: Record<number, PageHistory>,
  page: number,
  snapshot: Stroke[]
): Record<number, PageHistory> {
  const prev = historyByPage[page] ?? { past: [], future: [] };
  const past = [...prev.past, snapshot].slice(-MAX_HISTORY);
  return {
    ...historyByPage,
    [page]: { past, future: [] },
  };
}

function persistPageNow(page: number, strokes: Stroke[]): Promise<void> {
  if (!hasIndexedDb()) return Promise.resolve();
  return putPageStrokes(page, strokes).catch(() => {
    // Persistence error is non-fatal in UI
  });
}

function schedulePageSave(page: number, getStrokes: () => Stroke[]): void {
  const existing = pendingTimers.get(page);
  if (existing !== undefined) {
    clearTimeout(existing);
  }
  const timer = setTimeout(() => {
    pendingTimers.delete(page);
    void persistPageNow(page, getStrokes());
  }, SAVE_DEBOUNCE_MS);
  pendingTimers.set(page, timer);
}

export const useNotesStore = create<NotesState>((set, get) => ({
  strokesByPage: {},
  historyByPage: {},
  loaded: false,
  tool: 'pen',
  penColor: PEN_COLORS[0].hex,
  penWidth: PEN_WIDTHS[1].width,
  markerColor: MARKER_COLORS[0].hex,
  activePage: null,
  liveStroke: null,

  loadAllStrokes: async () => {
    if (!hasIndexedDb()) {
      set({ loaded: true });
      return;
    }
    const all = await getAllStrokes();
    set({ strokesByPage: all, historyByPage: {}, loaded: true });
  },

  ensurePageLoaded: async (page) => {
    const state = get();
    if (state.loaded || state.strokesByPage[page] !== undefined || !hasIndexedDb()) {
      return;
    }
    const strokes = await getPageStrokes(page);
    set((s) => {
      if (s.strokesByPage[page] !== undefined) return s;
      return {
        strokesByPage: {
          ...s.strokesByPage,
          ...(strokes.length > 0 ? { [page]: strokes } : {}),
        },
      };
    });
  },

  setTool: (tool) => set({ tool }),
  setPenColor: (penColor) => set({ penColor }),
  setPenWidth: (penWidth) => set({ penWidth }),
  setMarkerColor: (markerColor) => set({ markerColor }),
  setActivePage: (activePage) => set({ activePage }),
  setLiveStroke: (liveStroke) => set({ liveStroke }),

  addStroke: (page, stroke) => {
    set((s) => {
      const prev = s.strokesByPage[page] ?? [];
      const next = [...prev, stroke];
      return {
        strokesByPage: { ...s.strokesByPage, [page]: next },
        historyByPage: pushPast(s.historyByPage, page, prev),
        activePage: page,
        liveStroke: null,
      };
    });
    schedulePageSave(page, () => get().strokesByPage[page] ?? []);
  },

  eraseStrokes: (page, strokeIds) => {
    if (strokeIds.length === 0) return;
    const idSet = new Set(strokeIds);
    let changed = false;
    set((s) => {
      const prev = s.strokesByPage[page] ?? [];
      const next = prev.filter((item) => !idSet.has(item.id));
      if (next.length === prev.length) return s;
      changed = true;
      const nextMap = { ...s.strokesByPage };
      if (next.length === 0) {
        delete nextMap[page];
      } else {
        nextMap[page] = next;
      }
      return {
        strokesByPage: nextMap,
        historyByPage: pushPast(s.historyByPage, page, prev),
        activePage: page,
      };
    });
    if (changed) {
      schedulePageSave(page, () => get().strokesByPage[page] ?? []);
    }
  },

  eraseStrokesLive: (page, strokeIds) => {
    if (strokeIds.length === 0) return;
    const idSet = new Set(strokeIds);
    set((s) => {
      const prev = s.strokesByPage[page] ?? [];
      const next = prev.filter((item) => !idSet.has(item.id));
      if (next.length === prev.length) return s;
      const nextMap = { ...s.strokesByPage };
      if (next.length === 0) {
        delete nextMap[page];
      } else {
        nextMap[page] = next;
      }
      return {
        strokesByPage: nextMap,
        activePage: page,
      };
    });
  },

  commitEraseSession: (page, snapshotBefore) => {
    const current = get().strokesByPage[page] ?? [];
    if (current.length === snapshotBefore.length) return;
    set((s) => ({
      historyByPage: pushPast(s.historyByPage, page, snapshotBefore),
      activePage: page,
    }));
    schedulePageSave(page, () => get().strokesByPage[page] ?? []);
  },

  undo: (page) => {
    let changed = false;
    set((s) => {
      const hist = s.historyByPage[page];
      if (!hist || hist.past.length === 0) return s;
      changed = true;
      const previous = hist.past[hist.past.length - 1];
      const current = s.strokesByPage[page] ?? [];
      const nextMap = { ...s.strokesByPage };
      if (previous.length === 0) {
        delete nextMap[page];
      } else {
        nextMap[page] = previous;
      }
      return {
        strokesByPage: nextMap,
        historyByPage: {
          ...s.historyByPage,
          [page]: {
            past: hist.past.slice(0, -1),
            future: [...hist.future, current],
          },
        },
        activePage: page,
      };
    });
    if (changed) {
      schedulePageSave(page, () => get().strokesByPage[page] ?? []);
    }
  },

  redo: (page) => {
    let changed = false;
    set((s) => {
      const hist = s.historyByPage[page];
      if (!hist || hist.future.length === 0) return s;
      changed = true;
      const restored = hist.future[hist.future.length - 1];
      const current = s.strokesByPage[page] ?? [];
      const nextMap = { ...s.strokesByPage };
      if (restored.length === 0) {
        delete nextMap[page];
      } else {
        nextMap[page] = restored;
      }
      return {
        strokesByPage: nextMap,
        historyByPage: {
          ...s.historyByPage,
          [page]: {
            past: [...hist.past, current].slice(-MAX_HISTORY),
            future: hist.future.slice(0, -1),
          },
        },
        activePage: page,
      };
    });
    if (changed) {
      schedulePageSave(page, () => get().strokesByPage[page] ?? []);
    }
  },

  clearPage: (page) => {
    let changed = false;
    set((s) => {
      const prev = s.strokesByPage[page] ?? [];
      if (prev.length === 0) return s;
      changed = true;
      const nextMap = { ...s.strokesByPage };
      delete nextMap[page];
      return {
        strokesByPage: nextMap,
        historyByPage: pushPast(s.historyByPage, page, prev),
        activePage: page,
      };
    });
    if (changed) {
      schedulePageSave(page, () => get().strokesByPage[page] ?? []);
    }
  },

  flushPendingSaves: async () => {
    const entries = [...pendingTimers.entries()];
    pendingTimers.clear();
    const promises: Promise<void>[] = [];
    for (const [page, timer] of entries) {
      clearTimeout(timer);
      const strokes = get().strokesByPage[page] ?? [];
      promises.push(persistPageNow(page, strokes));
    }
    await Promise.all(promises);
  },

  resetForTests: () => {
    for (const timer of pendingTimers.values()) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
    set({
      strokesByPage: {},
      historyByPage: {},
      loaded: false,
      tool: 'pen',
      penColor: PEN_COLORS[0].hex,
      penWidth: PEN_WIDTHS[1].width,
      markerColor: MARKER_COLORS[0].hex,
      activePage: null,
      liveStroke: null,
    });
  },
}));

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('pagehide', () => {
    void useNotesStore.getState().flushPendingSaves();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      void useNotesStore.getState().flushPendingSaves();
    }
  });
}
