import type { Language } from '../types/book';

export interface ReaderStrings {
  zoomIn: string;
  zoomOut: string;
  fitPage: string;
  zoomControlsLabel: string;
  openImage: string;
  closeLightbox: string;
  lightboxLabel: string;
  resetZoom: string;
}

export const READER_STRINGS: Record<Language, ReaderStrings> = {
  de: {
    zoomIn: 'Vergrößern',
    zoomOut: 'Verkleinern',
    fitPage: 'Einpassen',
    zoomControlsLabel: 'Zoom-Steuerung',
    openImage: 'Bild vergrößern',
    closeLightbox: 'Schließen',
    lightboxLabel: 'Bildansicht',
    resetZoom: '100 %',
  },
  lt: {
    zoomIn: 'Priartinti',
    zoomOut: 'Atitolinti',
    fitPage: 'Pritaikyti',
    zoomControlsLabel: 'Mastelio valdymas',
    openImage: 'Padidinti vaizdą',
    closeLightbox: 'Uždaryti',
    lightboxLabel: 'Vaizdo peržiūra',
    resetZoom: '100 %',
  },
};
