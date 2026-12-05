/**
 * Gemeinsame Schnittstelle zwischen Leser (Blättern/Zoom/Lupe) und Werkzeugen (Notizen, Druck …).
 * Beide Seiten dürfen diese Datei LESEN; Änderungen nur nach Absprache (Hauptsitzung).
 *
 * - drawingMode: true = S-Pen-Zeichenmodus aktiv. Der Leser schaltet dann Wischen, Tippen-zum-Blättern,
 *   Pinch-Zoom-Gesten mit dem Stift und die Umblätter-Animation ab. Finger-Pinch zum Zoomen bleibt erlaubt.
 * - pageOverlay: Render-Funktion, die der Leser in JEDER angezeigten Buchseite als oberste Ebene einsetzt
 *   (absolut, inset 0, gleiche Größe wie die Seite, liegt über Text und Bildern). Die Notiz-Ebene registriert
 *   sich hier. Der Leser setzt zusätzlich eine Ebene UNTER den Text: pageUnderlay (für Textmarker).
 * - overlayActive: true, solange ein Modal/Panel offen ist → Leser ignoriert Tastatur/Wischen.
 */
import type { ReactNode } from 'react';
import { create } from 'zustand';

export type PageLayerRenderer = (page: number) => ReactNode;

interface UiState {
  drawingMode: boolean;
  setDrawingMode: (on: boolean) => void;
  pageOverlay: PageLayerRenderer | null;
  pageUnderlay: PageLayerRenderer | null;
  setPageLayers: (layers: { overlay?: PageLayerRenderer | null; underlay?: PageLayerRenderer | null }) => void;
  overlayActive: boolean;
  setOverlayActive: (on: boolean) => void;
  chromeVisible: boolean;
  setChromeVisible: (visible: boolean) => void;
  toggleChromeVisible: () => void;
  chromeLocked: boolean;
  setChromeLocked: (locked: boolean) => void;
  lastInteractionAt: number;
  bumpChromeActivity: () => void;
}

export const useUiStore = create<UiState>((set) => ({
  drawingMode: false,
  setDrawingMode: (on) =>
    set((s) => ({
      drawingMode: on,
      chromeVisible: on ? true : s.chromeVisible,
      lastInteractionAt: Date.now(),
    })),
  pageOverlay: null,
  pageUnderlay: null,
  setPageLayers: ({ overlay, underlay }) =>
    set((s) => ({
      pageOverlay: overlay === undefined ? s.pageOverlay : overlay,
      pageUnderlay: underlay === undefined ? s.pageUnderlay : underlay,
    })),
  overlayActive: false,
  setOverlayActive: (on) => set({ overlayActive: on }),
  chromeVisible: true,
  setChromeVisible: (visible) =>
    set((s) => ({
      chromeVisible: visible,
      lastInteractionAt: visible ? Date.now() : s.lastInteractionAt,
    })),
  toggleChromeVisible: () =>
    set((s) => {
      const next = !s.chromeVisible;
      return {
        chromeVisible: next,
        lastInteractionAt: next ? Date.now() : s.lastInteractionAt,
      };
    }),
  chromeLocked: false,
  setChromeLocked: (locked) =>
    set((s) => ({
      chromeLocked: locked,
      lastInteractionAt: locked ? s.lastInteractionAt : Date.now(),
    })),
  lastInteractionAt: Date.now(),
  bumpChromeActivity: () => set({ lastInteractionAt: Date.now() }),
}));
