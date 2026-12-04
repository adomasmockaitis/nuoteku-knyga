import { type CSSProperties, useEffect, useState } from 'react';
import { loadAssetUrl, loadPage } from '../crypto/loader';
import { UI_STRINGS } from '../i18n';
import { useAppStore } from '../store/useAppStore';
import type { BookPage, PageBlock, ShapeBlock, TextBlock } from '../types/book';

interface PageViewProps {
  pageNumber: number;
}

const COLOR_VAR: Record<string, string> = {
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  accent2: 'var(--accent2)',
  muted: 'var(--muted)',
  onAccent: 'var(--on-accent)',
  none: 'transparent',
  accentLight: 'var(--accent-light)',
  accent2Light: 'var(--accent2-light)',
  grey: 'var(--grey-fill)',
};

function bboxStyle(block: PageBlock): CSSProperties {
  return {
    left: `${block.bbox.x * 100}%`,
    top: `${block.bbox.y * 100}%`,
    width: `${block.bbox.w * 100}%`,
    height: `${block.bbox.h * 100}%`,
  };
}

function renderShape(block: ShapeBlock) {
  const style: CSSProperties = {
    ...bboxStyle(block),
    backgroundColor: block.fill ? COLOR_VAR[block.fill] : 'transparent',
    border:
      block.stroke && block.stroke !== 'none'
        ? `${block.strokeWidth ?? 0.3}cqw solid ${COLOR_VAR[block.stroke]}`
        : undefined,
    borderRadius: block.shape === 'roundedRect' ? '1.2cqw' : undefined,
  };
  return <div key={block.id} className="page-block" style={style} aria-hidden="true" />;
}

function renderText(block: TextBlock, lang: 'de' | 'lt') {
  const defaultFontCqw = block.role === 'chapterTitle' ? 4.4 : block.role === 'heading' ? 3.2 : 2.3;
  const style: CSSProperties = {
    ...bboxStyle(block),
    fontSize: `${block.fontSize ?? defaultFontCqw}cqw`,
    fontWeight: block.fontWeight ?? (block.role === 'chapterTitle' ? 700 : 400),
    textAlign: block.align ?? 'left',
    color: block.color ? COLOR_VAR[block.color] : 'var(--ink)',
    backgroundColor: block.fill && block.fill !== 'none' ? COLOR_VAR[block.fill] : undefined,
    columnCount: block.columns && block.columns > 1 ? block.columns : undefined,
    columnGap: block.columns && block.columns > 1 ? '3cqw' : undefined,
  };

  return (
    <div key={block.id} className="page-block page-text-block" style={style}>
      {block.paragraphs.map((para, pIdx) => (
        <p
          key={`${block.id}-p-${pIdx}`}
          style={para.indent ? { textIndent: `${para.indent * 2}cqw` } : undefined}
        >
          {para.sentences.map((sentence) => sentence[lang]).join(' ')}
        </p>
      ))}
    </div>
  );
}

export function PageView({ pageNumber }: PageViewProps) {
  const cryptoKey = useAppStore((s) => s.cryptoKey);
  const manifest = useAppStore((s) => s.manifest);
  const lang = useAppStore((s) => s.lang);

  const [pageData, setPageData] = useState<BookPage | null>(null);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const t = UI_STRINGS[lang];

  useEffect(() => {
    if (!cryptoKey || !manifest) return;
    let cancelled = false;
    const createdUrls: string[] = [];

    setPageData(null);
    setAssetUrls({});
    setError(null);

    (async () => {
      try {
        const page = await loadPage(manifest, pageNumber, cryptoKey);
        if (cancelled) return;

        const urls: Record<string, string> = {};
        for (const block of page.blocks) {
          if (block.type === 'image') {
            const url = await loadAssetUrl(manifest, block.asset, cryptoKey);
            createdUrls.push(url);
            if (cancelled) {
              for (const u of createdUrls) URL.revokeObjectURL(u);
              return;
            }
            urls[block.asset] = url;
          }
        }

        setAssetUrls(urls);
        setPageData(page);
      } catch {
        if (!cancelled) {
          setError(t.pageLoadError);
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, [cryptoKey, manifest, pageNumber, t.pageLoadError]);

  if (!manifest) return null;

  if (error) {
    return (
      <main className="reader-stage">
        <div className="error-box" role="alert">
          {error}
        </div>
      </main>
    );
  }

  if (!pageData) {
    return (
      <main className="reader-stage">
        <div className="reader-status">{t.loadingPage}</div>
      </main>
    );
  }

  const aspect = manifest.pageAspect || 0.708;

  return (
    <main className="reader-stage">
      <article
        className="page-frame"
        style={{ '--page-aspect': String(aspect) } as CSSProperties}
        aria-label={pageData.chapter?.[lang] ?? `${t.pageLabel} ${pageData.page}`}
      >
        {pageData.blocks.map((block) => {
          if (block.type === 'shape') {
            return renderShape(block);
          }
          if (block.type === 'text') {
            return renderText(block, lang);
          }
          if (block.type === 'image') {
            const src = assetUrls[block.asset];
            if (!src) return null;
            return (
              <div
                key={block.id}
                className="page-block page-image-block"
                data-dark-mode={block.darkMode ?? 'keep'}
                style={bboxStyle(block)}
              >
                <img src={src} alt={block.alt?.[lang] ?? ''} />
              </div>
            );
          }
          return null;
        })}
      </article>
    </main>
  );
}
