// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TopBar } from '../src/components/TopBar';
import { resetOverlayLockForTests } from '../src/features/common/useOverlayLock';
import { TocPanel } from '../src/features/toc/TocPanel';
import { NotesToolbar } from '../src/notes/NotesToolbar';
import { useNotesStore } from '../src/notes/useNotesStore';
import { useAppStore } from '../src/store/useAppStore';
import { useUiStore } from '../src/ui/uiStore';
import { SAMPLE_MANIFEST_40_42 } from './fixtures/sampleBook';

describe('Features UI (jsdom)', () => {
  beforeEach(() => {
    resetOverlayLockForTests();
    useNotesStore.getState().resetForTests();
    useUiStore.setState({
      drawingMode: false,
      overlayActive: false,
      chromeVisible: true,
      chromeLocked: false,
    });
    useAppStore.setState({
      initialized: true,
      lang: 'de',
      theme: 'white',
      layoutMode: 'single',
      translateLabels: true,
      allowTouchDrawing: false,
      bookmarks: [{ page: 41, createdAt: '2026-12-05T00:00:00.000Z' }],
      currentPage: 40,
      manifest: SAMPLE_MANIFEST_40_42,
      cryptoKey: null,
    });
  });

  afterEach(() => {
    cleanup();
    resetOverlayLockForTests();
  });

  it('NotesToolbar zeigt schwebende Werkzeuge, öffnet Mehr-Menü & Alert zum Seite-Leeren (DE/LT)', () => {
    const { rerender } = render(React.createElement(NotesToolbar));
    expect(screen.queryByRole('toolbar')).toBeNull();

    useUiStore.getState().setDrawingMode(true);
    useNotesStore.getState().addStroke(40, {
      id: 'st-1',
      tool: 'pen',
      color: '#1b1f24',
      width: 0.005,
      points: [
        [0.2, 0.2, 0.5],
        [0.4, 0.4, 0.5],
      ],
      createdAt: '2026-12-05T00:00:00.000Z',
    });

    rerender(React.createElement(NotesToolbar));
    expect(screen.getByRole('toolbar')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Stift' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Textmarker' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Radierer' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    expect(screen.getByText('Mit Finger/Maus zeichnen')).toBeDefined();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Seite leeren' }));

    expect(screen.getByRole('alertdialog')).toBeDefined();
    expect(screen.getByText('Alle Notizen auf Seite 40 löschen?')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }));
    expect(useNotesStore.getState().strokesByPage[40]).toBeUndefined();

    useAppStore.getState().setLang('lt');
    rerender(React.createElement(NotesToolbar));
    expect(screen.getByRole('button', { name: 'Rašiklis' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Žymeklis' })).toBeDefined();
  });

  it('TopBar zeigt Apple-HIG-Steuerung, Popovers (Gehe zu Seite, Darstellung, Mehr) und Markup-Aktionen', () => {
    let tocOpened = false;
    let printOpened = false;
    const { rerender } = render(
      React.createElement(TopBar, {
        onOpenToc: () => {
          tocOpened = true;
        },
        onOpenPrint: () => {
          printOpened = true;
        },
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Inhalt' }));
    expect(tocOpened).toBe(true);

    // Gehe zu Seite Popover
    fireEvent.click(screen.getByRole('button', { name: 'Gehe zu Seite' }));
    expect(useUiStore.getState().chromeLocked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Seite 42' }));
    expect(useAppStore.getState().currentPage).toBe(42);
    expect(useUiStore.getState().chromeLocked).toBe(false);

    // Darstellung (Aa) Popover: Theme & Layout
    fireEvent.click(screen.getByRole('button', { name: 'Darstellung' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sepia' }));
    expect(useAppStore.getState().theme).toBe('sepia');
    fireEvent.click(screen.getByRole('button', { name: 'Doppel' }));
    expect(useAppStore.getState().layoutMode).toBe('double');

    // Mehr-Menü -> Drucken
    fireEvent.click(screen.getByRole('button', { name: 'Mehr' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Drucken / PDF' }));
    expect(printOpened).toBe(true);

    // Zeichenmodus aktivieren -> zeigt Rückgängig, Wiederholen, Fertig
    fireEvent.click(screen.getByRole('button', { name: 'S-Pen-Notizen' }));
    expect(useUiStore.getState().drawingMode).toBe(true);
    rerender(React.createElement(TopBar, { onOpenToc: () => {} }));
    expect(screen.getByRole('button', { name: 'Rückgängig' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Wiederholen' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Zeichenmodus beenden' }));
    expect(useUiStore.getState().drawingMode).toBe(false);
  });

  it('TocPanel setzt overlayActive, zeigt Inhalt/Lesezeichen/Notizen und springt zur Seite', () => {
    useNotesStore.getState().addStroke(42, {
      id: 'st-42',
      tool: 'marker',
      color: '#ffe600',
      width: 0.032,
      points: [
        [0.1, 0.1, 0.5],
        [0.5, 0.1, 0.5],
      ],
      createdAt: '2026-12-05T00:00:00.000Z',
    });

    let closed = false;
    const { unmount } = render(
      React.createElement(TocPanel, {
        open: true,
        onClose: () => {
          closed = true;
        },
      })
    );
    expect(useUiStore.getState().overlayActive).toBe(true);

    expect(screen.getByRole('button', { name: 'Seite 40' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Seite 42' })).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: /Lesezeichen/ }));
    expect(screen.getByRole('button', { name: 'Seite 41' })).toBeDefined();

    fireEvent.click(screen.getByRole('tab', { name: /Notizen/ }));
    const notedBtn = screen.getByRole('button', { name: /Seite 42/ });
    fireEvent.click(notedBtn);

    expect(useAppStore.getState().currentPage).toBe(42);
    expect(closed).toBe(true);

    unmount();
    expect(useUiStore.getState().overlayActive).toBe(false);
  });
});
