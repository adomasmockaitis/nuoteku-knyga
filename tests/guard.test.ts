import { describe, expect, it } from 'vitest';
import {
  checkDistPaths,
  checkPublicPaths,
  checkRepoPaths,
} from '../tools/crypto/guard.mjs';

describe('guard checks', () => {
  it('akzeptiert saubere Repo-, public/- und dist/-Dateilisten', () => {
    expect(
      checkRepoPaths([
        'package.json',
        'package-lock.json',
        'tsconfig.json',
        'tsconfig.app.json',
        'tsconfig.node.json',
        'schema/page.schema.json',
        'public/book/params.json',
        'public/book/manifest.bin',
        'public/book/verify.bin',
        'public/book/0123456789abcdef.bin',
        'public/icons/icon.svg',
        'public/icons/icon-192.png',
        'public/robots.txt',
        '.env.example',
        'src/App.tsx',
      ])
    ).toEqual([]);

    expect(
      checkPublicPaths([
        'robots.txt',
        'icons/icon.svg',
        'icons/icon-192.png',
        'book/params.json',
        'book/manifest.bin',
      ])
    ).toEqual([]);

    expect(
      checkDistPaths([
        'index.html',
        'manifest.webmanifest',
        'sw.js',
        'robots.txt',
        'assets/index-abc123.js',
        'icons/icon-192.png',
        'book/params.json',
        'book/manifest.bin',
      ])
    ).toEqual([]);
  });

  it('erkennt verbotene Klartext-, .env-, JSON- und Bilddateien', () => {
    const repoViolations = checkRepoPaths([
      'raw_scans/page01.jpg',
      'content_plain/pages/p000.json',
      'assets_plain/img/p000_demo.png',
      '.env',
      '.env.local',
      'notes.plain.txt',
      'public/leak.json',
      'public/book/secret.png',
    ]);
    expect(repoViolations).toHaveLength(8);

    const distViolations = checkDistPaths([
      'book/leak.json',
      'img/p000_demo.png',
      '.env',
    ]);
    expect(distViolations).toHaveLength(3);
  });
});
