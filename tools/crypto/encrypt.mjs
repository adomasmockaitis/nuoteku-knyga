import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAGIC = Buffer.from('NK1', 'ascii');
export const FORMAT_VERSION = 1;
// 2 Mio. statt 600k: kurzes Passwort (Entscheidung Nutzer 04.12.2026) -> Durchprobieren bremsen.
export const PBKDF2_ITERATIONS = 2000000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const VERIFY_PLAINTEXT = 'nuoteku-knyga-ok';
export const DEFAULT_PAGE_ASPECT = 0.7048; // A5 14,8 x 21 cm (Nutzer 05.12.2026)

const MIME_TYPES = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

/**
 * Minimal .env parser extracting BOOK_PASSWORD without logging or mutating process.env.
 */
export function parseEnvPassword(envContent) {
  const lines = envContent.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIdx = normalized.indexOf('=');
    if (eqIdx === -1) continue;
    const key = normalized.slice(0, eqIdx).trim();
    if (key !== 'BOOK_PASSWORD') continue;
    let val = normalized.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"') && val.length >= 2) ||
      (val.startsWith("'") && val.endsWith("'") && val.length >= 2)
    ) {
      val = val.slice(1, -1);
    }
    return val;
  }
  return '';
}

/**
 * Derive 64 bytes via PBKDF2-HMAC-SHA-256:
 * - first 32 bytes: AES-256-GCM key (matches browser Web Crypto 256-bit deriveKey)
 * - last 32 bytes: separate HMAC-SHA-256 key for obfuscated filenames
 */
export function deriveKeys(password, salt, iterations = PBKDF2_ITERATIONS) {
  const derived = crypto.pbkdf2Sync(password, salt, iterations, 64, 'sha256');
  return {
    aesKey: derived.subarray(0, 32),
    hmacKey: derived.subarray(32, 64),
  };
}

/**
 * Encrypt plaintext buffer as: "NK1" (3 B) | version (1 B) | IV (12 B) | ciphertext + authTag (16 B).
 */
export function encryptBuffer(plaintext, aesKey) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, Buffer.from([FORMAT_VERSION]), iv, ciphertext, authTag]);
}

/**
 * Compute non-speaking packet filename from relative plaintext path.
 */
export function hashFilename(hmacKey, relativePath) {
  const hex = crypto.createHmac('sha256', hmacKey).update(relativePath, 'utf8').digest('hex');
  return `${hex.slice(0, 16)}.bin`;
}

function sha256Hex(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function resolvePassword(rootDir, explicitPassword) {
  let pw = explicitPassword ?? process.env.BOOK_PASSWORD ?? '';
  if (!pw) {
    const envPath = path.join(rootDir, '.env');
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      pw = parseEnvPassword(content);
    }
  }
  if (!pw) {
    throw new Error('BOOK_PASSWORD fehlt. Bitte in .env oder BOOK_PASSWORD setzen.');
  }
  if (pw.length < 12) {
    console.warn(
      'encrypt: WARNUNG - Passwort kürzer als 12 Zeichen. Bewusst so gewählt; Schutz gegen Durchprobieren ist schwächer.'
    );
  }
  return pw;
}

function loadOrCreateParams(paramsPath, iterationsOverride) {
  if (fs.existsSync(paramsPath)) {
    const existing = JSON.parse(fs.readFileSync(paramsPath, 'utf8'));
    if (
      existing &&
      existing.version === FORMAT_VERSION &&
      existing.kdf === 'PBKDF2-SHA-256' &&
      typeof existing.iterations === 'number' &&
      typeof existing.salt === 'string'
    ) {
      return existing;
    }
  }
  const salt = crypto.randomBytes(SALT_BYTES).toString('base64');
  const params = {
    version: FORMAT_VERSION,
    kdf: 'PBKDF2-SHA-256',
    iterations: iterationsOverride ?? PBKDF2_ITERATIONS,
    salt,
  };
  fs.mkdirSync(path.dirname(paramsPath), { recursive: true });
  fs.writeFileSync(paramsPath, `${JSON.stringify(params, null, 2)}\n`, 'utf8');
  return params;
}

function loadCache(cachePath, params) {
  if (fs.existsSync(cachePath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
      if (
        cached &&
        cached.salt === params.salt &&
        cached.iterations === params.iterations &&
        cached.entries &&
        typeof cached.entries === 'object'
      ) {
        return cached;
      }
    } catch {
      // Ignore corrupt cache and rebuild
    }
  }
  return {
    version: FORMAT_VERSION,
    salt: params.salt,
    iterations: params.iterations,
    entries: {},
    manifestHash: null,
  };
}

/**
 * Encrypt plaintext content and assets into public/book/*.bin incrementally.
 */
export function runEncrypt(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const password = resolvePassword(rootDir, options.password);

  const contentDir = path.join(rootDir, 'content_plain');
  const pagesDir = path.join(contentDir, 'pages');
  const assetsImgDir = path.join(rootDir, 'assets_plain', 'img');
  const outDir = path.join(rootDir, 'public', 'book');
  const paramsPath = path.join(outDir, 'params.json');
  const cachePath = path.join(rootDir, '.cache', 'encrypt-index.json');

  fs.mkdirSync(outDir, { recursive: true });

  const params = loadOrCreateParams(paramsPath, options.iterations);
  const saltBuf = Buffer.from(params.salt, 'base64');
  const { aesKey, hmacKey } = deriveKeys(password, saltBuf, params.iterations);
  const cache = loadCache(cachePath, params);

  const nextEntries = {};
  const expectedBins = new Set(['manifest.bin', 'verify.bin']);
  let encrypted = 0;
  let skipped = 0;

  function encryptItem(relPath, plaintextBuf, fixedBinName = null) {
    const binName = fixedBinName ?? hashFilename(hmacKey, relPath);
    expectedBins.add(binName);
    const hash = sha256Hex(plaintextBuf);
    const prev = cache.entries[relPath];
    const targetPath = path.join(outDir, binName);
    if (prev && prev.sha256 === hash && prev.file === binName && fs.existsSync(targetPath)) {
      skipped += 1;
    } else {
      const packet = encryptBuffer(plaintextBuf, aesKey);
      fs.writeFileSync(targetPath, packet);
      encrypted += 1;
    }
    nextEntries[relPath] = { sha256: hash, file: binName };
    return binName;
  }

  // 1. Pages
  const pages = {};
  if (fs.existsSync(pagesDir)) {
    const pageFiles = fs
      .readdirSync(pagesDir)
      .filter((name) => name.endsWith('.json'))
      .sort();
    for (const fileName of pageFiles) {
      const abs = path.join(pagesDir, fileName);
      const raw = fs.readFileSync(abs);
      const parsed = JSON.parse(raw.toString('utf8'));
      const pageNum =
        typeof parsed.page === 'number'
          ? parsed.page
          : Number.parseInt(fileName.replace(/\D+/g, ''), 10);
      const binName = encryptItem(`pages/${fileName}`, raw);
      pages[String(pageNum)] = binName;
    }
  }

  // 2. Optional glossary.json & toc.json
  let glossary = null;
  const glossaryPath = path.join(contentDir, 'glossary.json');
  if (fs.existsSync(glossaryPath)) {
    glossary = encryptItem('glossary.json', fs.readFileSync(glossaryPath));
  }

  let toc = null;
  const tocPath = path.join(contentDir, 'toc.json');
  if (fs.existsSync(tocPath)) {
    toc = encryptItem('toc.json', fs.readFileSync(tocPath));
  }

  // 3. Image assets
  const assets = {};
  if (fs.existsSync(assetsImgDir)) {
    const imgFiles = fs.readdirSync(assetsImgDir).sort();
    for (const fileName of imgFiles) {
      const abs = path.join(assetsImgDir, fileName);
      if (!fs.statSync(abs).isFile()) continue;
      const ext = path.extname(fileName).toLowerCase();
      const relPath = `img/${fileName}`;
      const binName = encryptItem(relPath, fs.readFileSync(abs));
      assets[relPath] = {
        file: binName,
        type: MIME_TYPES[ext] ?? 'application/octet-stream',
      };
    }
  }

  // 4. verify.bin
  encryptItem('__verify__', Buffer.from(VERIFY_PLAINTEXT, 'utf8'), 'verify.bin');

  // 5. manifest.bin (skip rewrite if structural content unchanged to prevent Git churn)
  const manifestCore = {
    version: FORMAT_VERSION,
    title: options.title ?? 'Kniga',
    pageCount: Object.keys(pages).length,
    pageAspect: options.pageAspect ?? DEFAULT_PAGE_ASPECT,
    pages,
    assets,
    glossary,
    toc,
  };
  const manifestCoreHash = sha256Hex(Buffer.from(JSON.stringify(manifestCore), 'utf8'));
  const manifestPath = path.join(outDir, 'manifest.bin');
  if (cache.manifestHash === manifestCoreHash && fs.existsSync(manifestPath)) {
    skipped += 1;
  } else {
    const fullManifest = {
      ...manifestCore,
      builtAt: new Date().toISOString(),
    };
    const packet = encryptBuffer(Buffer.from(JSON.stringify(fullManifest), 'utf8'), aesKey);
    fs.writeFileSync(manifestPath, packet);
    encrypted += 1;
  }

  // 6. Remove orphaned .bin files
  let removed = 0;
  for (const fileName of fs.readdirSync(outDir)) {
    if (fileName.endsWith('.bin') && !expectedBins.has(fileName)) {
      fs.unlinkSync(path.join(outDir, fileName));
      removed += 1;
    }
  }

  // 7. Save cache
  fs.mkdirSync(path.dirname(cachePath), { recursive: true });
  const nextCache = {
    version: FORMAT_VERSION,
    salt: params.salt,
    iterations: params.iterations,
    entries: nextEntries,
    manifestHash: manifestCoreHash,
  };
  fs.writeFileSync(cachePath, `${JSON.stringify(nextCache, null, 2)}\n`, 'utf8');

  return {
    encrypted,
    skipped,
    removed,
    pageCount: Object.keys(pages).length,
    assetCount: Object.keys(assets).length,
  };
}

const isCli =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  try {
    const summary = runEncrypt();
    console.log(
      `encrypt: OK (${summary.pageCount} Seiten, ${summary.assetCount} Assets | neu: ${summary.encrypted}, unverändert: ${summary.skipped}, entfernt: ${summary.removed})`
    );
  } catch (err) {
    console.error(`encrypt: FEHLER - ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
