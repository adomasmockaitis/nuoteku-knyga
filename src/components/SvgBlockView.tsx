import { type CSSProperties, useMemo } from 'react';
import type { Language, SvgBlock } from '../types/book';
import { sanitizeAndLocalizeSvg } from '../utils/sanitizeSvg';

export interface SvgBlockViewProps {
  block: SvgBlock;
  lang: Language;
  translateLabels: boolean;
}

export function SvgBlockView({ block, lang, translateLabels }: SvgBlockViewProps) {
  const sanitizedSvg = useMemo(
    () => sanitizeAndLocalizeSvg(block.svg, block.labels, lang, translateLabels),
    [block.svg, block.labels, lang, translateLabels]
  );

  if (!sanitizedSvg) return null;

  const style: CSSProperties = {
    left: `${block.bbox.x * 100}%`,
    top: `${block.bbox.y * 100}%`,
    width: `${block.bbox.w * 100}%`,
    height: `${block.bbox.h * 100}%`,
  };

  return (
    <div
      className="page-block page-svg-block"
      data-block-id={block.id}
      style={style}
      dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
    />
  );
}
