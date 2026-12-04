// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { BookPageRenderer } from '../src/components/BookPageRenderer';
import { type ActiveBubble, TermBubble } from '../src/components/TermBubble';
import type { Language, Sentence, Term } from '../src/types/book';
import { SAMPLE_GLOSSARY, SAMPLE_PAGE_40 } from './fixtures/sampleBook';

afterEach(() => {
  cleanup();
});

function TestReaderHarness({
  initialLang = 'de',
  translateLabels = true,
}: {
  initialLang?: Language;
  translateLabels?: boolean;
}) {
  const [lang, setLang] = React.useState<Language>(initialLang);
  const [active, setActive] = React.useState<ActiveBubble | null>(null);

  const handleSelectTerm = (
    sentence: Sentence,
    term: Term,
    anchorEl: HTMLElement,
    termKey: string
  ) => {
    const r = anchorEl.getBoundingClientRect();
    setActive({
      sentence,
      term,
      termKey,
      anchorRect: {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      },
    });
  };

  const handleSelectSentence = (
    sentence: Sentence,
    event: React.MouseEvent<HTMLElement>
  ) => {
    const r = event.currentTarget.getBoundingClientRect();
    setActive({
      sentence,
      term: null,
      termKey: null,
      anchorRect: {
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        width: r.width,
        height: r.height,
      },
    });
  };

  return React.createElement(
    'div',
    null,
    React.createElement(
      'button',
      { type: 'button', onClick: () => setLang((prev) => (prev === 'de' ? 'lt' : 'de')) },
      'ToggleLang'
    ),
    React.createElement(BookPageRenderer, {
      pageData: SAMPLE_PAGE_40,
      assetUrls: { 'img/p040_schema.png': 'blob:mock-p040' },
      pageAspect: 0.708,
      lang,
      translateLabels,
      activeSentenceId: active?.sentence.id ?? null,
      activeTermKey: active?.termKey ?? null,
      onSelectTerm: handleSelectTerm,
      onSelectSentence: handleSelectSentence,
    }),
    React.createElement(TermBubble, {
      active,
      lang,
      glossary: SAMPLE_GLOSSARY,
      onClose: () => setActive(null),
    })
  );
}

describe('BookPageRenderer & TermBubble (jsdom)', () => {
  it('rendert Inline-Styles (bold, italic, sub, sup, accent) und Listen-Marker ▎', () => {
    const { container } = render(React.createElement(TestReaderHarness, { initialLang: 'de' }));

    const pageEl = container.querySelector('article.page-frame');
    expect(pageEl?.getAttribute('lang')).toBe('de');

    expect(container.querySelector('strong')?.textContent).toBe('Sandfilter');
    expect(container.querySelector('em')?.textContent).toBe('reinigt');
    expect(container.querySelector('sub')?.textContent).toBe('max');
    expect(container.querySelector('.inline-accent')?.textContent).toBe('zuverlässig');

    const markers = [...container.querySelectorAll('.page-list-marker')].map((el) => el.textContent);
    expect(markers).toEqual(['▎', '▎']);

    // Check LT sup style on language toggle
    fireEvent.click(screen.getByText('ToggleLang'));
    expect(pageEl?.getAttribute('lang')).toBe('lt');
    expect(container.querySelector('sup')?.textContent).toBe('max');
  });

  it('öffnet Sprechblase für Fachbegriff, zeigt Glossar-Übersetzung, Hint und Ganzer Satz', () => {
    const { container } = render(React.createElement(TestReaderHarness, { initialLang: 'de' }));

    const techTerm = container.querySelector('.book-term--technical');
    expect(techTerm).not.toBeNull();
    fireEvent.click(techTerm!);

    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Sandfilter');
    expect(dialog.textContent).toContain('Smėlio filtras');
    expect(dialog.textContent).toContain('Fiktiver Glossar-Eintrag');

    const wholeSentenceBtn = screen.getByRole('button', { name: 'Ganzer Satz' });
    fireEvent.click(wholeSentenceBtn);
    expect(dialog.textContent).toContain('Smėlio filtras patikimai išvalo srautą Qmax.');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('markiert bei Klick auf normales Wort ohne Term den Satz und bietet nur "Ganzer Satz"', () => {
    const { container } = render(React.createElement(TestReaderHarness, { initialLang: 'de' }));

    const accentWord = container.querySelector('.inline-accent');
    expect(accentWord).not.toBeNull();
    fireEvent.click(accentWord!);

    const activeSentence = container.querySelector('.book-sentence--active');
    expect(activeSentence?.getAttribute('data-sentence-id')).toBe('p040-b3-s1');

    const dialog = screen.getByRole('dialog');
    expect(dialog.querySelector('.term-bubble-pair')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ganzer Satz' })).toBeDefined();
  });

  it('rendert Bild-Label-Overlays nur im LT-Modus wenn translateLabels aktiv ist', () => {
    const { container, rerender } = render(
      React.createElement(TestReaderHarness, { initialLang: 'de', translateLabels: true })
    );

    // DE mode: no overlays
    expect(container.querySelectorAll('.image-label-overlay')).toHaveLength(0);

    // Switch to LT mode: overlay appears with LT text
    fireEvent.click(screen.getByText('ToggleLang'));
    const overlays = container.querySelectorAll('.image-label-overlay');
    expect(overlays).toHaveLength(1);
    expect(overlays[0].textContent).toBe('Įtekėjimas');

    // Disable translateLabels in LT mode: overlay disappears
    rerender(
      React.createElement(TestReaderHarness, {
        key: 'disabled',
        initialLang: 'lt',
        translateLabels: false,
      })
    );
    expect(container.querySelectorAll('.image-label-overlay')).toHaveLength(0);
  });

  it('bereinigt SVG-Skripte/Event-Handler und füllt data-label sprachabhängig', () => {
    const { container } = render(React.createElement(TestReaderHarness, { initialLang: 'de' }));

    const svgBlock = container.querySelector('.page-svg-block');
    expect(svgBlock).not.toBeNull();
    expect(svgBlock?.querySelector('script')).toBeNull();
    expect(svgBlock?.querySelector('rect')?.getAttribute('onclick')).toBeNull();
    expect(svgBlock?.querySelector('[data-label="s1"]')?.textContent).toBe('Becken A');

    fireEvent.click(screen.getByText('ToggleLang'));
    expect(svgBlock?.querySelector('[data-label="s1"]')?.textContent).toBe('Baseinas A');
  });
});
