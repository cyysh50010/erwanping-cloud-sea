import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../site/', import.meta.url));

test('site contains a loader, accessible source dialog, and the local license', async () => {
  const html = await readFile(join(root, 'index.html'), 'utf8');
  assert.match(html, /role="status"/);
  assert.match(html, /<dialog.*aria-labelledby=/);
  assert.match(html, /資料來源/);
  assert.match(html, /Mapzen Terrain Tiles/);
  assert.match(html, /three\.js 0\.187\.0/);
  assert.match(html, /MIT/);
  const license = await readFile(join(root, 'vendor/three/LICENSE'), 'utf8');
  assert.match(license, /The MIT License/);
  assert.match(license, /three\.js authors/);
  const meta = JSON.parse(await readFile(join(root, 'data/terrain.json')));
  assert.match(meta.attribution, /SRTM.*GMTED2010.*U\.S\. Geological Survey/);
});

test('the Milky Way credit is a separate link outside the source dialog', async () => {
  const html = await readFile(join(root, 'index.html'), 'utf8');
  const credit = html.split('<dialog')[0].match(/<a [^>]+>銀河圖：ESO\/S\. Brunier<\/a>/);
  assert.ok(credit);
  assert.ok(credit[0].includes('data-url="https://www.eso.org/public/images/eso0932a/"'));
  assert.match(credit[0], /hidden/);
});

test('all static files are nonempty, with no absolute runtime resource paths', async () => {
  for (const name of await readdir(root, { recursive: true })) {
    const path = join(root, name);
    const file = await stat(path);
    if (!file.isFile()) continue;
    assert.ok(file.size > 0, name);
    if (name.startsWith('vendor') || !/\.(html|js|css)$/.test(name)) continue;
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /(?:src=|href=|from |fetch\(|new URL\(|url\()["']?(?:https?:|\/)/i);
  }
});

// Git blob lengths are independent of the checkout's CRLF settings.
test('the site and each asset category fit their byte budgets', t => {
  const limits = {
    site: 9600000, terrain: 1650000, three: 2140000, audio: 3550000,
    images: 1720000, astronomy: 340000, other: 140000,
  };
  function category(path) {
    if (['data/terrain-v2.bin', 'data/terrain.json'].includes(path)) return 'terrain';
    if (path.startsWith('vendor/three/')) return 'three';
    if (path.startsWith('audio/')) return 'audio';
    if (['data/milky-way.jpg', 'data/milky-way-low.jpg', 'data/moon.jpg'].includes(path)) return 'images';
    if (path === 'data/stars.bin' || path.startsWith('vendor/astronomy-engine/')) return 'astronomy';
    return 'other';
  }
  const totals = Object.fromEntries(Object.keys(limits).map(key => [key, 0]));
  // Before committing, the same test can inspect the tree from git write-tree.
  const tree = process.env.SITE_TEST_TREE || 'HEAD';
  const files = execFileSync('git', ['ls-tree', '-rlz', tree, '--', 'site/'],
    { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  for (const line of files.split('\0').filter(Boolean)) {
    const [, bytes, path] = line.match(/^\d+ blob \w+ +(\d+)\tsite\/(.+)$/s);
    totals.site += Number(bytes);
    totals[category(path)] += Number(bytes);
  }
  t.diagnostic(JSON.stringify(totals));
  for (const [key, limit] of Object.entries(limits)) {
    assert.ok(totals[key] > 0 && totals[key] <= limit, key + ': ' + totals[key] + ' / ' + limit);
  }
});
