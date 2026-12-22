import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const root = new URL('../site/', import.meta.url);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.m4a': 'audio/mp4',
};

const port = Number(process.argv[2] || 8080);
createServer(async (req, res) => {
  // Serve the identical site under a nested path to check relative URLs.
  const path = req.url.split('?')[0].replace(/^\/erwanping\//, '/');
  const name = path === '/' ? 'index.html' : path.slice(1);
  const type = name === 'vendor/three/LICENSE' ? 'text/plain; charset=utf-8' : types[extname(name)];
  if (!type || !/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(name)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL(name, root));
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    });
    res.end(bytes);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port + '/'));
