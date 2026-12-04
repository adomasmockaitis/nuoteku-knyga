import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { UI_STRINGS } from '../i18n';
import type { GlossaryMap, Language, Sentence, Term } from '../types/book';
import { resolveTermTranslation } from '../utils/textSegments';

export interface AnchorRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ActiveBubble {
  sentence: Sentence;
  term: Term | null;
  termKey: string | null;
  anchorRect: AnchorRect;
}

export interface TermBubbleProps {
  active: ActiveBubble | null;
  lang: Language;
  glossary: GlossaryMap | null;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function TermBubble({
  active,
  lang,
  glossary,
  onClose,
  onMouseEnter,
  onMouseLeave,
}: TermBubbleProps) {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const [showSentence, setShowSentence] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 8, top: 8 });

  useEffect(() => {
    setShowSentence(false);
  }, [active?.sentence.id, active?.termKey]);

  useEffect(() => {
    if (!active) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (bubbleRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('.book-term')) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, onClose]);

  useLayoutEffect(() => {
    const el = bubbleRef.current;
    if (!active || !el) return;

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const rect = el.getBoundingClientRect();
    const width = rect.width || 260;
    const height = rect.height || 100;
    const margin = 8;
    const gap = 8;

    const anchorCenterX = active.anchorRect.left + active.anchorRect.width / 2;
    let left = anchorCenterX - width / 2;
    left = Math.max(margin, Math.min(vw - width - margin, left));

    let top = active.anchorRect.top - height - gap;
    if (top < margin) {
      top = active.anchorRect.bottom + gap;
    }
    top = Math.max(margin, Math.min(vh - height - margin, top));

    setPos({ left, top });
  }, [active, showSentence]);

  if (!active) return null;

  const t = UI_STRINGS[lang];
  const otherLang: Language = lang === 'de' ? 'lt' : 'de';
  const resolved = active.term
    ? resolveTermTranslation(active.term, active.sentence, lang, glossary)
    : null;

  return (
    <div
      ref={bubbleRef}
      className="term-bubble"
      role="dialog"
      aria-label={resolved ? resolved.sourceText : t.wholeSentence}
      style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {resolved && (
        <div className="term-bubble-head">
          <div className="term-bubble-pair">
            <span className="term-bubble-source">{resolved.sourceText}</span>
            <span className="term-bubble-arrow" aria-hidden="true">
              →
            </span>
            <span className="term-bubble-target">{resolved.translation}</span>
          </div>
          {resolved.hint && <p className="term-bubble-hint">{resolved.hint}</p>}
        </div>
      )}

      <div className="term-bubble-actions">
        <button
          type="button"
          className="term-bubble-btn"
          aria-expanded={showSentence}
          onClick={() => setShowSentence((prev) => !prev)}
        >
          {showSentence ? t.hideSentence : t.wholeSentence}
        </button>
      </div>

      {showSentence && (
        <p className="term-bubble-sentence" lang={otherLang}>
          {active.sentence[otherLang]}
        </p>
      )}
    </div>
  );
}
