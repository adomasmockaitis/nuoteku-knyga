export type StrokeTool = 'pen' | 'marker';
export type NotesToolMode = 'pen' | 'marker' | 'eraser';

export type StrokePoint = [x: number, y: number, pressure: number];

export interface Stroke {
  id: string;
  tool: StrokeTool;
  color: string;
  width: number;
  points: StrokePoint[];
  createdAt: string;
}

export interface ColorOption {
  id: string;
  hex: string;
}

export interface PenWidthPreset {
  id: 'thin' | 'medium' | 'thick';
  width: number;
}

export const PEN_COLORS: readonly ColorOption[] = [
  { id: 'ink', hex: '#1b1f24' },
  { id: 'blue', hex: '#00539f' },
  { id: 'red', hex: '#c62828' },
  { id: 'green', hex: '#2e7d32' },
  { id: 'orange', hex: '#e65100' },
  { id: 'purple', hex: '#6a1b9a' },
];

export const PEN_WIDTHS: readonly PenWidthPreset[] = [
  { id: 'thin', width: 0.0028 },
  { id: 'medium', width: 0.005 },
  { id: 'thick', width: 0.0085 },
];

export const MARKER_COLORS: readonly ColorOption[] = [
  { id: 'yellow', hex: '#ffe600' },
  { id: 'green', hex: '#7ae582' },
  { id: 'blue', hex: '#64b5f6' },
  { id: 'pink', hex: '#f48fb1' },
];

export const MARKER_WIDTH = 0.032;
export const DEFAULT_ERASER_RADIUS = 0.018;
