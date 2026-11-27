#!/usr/bin/env node
// Bumps the version everywhere it lives in this repo, so every place agrees.
// Run by the command that builds the distributable (build / dist / electron:build).
//
// Usage: node scripts/bump-version.mjs [patch|minor|major] [--dry-run] [--root <dir>]
//
// Touches (whichever exist):
//   - package.json, root and every workspace (one shared version)
//   - package-lock.json: top-level, packages[""], packages["<workspace>"]
//   - <root or workspace>/src-tauri/tauri.conf.json   "version"
//   - <root or workspace>/src-tauri/Cargo.toml        [package] version
//   - <root or workspace>/src-tauri/Cargo.lock        that package's entry
//   - <workspace>/manifest.json with a "version" key (app-hub cartridges)
// The new version is the highest version found anywhere, bumped, so stragglers get aligned.
// Edits files only: no git commit or tag.
//
// Canonical copy: ~/.claude/skills/claude-md/templates/bump-version.mjs. Keep repo copies identical.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const rootIdx = args.indexOf('--root');
const root = path.resolve(
  rootIdx >= 0 ? args[rootIdx + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
);
const level = args.find((a, i) => ['patch', 'minor', 'major'].includes(a) && args[i - 1] !== '--root') ?? 'patch';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)/;
const parse = (v) => {
  const m = typeof v === 'string' && v.match(SEMVER);
  return m ? [+m[1], +m[2], +m[3]] : null;
};
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const rel = (p) => path.relative(root, p).replaceAll('\\', '/') || '.';

// ---------- text/JSON helpers that keep formatting ----------
const read = (p) => fs.readFileSync(p, 'utf-8');
function readJson(p) {
  const text = read(p);
  const indent = text.match(/^[ \t]+(?=")/m)?.[0] ?? '  ';
  return { data: JSON.parse(text), indent, crlf: text.includes('\r\n'), nl: /\r?\n$/.test(text), text };
}
function jsonText({ data, indent, crlf, nl }) {
  let out = JSON.stringify(data, null, indent) + (nl ? '\n' : '');
  return crlf ? out.replace(/\n/g, '\r\n') : out;
}

// ---------- discovery ----------
const rootPkgPath = path.join(root, 'package.json');
if (!fs.existsSync(rootPkgPath)) {
  console.error(`bump-version: no package.json in ${root}`);
  process.exit(1);
}
const rootPkg = readJson(rootPkgPath);
const wsPatterns = Array.isArray(rootPkg.data.workspaces)
  ? rootPkg.data.workspaces
  : rootPkg.data.workspaces?.packages ?? [];

const workspaceDirs = []; // relative POSIX paths, e.g. "apps/desktop"
for (const pattern of wsPatterns) {
  const clean = pattern.replace(/\/+$/, '');
  if (clean.endsWith('/*')) {
    const base = clean.slice(0, -2);
    const abs = path.join(root, base);
    if (!fs.existsSync(abs)) continue;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (ent.isDirectory() && fs.existsSync(path.join(abs, ent.name, 'package.json'))) {
        workspaceDirs.push(`${base}/${ent.name}`);
      }
    }
  } else if (!clean.includes('*') && fs.existsSync(path.join(root, clean, 'package.json'))) {
    workspaceDirs.push(clean);
  } else if (clean.includes('*')) {
    console.warn(`bump-version: workspace pattern "${pattern}" not supported (only "dir/*"), skipped`);
  }
}
const allDirs = ['', ...workspaceDirs]; // '' = repo root

// Each target: { file, current(): string|undefined, apply(newVersion): newText|null }
const targets = [];

for (const dir of allDirs) {
  const abs = path.join(root, dir);

  // package.json
  const pkgPath = path.join(abs, 'package.json');
  const pkg = dir === '' ? rootPkg : readJson(pkgPath);
  targets.push({
    file: pkgPath,
    versions: [pkg.data.version],
    apply: (v) => (pkg.data.version === undefined && dir !== '' ? null : ((pkg.data.version = v), jsonText(pkg))),
  });

  // cartridge-style manifest.json at a workspace root
  const manPath = path.join(abs, 'manifest.json');
  if (dir !== '' && fs.existsSync(manPath)) {
    const man = readJson(manPath);
    if (typeof man.data.version === 'string') {
      targets.push({ file: manPath, versions: [man.data.version], apply: (v) => ((man.data.version = v), jsonText(man)) });
    }
  }

  // Tauri
  const tauriDir = path.join(abs, 'src-tauri');
  const confPath = path.join(tauriDir, 'tauri.conf.json');
  if (fs.existsSync(confPath)) {
    const conf = readJson(confPath);
    if (typeof conf.data.version === 'string') {
      targets.push({ file: confPath, versions: [conf.data.version], apply: (v) => ((conf.data.version = v), jsonText(conf)) });
    }
  }
  const cargoPath = path.join(tauriDir, 'Cargo.toml');
  if (fs.existsSync(cargoPath)) {
    const text = read(cargoPath);
    // [package] section: from its header line to the next line that starts a [section]
    const start = text.search(/^\[package\]\s*$/m);
    let end = text.length;
    if (start >= 0) {
      const nextHdr = text.slice(start + 1).search(/^\[/m);
      if (nextHdr >= 0) end = start + 1 + nextHdr;
    }
    const section = start >= 0 ? text.slice(start, end) : '';
    const name = section.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
    const ver = section.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
    if (ver) {
      targets.push({
        file: cargoPath,
        versions: [ver],
        apply: (v) =>
          text.slice(0, start) + section.replace(/^(version\s*=\s*")[^"]+(")/m, `$1${v}$2`) + text.slice(end),
      });
      const lockPath = path.join(tauriDir, 'Cargo.lock');
      if (name && fs.existsSync(lockPath)) {
        const lock = read(lockPath);
        const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(\\[\\[package\\]\\]\\r?\\nname = "${esc}"\\r?\\nversion = ")[^"]+(")`);
        if (re.test(lock)) {
          targets.push({ file: lockPath, versions: [], apply: (v) => lock.replace(re, `$1${v}$2`) });
        }
      }
    }
  }
}

// package-lock.json
const npmLockPath = path.join(root, 'package-lock.json');
if (fs.existsSync(npmLockPath)) {
  const lock = readJson(npmLockPath);
  targets.push({
    file: npmLockPath,
    versions: [],
    apply: (v) => {
      if (lock.data.version !== undefined) lock.data.version = v;
      const pk = lock.data.packages ?? {};
      for (const dir of allDirs) {
        if (pk[dir] && (dir === '' || pk[dir].version !== undefined)) pk[dir].version = v;
      }
      return jsonText(lock);
    },
  });
}

// ---------- compute + write ----------
const found = targets.flatMap((t) => t.versions.map(parse).filter(Boolean));
const current = found.sort(cmp).at(-1) ?? [0, 0, 0];
const next =
  level === 'major' ? [current[0] + 1, 0, 0]
  : level === 'minor' ? [current[0], current[1] + 1, 0]
  : [current[0], current[1], current[2] + 1];
const from = current.join('.');
const to = next.join('.');

const changed = [];
for (const t of targets) {
  const before = read(t.file);
  const after = t.apply(to);
  if (after === null || after === before) continue;
  changed.push(rel(t.file));
  if (!dryRun) fs.writeFileSync(t.file, after);
}

console.log(`${dryRun ? '[dry-run] ' : ''}version ${from} -> ${to} (${level})`);
for (const f of changed) console.log(`  ${f}`);
