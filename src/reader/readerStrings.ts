import type { Language } from '../types/book';

export interface ReaderStrings {
  zoomIn: string;
  zoomOut: string;
  openImage: string;
  closeLightbox: string;
  lightboxLabel: string;
  resetZoom: string;
}

export const READER_STRINGS: Record<Language, ReaderStrings> = {
  de: {
    zoomIn: 'Vergrößern',
    zoomOut: 'Verkleinern',
    openImage: 'Bild vergrößern',
    closeLightbox: 'Schließen',
    lightboxLabel: 'Bildansicht',
    resetZoom: '100 %',
  },
  lt: {
    zoomIn: 'Priartinti',
    zoomOut: 'Atitolinti',
    openImage: 'Padidinti vaizdą',
    closeLightbox: 'Uždaryti',
    lightboxLabel: 'Vaizdo peržiūra',
    resetZoom: '100 %',
  },
};
