export type Language = 'de' | 'lt';
export type Theme = 'white' | 'sepia' | 'dark';
export type LayoutMode = 'auto' | 'single' | 'double';

export interface Bilingual {
  de: string;
  lt: string;
}

export interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Span = [number, number];

export interface Term {
  de: Span;
  lt: Span;
  glossaryId?: string;
  deGloss?: string;
  ltGloss?: string;
  hint?: Bilingual;
  technical?: boolean;
}

export interface Sentence {
  id: string;
  de: string;
  lt: string;
  terms?: Term[];
  continuesFrom?: string;
  continuesOn?: string;
}

export interface Paragraph {
  indent?: number;
  sentences: Sentence[];
}

export interface InlineStyle {
  lang: Language;
  sentenceId?: string;
  span: Span;
  style: 'bold' | 'italic' | 'underline' | 'sup' | 'sub' | 'accent';
}

export type TextRole =
  | 'chapterTitle'
  | 'heading'
  | 'subheading'
  | 'body'
  | 'caption'
  | 'infobox'
  | 'list'
  | 'footnote'
  | 'pageNumber'
  | 'runningHead'
  | 'source';

export interface TextBlock {
  id: string;
  type: 'text';
  role: TextRole;
  bbox: BBox;
  columns?: number;
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSize?: number;
  fontWeight?: 400 | 500 | 600 | 700;
  color?: 'ink' | 'accent' | 'accent2' | 'muted' | 'onAccent';
  fill?: 'none' | 'accentLight' | 'accent2Light' | 'grey';
  minFontScale?: number;
  listStyle?: 'bullet' | 'dash' | 'number' | 'bar' | 'none';
  lineHeight?: number;
  letterSpacing?: number;
  paragraphs: Paragraph[];
  styles?: InlineStyle[];
}

export interface DrawingLabel {
  id: string;
  bbox: BBox;
  de: string;
  lt: string;
  fontSize?: number;
  align?: 'left' | 'center' | 'right';
  rotate?: number;
  glossaryId?: string;
}

export interface ImageBlock {
  id: string;
  type: 'image';
  kind: 'photo' | 'drawing';
  bbox: BBox;
  asset: string;
  crop?: BBox;
  rotation?: number;
  darkMode?: 'invert' | 'keep' | 'plate';
  alt?: Bilingual;
  labels?: DrawingLabel[];
}

export interface SvgBlock {
  id: string;
  type: 'svg';
  bbox: BBox;
  svg: string;
  labels?: DrawingLabel[];
}

export interface ShapeBlock {
  id: string;
  type: 'shape';
  shape: 'rect' | 'line' | 'roundedRect';
  bbox: BBox;
  fill?: 'accent' | 'accent2' | 'accentLight' | 'accent2Light' | 'grey' | 'none';
  stroke?: 'accent' | 'accent2' | 'ink' | 'muted' | 'none';
  strokeWidth?: number;
}

export type PageBlock = TextBlock | ImageBlock | SvgBlock | ShapeBlock;

export interface BookPage {
  schemaVersion: 1;
  page: number;
  printedNumber?: string | null;
  side?: 'left' | 'right';
  chapter?: Bilingual;
  background?: 'paper' | 'tinted' | 'image';
  blocks: PageBlock[];
  meta?: {
    sourcePhoto?: string;
    extractedBy?: string;
    extractedAt?: string;
    confidence?: number;
    reviewed?: boolean;
    notes?: string;
  };
}

export interface GlossaryEntry {
  de: string;
  lt: string;
  hint?: Bilingual | string;
  note?: string;
  domain?: string;
  confidence?: number;
}

export type GlossaryMap = Record<string, GlossaryEntry>;

export interface BookManifestAsset {
  file: string;
  type: string;
}

export interface BookManifest {
  version: number;
  title: string;
  pageCount: number;
  pageAspect: number;
  pages: Record<string, string>;
  assets: Record<string, BookManifestAsset>;
  glossary: string | null;
  toc: string | null;
  builtAt: string;
}
