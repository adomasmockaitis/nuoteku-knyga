import type { BookManifest, BookPage, GlossaryMap } from '../../src/types/book';

export const SAMPLE_GLOSSARY: GlossaryMap = {
  demo_filter: {
    de: 'Sandfilter',
    lt: 'Smėlio filtras',
    hint: {
      de: 'Fiktiver Glossar-Eintrag für Testzwecke.',
      lt: 'Fiktyvus žodyno įrašas testavimui.',
    },
  },
  demo_pump: {
    de: 'Förderpumpe',
    lt: 'Siurblys',
  },
};

export const SAMPLE_MANIFEST_40_42: BookManifest = {
  version: 1,
  title: 'Testbuch',
  pageCount: 3,
  pageAspect: 0.708,
  pages: {
    '40': 'aaa.bin',
    '41': 'bbb.bin',
    '42': 'ccc.bin',
  },
  assets: {
    'img/p040_schema.png': {
      file: 'img040.bin',
      type: 'image/png',
    },
  },
  glossary: 'gloss.bin',
  toc: null,
  builtAt: '2026-12-04T00:00:00.000Z',
};

export const SAMPLE_MANIFEST_GAPS: BookManifest = {
  ...SAMPLE_MANIFEST_40_42,
  pageCount: 6,
  pages: {
    '0': 'p000.bin',
    '1': 'p001.bin',
    '5': 'p005.bin',
    '40': 'aaa.bin',
    '41': 'bbb.bin',
    '42': 'ccc.bin',
  },
};

export const SAMPLE_PAGE_40: BookPage = {
  schemaVersion: 1,
  page: 40,
  printedNumber: '40',
  side: 'left',
  chapter: {
    de: 'Fiktives Testkapitel',
    lt: 'Fiktyvus testavimo skyrius',
  },
  background: 'paper',
  blocks: [
    {
      id: 'b1',
      type: 'text',
      role: 'runningHead',
      bbox: { x: 0.08, y: 0.04, w: 0.6, h: 0.04 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b1-s1',
              de: 'Fiktives Lehrwerk',
              lt: 'Fiktyvus vadovėlis',
            },
          ],
        },
      ],
    },
    {
      id: 'b2',
      type: 'text',
      role: 'heading',
      bbox: { x: 0.08, y: 0.1, w: 0.84, h: 0.06 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b2-s1',
              de: 'Aufbau einer Testanlage',
              lt: 'Testinio įrenginio sandara',
            },
          ],
        },
      ],
    },
    {
      id: 'b3',
      type: 'text',
      role: 'body',
      bbox: { x: 0.08, y: 0.18, w: 0.84, h: 0.22 },
      lineHeight: 1.35,
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b3-s1',
              de: 'Der Sandfilter reinigt den Volumenstrom Qmax zuverlässig.',
              lt: 'Smėlio filtras patikimai išvalo srautą Qmax.',
              terms: [
                {
                  de: [4, 14],
                  lt: [0, 14],
                  glossaryId: 'demo_filter',
                  technical: true,
                },
                {
                  de: [27, 39],
                  lt: [32, 38],
                  deGloss: 'Volumenstrom',
                  ltGloss: 'tūrio srautas',
                  technical: false,
                },
              ],
            },
          ],
        },
      ],
      styles: [
        { lang: 'de', sentenceId: 'p040-b3-s1', span: [4, 14], style: 'bold' },
        { lang: 'de', sentenceId: 'p040-b3-s1', span: [15, 22], style: 'italic' },
        { lang: 'de', sentenceId: 'p040-b3-s1', span: [41, 44], style: 'sub' },
        { lang: 'de', sentenceId: 'p040-b3-s1', span: [45, 56], style: 'accent' },
        { lang: 'lt', sentenceId: 'p040-b3-s1', span: [0, 14], style: 'bold' },
        { lang: 'lt', sentenceId: 'p040-b3-s1', span: [40, 43], style: 'sup' },
      ],
    },
    {
      id: 'b4',
      type: 'text',
      role: 'list',
      listStyle: 'bar',
      bbox: { x: 0.08, y: 0.42, w: 0.84, h: 0.12 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b4-s1',
              de: 'Erster Prüfpunkt im Kreislauf',
              lt: 'Pirmasis patikros taškas cikle',
            },
          ],
        },
        {
          sentences: [
            {
              id: 'p040-b4-s2',
              de: 'Zweiter Prüfpunkt mit Förderpumpe',
              lt: 'Antrasis patikros taškas su siurbliu',
              terms: [
                {
                  de: [24, 35],
                  lt: [28, 36],
                  glossaryId: 'demo_pump',
                  technical: true,
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: 'b5',
      type: 'image',
      kind: 'drawing',
      darkMode: 'invert',
      bbox: { x: 0.08, y: 0.56, w: 0.5, h: 0.24 },
      asset: 'img/p040_schema.png',
      alt: {
        de: 'Fiktive Testzeichnung',
        lt: 'Fiktyvus testinis brėžinys',
      },
      labels: [
        {
          id: 'lbl1',
          bbox: { x: 0.1, y: 0.15, w: 0.4, h: 0.2 },
          de: 'Zulauf',
          lt: 'Įtekėjimas',
          fontSize: 4,
          align: 'center',
        },
      ],
    },
    {
      id: 'b6',
      type: 'svg',
      bbox: { x: 0.62, y: 0.56, w: 0.3, h: 0.24 },
      svg: '<svg viewBox="0 0 100 60" xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect x="5" y="5" width="90" height="50" fill="none" stroke="currentColor" onclick="evil()"/><text x="50" y="34" text-anchor="middle" data-label="s1">Platzhalter</text></svg>',
      labels: [
        {
          id: 's1',
          bbox: { x: 0.1, y: 0.2, w: 0.8, h: 0.4 },
          de: 'Becken A',
          lt: 'Baseinas A',
        },
      ],
    },
    {
      id: 'b7',
      type: 'text',
      role: 'caption',
      bbox: { x: 0.08, y: 0.82, w: 0.84, h: 0.05 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b7-s1',
              de: 'Bild 99: Fiktives Testschema',
              lt: '99 pav.: Fiktyvi testinė schema',
            },
          ],
        },
      ],
    },
    {
      id: 'b8',
      type: 'shape',
      shape: 'line',
      bbox: { x: 0.08, y: 0.9, w: 0.84, h: 0.005 },
      stroke: 'muted',
      strokeWidth: 0.15,
    },
    {
      id: 'b9',
      type: 'text',
      role: 'pageNumber',
      bbox: { x: 0.08, y: 0.92, w: 0.2, h: 0.04 },
      paragraphs: [
        {
          sentences: [
            {
              id: 'p040-b9-s1',
              de: '40  TEST',
              lt: '40  TEST',
            },
          ],
        },
      ],
    },
  ],
};
