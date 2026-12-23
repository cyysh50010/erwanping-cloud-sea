import { readFile } from 'node:fs/promises';
import { decodeTerrain } from '../site/js/geo.js';
import { unpackTerrain } from '../site/js/unpack-terrain.js';

const data = name => readFile(new URL('../site/data/' + name, import.meta.url));
export const meta = JSON.parse(await data('terrain.json'));
export const field = decodeTerrain(meta, await unpackTerrain(meta, await data('terrain-v2.bin')));
