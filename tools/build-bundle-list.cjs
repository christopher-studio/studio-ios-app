#!/usr/bin/env node
/**
 * build-bundle-list.cjs — regenerate bundle/bundle-files.json from a
 * checkout of the STUDIO website repository.
 *
 * The bundle is defined as:
 *   1. The site's own offline CORE set: PRECACHE_URLS in the site's sw.js,
 *      with directory entries ("anime/") resolved to their index.html and
 *      entries that no longer exist in the site dropped (stale).
 *   2. MANUAL_ADDITIONS below: pages the portal links to directly but the
 *      site's CORE list does not (yet) cover — /study/ (focus study) and
 *      the portal's own media (BGM tracks/jackets, card art, door art).
 *   3. The reference closure, iterated to a fixpoint: every HTML file in
 *      the bundle is scanned for src/href references; referenced code
 *      files (html/js/css/json/webmanifest/svg/txt) and icon files
 *      (apple-touch-icon*, icon-*, favicon*) that exist in the site are
 *      added. The ARCADE subtree is excluded (separate project).
 *
 * Sizes come from the site checkout itself, or from a GitHub API repo
 * tree JSON when --tree is given (the tree is the repo of record; both
 * must agree).
 *
 * The site commit the list was generated from is pinned in
 * bundle/bundle-meta.json (written next to the list): the CI workflow
 * checks the website repo out at exactly that commit, so later site
 * updates can no longer drift the build. The sha comes from --site-sha,
 * or from `git rev-parse HEAD` when --site is a git checkout. If neither
 * is available the meta file records null and CI fails loudly until the
 * list is regenerated with a sha.
 *
 * Usage:
 *   node tools/build-bundle-list.cjs --site <path-to-site-checkout>
 *                                    [--tree <repo-tree.json>]
 *                                    [--site-sha <full-commit-sha>]
 *                                    [--out <path>]   (default: bundle/bundle-files.json)
 *
 * Run this whenever the site changes shape, review the diff of
 * bundle/bundle-files.json, and commit it together with the site state
 * it was generated from.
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
const treeFile = arg('tree', null);
let siteSha = arg('site-sha', null);
const outFile = path.resolve(arg('out', path.join(root, 'bundle', 'bundle-files.json')));

if (!siteDir) {
  console.error('error: --site <path-to-site-checkout> is required');
  process.exit(2);
}
const siteRoot = path.resolve(siteDir);
if (!fs.existsSync(siteRoot)) {
  console.error('error: site checkout not found: ' + siteRoot);
  process.exit(2);
}

// --- resolve the site commit this list is generated from ----------------------
if (!siteSha) {
  try {
    siteSha = execFileSync('git', ['-C', siteRoot, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    siteSha = null;
  }
}
if (siteSha && !/^[0-9a-f]{40}$/.test(siteSha)) {
  console.error('error: --site-sha must be a full 40-char commit sha, got: ' + siteSha);
  process.exit(2);
}

// --- size / existence oracle -------------------------------------------------
let treeSize = null;
if (treeFile) {
  const tree = JSON.parse(fs.readFileSync(path.resolve(treeFile), 'utf8'));
  treeSize = {};
  for (const b of tree.tree) if (b.type === 'blob') treeSize[b.path] = b.size;
}
function sizeOf(rel) {
  if (treeSize) return rel in treeSize ? treeSize[rel] : null;
  const p = path.join(siteRoot, rel);
  return fs.existsSync(p) ? fs.statSync(p).size : null;
}

// --- 1. CORE set from the site's sw.js ---------------------------------------
const swPath = path.join(siteRoot, 'sw.js');
if (!fs.existsSync(swPath)) {
  console.error('error: sw.js not found in site checkout: ' + swPath);
  process.exit(2);
}
const sw = fs.readFileSync(swPath, 'utf8');
function extractList(name) {
  const start = sw.indexOf('var ' + name + ' = [');
  if (start < 0) return null;
  const end = sw.indexOf('];', start);
  const body = sw.slice(start, end);
  return [...body.matchAll(/"([^"]+)"/g)].map(m => m[1]);
}
const coreRaw = extractList('PRECACHE_URLS');
if (!coreRaw) {
  console.error('error: PRECACHE_URLS not found in sw.js');
  process.exit(2);
}

const bundle = new Map(); // path -> bytes
function add(rel, why) {
  const s = sizeOf(rel);
  if (s == null) return false;
  if (!bundle.has(rel)) bundle.set(rel, s);
  return true;
}

let stale = 0;
for (const u of coreRaw) {
  let p = u.replace(/^\//, '');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  if (!add(p)) stale++;
}
console.log('CORE: ' + coreRaw.length + ' entries -> ' + bundle.size + ' files (' + stale + ' stale dropped)');

// --- 2. Manual additions ------------------------------------------------------
// /study/ is linked straight from the portal tab bar but was not yet in
// the site's CORE list when the bundle was determined; the portal media
// below is classified FULL on the site but is part of the portal's own
// first-screen experience, so the app bundles it.
const MANUAL_ADDITIONS = [
  'study/index.html',
  'study/engine.js',
  'study/data-brain.js',
  'study/data-brain-b.js',
  'study/data-cocktails.js',
  'study/data-vcc.js',
  'portal-bgm/track1-chiptune.mp3',
  'portal-bgm/track2-funk.mp3',
  'portal-bgm/track3-ambient.mp3',
  'portal-bgm/track4-bossa.mp3',
  'portal-bgm/track5-orchestral.mp3',
  'portal-bgm/jackets/jacket-1-chiptune.webp',
  'portal-bgm/jackets/jacket-2-funk.webp',
  'portal-bgm/jackets/jacket-3-ambient.webp',
  'portal-bgm/jackets/jacket-4-bossa.webp',
  'portal-bgm/jackets/jacket-5-orchestral.webp',
  'portal-card-front.jpg',
  'portal-card-front.webp',
  'portal-card-back.jpg',
  'portal-card-back.webp',
  'portal-lg-map.png',
  'icon-door-wide.jpg',
  'icon-door-tall.jpg',
];
let manualAdded = 0;
for (const p of MANUAL_ADDITIONS) if (add(p)) manualAdded++;
console.log('manual additions: ' + manualAdded + '/' + MANUAL_ADDITIONS.length);

// --- 3. Reference closure to a fixpoint ---------------------------------------
const CODE_EXT = /\.(html|js|css|json|webmanifest|svg|txt)$/i;
const ICON = /(^|\/)(apple-touch-icon[^/]*|icon-[^/]*|favicon[^/]*)$/;
function refsOf(absFile) {
  const text = fs.readFileSync(absFile, 'utf8');
  const refs = new Set();
  for (const m of text.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(https?:|data:|blob:|#|mailto:|javascript:)/.test(u) || u.includes("'")) continue;
    refs.add(u.split(/[?#]/)[0]);
  }
  return refs;
}
let round = 0;
let addedThisRound = -1;
while (addedThisRound !== 0) {
  round++;
  addedThisRound = 0;
  for (const pageRel of [...bundle.keys()].filter(p => p.endsWith('.html'))) {
    const abs = path.join(siteRoot, pageRel);
    if (!fs.existsSync(abs)) continue;
    const dir = path.posix.dirname(pageRel);
    for (const r of refsOf(abs)) {
      if (!r) continue;
      let p = r.startsWith('/')
        ? r.slice(1)
        : path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, r));
      if (p.endsWith('/')) p += 'index.html';
      if (bundle.has(p) || p.startsWith('arcade/')) continue;
      if (sizeOf(p) == null) continue;
      if (CODE_EXT.test(p) || ICON.test(p)) {
        bundle.set(p, sizeOf(p));
        addedThisRound++;
      }
    }
  }
  console.log('closure round ' + round + ': +' + addedThisRound);
}

// --- write ---------------------------------------------------------------------
const entries = [...bundle.entries()]
  .map(([p, bytes]) => ({ path: p, bytes }))
  .sort((a, b) => (a.path < b.path ? -1 : 1));
const total = entries.reduce((a, x) => a + x.bytes, 0);
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(entries, null, 1) + '\n');
console.log('wrote ' + entries.length + ' files, ' + total + ' bytes -> ' + outFile);

// Pin the site commit next to the list. The CI workflow reads this file
// and checks the website repo out at siteSha, so the build always
// assembles from exactly the tree this list was generated against.
const meta = {
  siteRepo: 'christopher-studio/christopher-studio.github.io',
  siteSha: siteSha || null,
  generatedAt: new Date().toISOString(),
  fileCount: entries.length,
  totalBytes: total,
};
const metaFile = path.join(path.dirname(outFile), 'bundle-meta.json');
fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1) + '\n');
console.log('wrote pin: siteSha=' + (siteSha || 'UNKNOWN') + ' -> ' + metaFile);
if (!siteSha) {
  console.warn(
    'WARNING: site sha unknown — pass --site-sha or run against a git ' +
    'checkout of the site. CI will fail loudly until the list is ' +
    'regenerated with a sha.'
  );
}
