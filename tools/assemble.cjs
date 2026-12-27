#!/usr/bin/env node
/**
 * assemble.cjs — build the app's www/ web assets from a checkout of the
 * STUDIO website repository (christopher-studio/christopher-studio.github.io).
 *
 * The app repo does NOT contain the site snapshot. Instead, bundle/
 * bundle-files.json lists exactly which files of the site belong in the
 * app (the CORE closure determined in the test build — see
 * tools/build-bundle-list.cjs for how the list is regenerated), and this
 * script copies those files out of a site checkout, verifying every
 * file's byte size against the list. If the site has drifted (a listed
 * file missing or a different size), the script fails loudly instead of
 * silently shipping a stale or partial bundle.
 *
 * The bundle list is pinned to one site commit in bundle/bundle-meta.json
 * (written by tools/build-bundle-list.cjs). When that pin exists and the
 * site checkout is a git worktree, its HEAD must equal the pinned sha —
 * assembling from any other commit fails loudly. A non-git snapshot tree
 * cannot be checked this way; the per-file size verification still
 * applies. --site-sha asserts the expected pin explicitly.
 *
 * Usage:
 *   node tools/assemble.cjs --site <path-to-site-checkout> [--out <dir>]
 *                           [--list <path-to-bundle-files.json>]
 *                           [--site-sha <full-commit-sha>]
 *
 * Defaults: --out <repo-root>/www, --list <repo-root>/bundle/bundle-files.json
 * Exit code 0 = every listed file copied and size-verified.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const siteDir = arg('site', null);
const outDir = path.resolve(arg('out', path.join(root, 'www')));
const listFile = path.resolve(arg('list', path.join(root, 'bundle', 'bundle-files.json')));

if (!siteDir) {
  console.error('error: --site <path-to-site-checkout> is required');
  process.exit(2);
}
const siteRoot = path.resolve(siteDir);
if (!fs.existsSync(siteRoot) || !fs.statSync(siteRoot).isDirectory()) {
  console.error('error: site checkout not found: ' + siteRoot);
  process.exit(2);
}
if (!fs.existsSync(listFile)) {
  console.error('error: bundle list not found: ' + listFile);
  process.exit(2);
}

const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));
if (!Array.isArray(list) || list.length === 0) {
  console.error('error: bundle list is empty or malformed: ' + listFile);
  process.exit(2);
}

// --- bundle pin check ---------------------------------------------------------
// bundle-meta.json (next to the list) records the site commit the list was
// generated from. If the site checkout is a git worktree, HEAD must match.
let pinSha = arg('site-sha', null);
const metaFile = path.join(path.dirname(listFile), 'bundle-meta.json');
if (fs.existsSync(metaFile)) {
  let meta = null;
  try {
    meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  } catch (e) {
    console.error('error: cannot parse ' + metaFile + ': ' + e.message);
    process.exit(2);
  }
  if (meta && meta.siteSha) {
    console.log(
      'bundle pin:  ' + (meta.siteRepo || 'website repo') + ' @ ' + meta.siteSha
    );
    if (!pinSha) pinSha = meta.siteSha;
  }
}
if (pinSha) {
  let head = null;
  try {
    head = execFileSync('git', ['-C', siteRoot, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    head = null;
  }
  if (head && head !== pinSha) {
    console.error(
      '\nerror: site checkout is at ' + head + ' but the bundle list is ' +
      'pinned to ' + pinSha + '.\nCheck out the pinned commit (CI does this ' +
      'via bundle/bundle-meta.json) or regenerate the list with ' +
      'tools/build-bundle-list.cjs.'
    );
    process.exit(1);
  }
  if (!head) {
    console.log(
      'note: site checkout is not a git worktree; pin ' + pinSha +
      ' recorded, per-file size verification still enforced.'
    );
  }
}

// Start from a clean output directory so the result is exactly the list,
// never the list plus leftovers from a previous run.
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const missing = [];
const sizeMismatch = [];
let copied = 0;
let totalBytes = 0;

for (const entry of list) {
  const rel = entry.path;
  const src = path.join(siteRoot, rel);
  const dst = path.join(outDir, rel);
  if (!fs.existsSync(src)) {
    missing.push(rel);
    continue;
  }
  const actual = fs.statSync(src).size;
  if (actual !== entry.bytes) {
    sizeMismatch.push(rel + ' (list: ' + entry.bytes + ', site: ' + actual + ')');
    continue;
  }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  copied++;
  totalBytes += actual;
}

console.log('bundle list: ' + list.length + ' files');
console.log('copied:      ' + copied + ' files, ' + totalBytes + ' bytes');

if (missing.length || sizeMismatch.length) {
  if (missing.length) {
    console.error('\nMISSING from site checkout (' + missing.length + '):');
    for (const p of missing.slice(0, 50)) console.error('  - ' + p);
    if (missing.length > 50) console.error('  … and ' + (missing.length - 50) + ' more');
  }
  if (sizeMismatch.length) {
    console.error('\nSIZE MISMATCH vs bundle list (' + sizeMismatch.length + '):');
    for (const p of sizeMismatch.slice(0, 50)) console.error('  - ' + p);
    if (sizeMismatch.length > 50) console.error('  … and ' + (sizeMismatch.length - 50) + ' more');
  }
  console.error(
    '\nThe site has drifted from bundle/bundle-files.json. ' +
    'Regenerate the list with tools/build-bundle-list.cjs and commit the update.'
  );
  process.exit(1);
}

console.log('www/ assembled at ' + outDir + ' — all sizes verified.');
