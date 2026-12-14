/**
 * Serves the TV page and relays messages between one phone and one TV on the local network.
 * For home use: there is no pairing or sign-in yet, so anyone on the network can connect.
 */

import { createReadStream, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

import { PORT, type PeersMessage } from '../shared/protocol.ts';

const root = join(import.meta.dirname, '..', 'tv', 'dist');
const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// Read each time: at boot the server can start before Wi-Fi has an address.
const addresses = () =>
  Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);

const http = createServer((request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  if (path === '/info') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ addresses: addresses() }));
    return;
  }

  const file = normalize(join(root, path === '/' ? 'index.html' : path));
  if (!file.startsWith(root + sep) || !existsSync(file) || !extname(file)) {
    response.writeHead(404).end('Not found. Did you run "npm run tv:build"?');
    return;
  }
  response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
});

type Role = 'phone' | 'tv';
const clients: Record<Role, WebSocket | null> = { phone: null, tv: null };

function announce() {
  const message: PeersMessage = { type: 'peers', phone: !!clients.phone, tv: !!clients.tv };
  for (const client of Object.values(clients)) {
    if (client?.readyState === WebSocket.OPEN) client.send(JSON.stringify(message));
  }
}

new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 }).on('connection', (socket, request) => {
  const role: Role = new URL(request.url ?? '/', 'http://localhost').searchParams.get('role') === 'tv' ? 'tv' : 'phone';
  // The newest connection wins, so reloading the TV page or reconnecting the phone just works.
  clients[role]?.close(4000, 'replaced');
  clients[role] = socket;
  console.log(`${role} connected`);
  announce();

  socket.on('message', (data) => {
    const other = clients[role === 'tv' ? 'phone' : 'tv'];
    if (other?.readyState === WebSocket.OPEN) other.send(data.toString());
  });
  socket.on('error', (error) => console.error(`${role}: ${error.message}`));
  socket.on('close', () => {
    if (clients[role] !== socket) return;
    clients[role] = null;
    console.log(`${role} disconnected`);
    announce();
  });
});

http.listen(PORT, () => {
  console.log(`TV page: http://localhost:${PORT}`);
  for (const address of addresses()) console.log(`On your network: http://${address}:${PORT}`);
});
