import { useMemo } from 'react';
import { DEFAULT_PAGE_ASPECT, SVG_VIEWBOX_WIDTH, strokeToSvgPath } from './strokeMath';
import type { Stroke, StrokeTool } from './types';

export interface NotesSvgProps {
  strokes: Stroke[];
  kind: StrokeTool;
  pageAspect: number;
  className?: string;
}

export function NotesSvg({ strokes, kind, pageAspect, className }: NotesSvgProps) {
  const aspect = pageAspect > 0 ? pageAspect : DEFAULT_PAGE_ASPECT;
  const viewBoxHeight = SVG_VIEWBOX_WIDTH / aspect;

  const paths = useMemo(() => {
    return strokes
      .filter((s) => s.tool === kind)
      .map((stroke) => ({
        id: stroke.id,
        color: stroke.color,
        d: strokeToSvgPath(stroke, aspect),
      }))
      .filter((item) => item.d.length > 0);
  }, [strokes, kind, aspect]);

  const opacity = kind === 'marker' ? 0.42 : 1;

  return (
    <svg
      className={className ? `notes-svg ${className}` : 'notes-svg'}
      viewBox={`0 0 ${SVG_VIEWBOX_WIDTH} ${viewBoxHeight}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {paths.map((item) => (
        <path key={item.id} d={item.d} fill={item.color} fillOpacity={opacity} />
      ))}
    </svg>
  );
}
