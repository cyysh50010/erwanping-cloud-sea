import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { BlockList, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';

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
// node tools/serve.mjs [port] [private IPv4 on this computer]
const host = process.argv[3] ?? '127.0.0.1';
const lan = host !== '127.0.0.1';
const subnet = new BlockList();
if (lan) {
  const nic = Object.values(networkInterfaces()).flat().find(n => n.address === host && !n.internal);
  if (!isIPv4(host) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || !nic?.cidr) {
    throw new Error('Specify a local private IPv4 address for LAN access.');
  }
  subnet.addSubnet(host, Number(nic.cidr.split('/')[1]));
}

const server = createServer(async (req, res) => {
  if (lan && !subnet.check(req.socket.remoteAddress)) {
    res.writeHead(403).end();
    return;
  }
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
});
server.listen(port, host, () => console.log('http://' + host + ':' + server.address().port + '/'));
if (lan) {
  setTimeout(() => {
    server.close();
    server.closeAllConnections();
  }, 2 * 60 * 60 * 1000).unref();
}
