import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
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

test('the entire static folder fits the budget, with no absolute runtime resource paths', async () => {
  let total = 0;
  for (const name of await readdir(root, { recursive: true })) {
    const path = join(root, name);
    const file = await stat(path);
    if (!file.isFile()) continue;
    assert.ok(file.size > 0, name);
    total += file.size;
    if (name.startsWith('vendor') || !/\.(html|js|css)$/.test(name)) continue;
    const source = await readFile(path, 'utf8');
    assert.doesNotMatch(source, /(?:src=|href=|from |fetch\(|new URL\(|url\()["']?(?:https?:|\/)/i);
  }
  assert.ok(total <= 15000000, String(total));
});
