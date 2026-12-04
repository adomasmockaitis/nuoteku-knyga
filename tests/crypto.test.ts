import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type BookParams,
  decryptJson,
  decryptPacket,
  deriveKey,
  verifyKey,
} from '../src/crypto/crypto';
import type { BookManifest, BookPage } from '../src/types/book';
import { PBKDF2_ITERATIONS, parseEnvPassword, runEncrypt } from '../tools/crypto/encrypt.mjs';

const TEST_PASSWORD = 'test-wasserkreislauf-passwort-2026';
const WRONG_PASSWORD = 'falsches-passwort-2026';

const tempDirs: string[] = [];

function makeTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nk-crypto-test-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'content_plain', 'pages'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'assets_plain', 'img'), { recursive: true });
  return dir;
}

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  const ab = new ArrayBuffer(buf.byteLength);
  new Uint8Array(ab).set(buf);
  return ab;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Crypto roundtrip (Node encrypt -> Web Crypto decrypt)', () => {
  it('verschlüsselt Seiten und Assets in Node und entschlüsselt sie per Web Crypto', async () => {
    const rootDir = makeTempProject();

    const samplePage: BookPage = {
      schemaVersion: 1,
      page: 0,
      printedNumber: null,
      side: 'right',
      chapter: { de: 'Der Wasserkreislauf', lt: 'Vandens apytakos ratas' },
      background: 'paper',
      blocks: [
        {
          id: 'b1',
          type: 'text',
          role: 'body',
          bbox: { x: 0.1, y: 0.1, w: 0.8, h: 0.2 },
          paragraphs: [
            {
              sentences: [
                {
                  id: 'p000-b1-s1',
                  de: 'Wasser verdunstet und bildet Wolken.',
                  lt: 'Vanduo garuoja ir sudaro debesis.',
                  terms: [],
                },
              ],
            },
          ],
        },
        {
          id: 'b2',
          type: 'image',
          kind: 'drawing',
          bbox: { x: 0.1, y: 0.4, w: 0.5, h: 0.3 },
          asset: 'img/p000_demo.png',
        },
      ],
    };

    const samplePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    fs.writeFileSync(
      path.join(rootDir, 'content_plain', 'pages', 'p000.json'),
      JSON.stringify(samplePage),
      'utf8'
    );
    fs.writeFileSync(path.join(rootDir, 'assets_plain', 'img', 'p000_demo.png'), samplePng);

    const summary = runEncrypt({ rootDir, password: TEST_PASSWORD, iterations: 100000 });
    expect(summary.pageCount).toBe(1);
    expect(summary.assetCount).toBe(1);
    expect(summary.encrypted).toBe(4); // page, image, verify, manifest

    const paramsPath = path.join(rootDir, 'public', 'book', 'params.json');
    const params = JSON.parse(fs.readFileSync(paramsPath, 'utf8')) as BookParams;
    expect(params.version).toBe(1);
    expect(params.kdf).toBe('PBKDF2-SHA-256');
    expect(params.iterations).toBe(100000);

    const key = await deriveKey(TEST_PASSWORD, params);
    expect(key.extractable).toBe(false);
    expect(key.algorithm.name).toBe('AES-GCM');

    const verifyPacket = toArrayBuffer(
      fs.readFileSync(path.join(rootDir, 'public', 'book', 'verify.bin'))
    );
    expect(await verifyKey(verifyPacket, key)).toBe(true);

    const manifestPacket = toArrayBuffer(
      fs.readFileSync(path.join(rootDir, 'public', 'book', 'manifest.bin'))
    );
    const manifest = await decryptJson<BookManifest>(manifestPacket, key);
    expect(manifest.pageCount).toBe(1);
    expect(manifest.pageAspect).toBe(0.7048);
    expect(manifest.pages['0']).toMatch(/^[0-9a-f]{16}\.bin$/);
    expect(manifest.assets['img/p000_demo.png'].type).toBe('image/png');

    const pagePacket = toArrayBuffer(
      fs.readFileSync(path.join(rootDir, 'public', 'book', manifest.pages['0']))
    );
    const decryptedPage = await decryptJson<BookPage>(pagePacket, key);
    expect(decryptedPage).toEqual(samplePage);

    const imgPacket = toArrayBuffer(
      fs.readFileSync(
        path.join(rootDir, 'public', 'book', manifest.assets['img/p000_demo.png'].file)
      )
    );
    const decryptedImg = await decryptPacket(imgPacket, key);
    expect(Buffer.from(decryptedImg)).toEqual(samplePng);

    // Zweiter Lauf ohne Änderungen nutzt Cache
    const secondRun = runEncrypt({ rootDir, password: TEST_PASSWORD });
    expect(secondRun.encrypted).toBe(0);
    expect(secondRun.skipped).toBe(4);
  }, 15000);

  it('lehnt falsches Passwort und manipulierte Paket-Header ab', async () => {
    const rootDir = makeTempProject();
    fs.writeFileSync(
      path.join(rootDir, 'content_plain', 'pages', 'p000.json'),
      JSON.stringify({ schemaVersion: 1, page: 0, blocks: [] }),
      'utf8'
    );

    runEncrypt({ rootDir, password: TEST_PASSWORD });
    const params = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'public', 'book', 'params.json'), 'utf8')
    ) as BookParams;

    const wrongKey = await deriveKey(WRONG_PASSWORD, params);
    const verifyBytes = fs.readFileSync(path.join(rootDir, 'public', 'book', 'verify.bin'));

    expect(await verifyKey(toArrayBuffer(verifyBytes), wrongKey)).toBe(false);
    await expect(decryptPacket(toArrayBuffer(verifyBytes), wrongKey)).rejects.toThrow();

    // Manipulierter Magic-Header
    const badMagic = Buffer.from(verifyBytes);
    badMagic[0] = 0x58; // 'X'
    const rightKey = await deriveKey(TEST_PASSWORD, params);
    await expect(decryptPacket(toArrayBuffer(badMagic), rightKey)).rejects.toThrow(/Magic/i);
  }, 15000);

  it('bricht bei fehlendem Passwort ab, warnt bei kurzem und parst BOOK_PASSWORD korrekt', () => {
    const rootDir = makeTempProject();
    const saved = process.env.BOOK_PASSWORD;
    delete process.env.BOOK_PASSWORD;
    try {
      expect(() => runEncrypt({ rootDir, password: '' })).toThrow(/fehlt/);
    } finally {
      if (saved !== undefined) process.env.BOOK_PASSWORD = saved;
    }
    expect(PBKDF2_ITERATIONS).toBe(2000000);
    expect(parseEnvPassword('# Kommentar\nBOOK_PASSWORD="geheim-passwort-123"\n')).toBe(
      'geheim-passwort-123'
    );
  });
});
