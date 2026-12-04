import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.bmp',
  '.tif',
  '.tiff',
  '.avif',
]);

const FORBIDDEN_PREFIXES = [
  'raw_scans/',
  'content_plain/',
  'assets_plain/',
  '.cache/',
  'tools/extract/logs/',
];

const REPO_JSON_ALLOWLIST = [
  /^package(-lock)?\.json$/i,
  /^tsconfig(\.[^/]+)?\.json$/i,
  /^schema\/[^/]+\.json$/i,
  /^public\/book\/params\.json$/i,
  /^\.vscode\/[^/]+\.json$/i,
];

const REPO_IMAGE_ALLOWLIST = [
  /^public\/icons\/.+$/i,
  /^public\/favicon\.[^/]+$/i,
];

const BUILT_JSON_ALLOWLIST = [/^book\/params\.json$/i];
const BUILT_IMAGE_ALLOWLIST = [/^icons\/.+$/i, /^favicon\.[^/]+$/i];

function normalizePath(p) {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

function isEnvFile(normalizedPath) {
  const base = path.posix.basename(normalizedPath);
  if (base === '.env.example') return false;
  return base === '.env' || base.startsWith('.env.');
}

function isPlainMarker(normalizedPath) {
  const base = path.posix.basename(normalizedPath);
  return /\.plain\./i.test(base);
}

function matchesAny(value, patterns) {
  return patterns.some((re) => re.test(value));
}

function getExt(normalizedPath) {
  return path.posix.extname(normalizedPath).toLowerCase();
}

/**
 * Validate repository-relative paths (from git ls-files + git diff --cached).
 */
export function checkRepoPaths(paths) {
  const violations = [];
  for (const raw of paths) {
    const p = normalizePath(raw);
    if (!p) continue;

    if (FORBIDDEN_PREFIXES.some((prefix) => p.startsWith(prefix))) {
      violations.push({ scope: 'repo', path: p, reason: 'Verbotener Klartext-/Cache-Ordner' });
      continue;
    }
    if (p === 'tools/extract/progress.json') {
      violations.push({ scope: 'repo', path: p, reason: 'Verbotene Extraktions-Statusdatei' });
      continue;
    }
    if (isEnvFile(p)) {
      violations.push({ scope: 'repo', path: p, reason: 'Verbotene .env-Datei' });
      continue;
    }
    if (isPlainMarker(p)) {
      violations.push({ scope: 'repo', path: p, reason: 'Verbotene *.plain.*-Datei' });
      continue;
    }

    const ext = getExt(p);
    if (ext === '.json' && !matchesAny(p, REPO_JSON_ALLOWLIST)) {
      violations.push({ scope: 'repo', path: p, reason: 'JSON außerhalb der Allowlist' });
      continue;
    }
    if (IMAGE_EXTENSIONS.has(ext) && !matchesAny(p, REPO_IMAGE_ALLOWLIST)) {
      violations.push({ scope: 'repo', path: p, reason: 'Bilddatei außerhalb der Allowlist' });
    }
  }
  return violations;
}

function checkStaticOutputPaths(paths, scope) {
  const violations = [];
  for (const raw of paths) {
    const p = normalizePath(raw);
    if (!p) continue;

    if (FORBIDDEN_PREFIXES.some((prefix) => p.startsWith(prefix))) {
      violations.push({ scope, path: p, reason: 'Verbotener Klartext-/Cache-Ordner' });
      continue;
    }
    if (isEnvFile(p)) {
      violations.push({ scope, path: p, reason: 'Verbotene .env-Datei' });
      continue;
    }
    if (isPlainMarker(p)) {
      violations.push({ scope, path: p, reason: 'Verbotene *.plain.*-Datei' });
      continue;
    }

    const ext = getExt(p);
    if (ext === '.json' && !matchesAny(p, BUILT_JSON_ALLOWLIST)) {
      violations.push({ scope, path: p, reason: 'JSON außerhalb der Allowlist' });
      continue;
    }
    if (IMAGE_EXTENSIONS.has(ext) && !matchesAny(p, BUILT_IMAGE_ALLOWLIST)) {
      violations.push({ scope, path: p, reason: 'Bilddatei außerhalb der Allowlist' });
    }
  }
  return violations;
}

export function checkPublicPaths(paths) {
  return checkStaticOutputPaths(paths, 'public');
}

export function checkDistPaths(paths) {
  return checkStaticOutputPaths(paths, 'dist');
}

function walkRelativeFiles(dirPath, prefix = '') {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRelativeFiles(full, rel));
    } else if (entry.isFile()) {
      results.push(rel);
    }
  }
  return results;
}

function collectGitPaths(rootDir) {
  const tracked = execFileSync('git', ['ls-files', '-z'], {
    cwd: rootDir,
    encoding: 'utf8',
  });
  const staged = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'],
    {
      cwd: rootDir,
      encoding: 'utf8',
    }
  );
  const all = new Set();
  for (const chunk of `${tracked}\0${staged}`.split('\0')) {
    if (chunk) all.add(chunk);
  }
  return [...all];
}

/**
 * Run all repository, public/, and dist/ security checks.
 */
export function runGuard(rootDir = process.cwd()) {
  const resolvedRoot = path.resolve(rootDir);
  const gitPaths = collectGitPaths(resolvedRoot);
  const publicPaths = walkRelativeFiles(path.join(resolvedRoot, 'public'));
  const distPaths = walkRelativeFiles(path.join(resolvedRoot, 'dist'));

  const violations = [
    ...checkRepoPaths(gitPaths),
    ...checkPublicPaths(publicPaths),
    ...checkDistPaths(distPaths),
  ];

  return {
    ok: violations.length === 0,
    violations,
    counts: {
      git: gitPaths.length,
      public: publicPaths.length,
      dist: distPaths.length,
    },
  };
}

const isCli =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  try {
    const result = runGuard();
    if (result.ok) {
      console.log(
        `guard: OK (git: ${result.counts.git}, public: ${result.counts.public}, dist: ${result.counts.dist})`
      );
      process.exit(0);
    } else {
      console.error(`guard: FEHLER (${result.violations.length} Verstöße):`);
      for (const v of result.violations) {
        console.error(`- [${v.scope}] ${v.path}: ${v.reason}`);
      }
      process.exit(1);
    }
  } catch (err) {
    console.error(`guard: FEHLER - ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
