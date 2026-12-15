/**
 * Serves the TV page and relays messages between one phone and one TV on the local network.
 * For home use: there is no pairing or sign-in yet, so anyone on the network can connect.
 */

import { execFile } from 'node:child_process';
import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { createServer, type IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';

import { PORT, type PeersMessage } from '../shared/protocol.ts';

const root = join(import.meta.dirname, '..', 'tv', 'dist');
const types: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.wasm': 'application/wasm', '.task': 'application/octet-stream',
};

/** Another port can be given, to run a second server beside one already going. The phone uses PORT. */
const port = Number(process.env.PORT) || PORT;

/** The body tracking the page loads to use this computer's webcam. Absent on a Pi, which cannot. */
const wasm = join(import.meta.dirname, '..', 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const webcamFiles = new Map([
  ['/webcam/vision_wasm_internal.js', join(wasm, 'vision_wasm_internal.js')],
  ['/webcam/vision_wasm_internal.wasm', join(wasm, 'vision_wasm_internal.wasm')],
  ['/webcam/pose_landmarker_lite.task', join(import.meta.dirname, '..', 'models', 'pose_landmarker_lite.task')],
]);

/** Whatever images are in tv/public/backgrounds when the page is built. */
const backgrounds = () => {
  const folder = join(root, 'backgrounds');
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => types[extname(name).toLowerCase()]?.startsWith('image/'))
    .sort()
    .map((name) => `/backgrounds/${encodeURIComponent(name)}`);
};

// Read each time: at boot the server can start before Wi-Fi has an address.
const addresses = () =>
  Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);

/** A badly encoded address must not stop the server. */
function safeDecode(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** Only the Raspberry Pi's own screen may close the game, not other devices on the network. */
const canExit = (request: IncomingMessage) =>
  process.platform === 'linux' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress ?? '');

const http = createServer((request, response) => {
  const path = safeDecode(new URL(request.url ?? '/', 'http://localhost').pathname);
  if (path === '/info') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ addresses: addresses(), backgrounds: backgrounds(), canExit: canExit(request) }));
    return;
  }

  if (path === '/exit') {
    // The custom header stops other web pages from sending this.
    if (request.method !== 'POST' || request.headers['x-orb'] !== 'exit' || !canExit(request)) {
      response.writeHead(403).end();
      return;
    }
    response.writeHead(204).end();
    // Closes the full-screen browser and leaves the server running.
    execFile('pkill', ['-f', 'chromium.*--kiosk'], () => {});
    return;
  }

  const webcamFile = webcamFiles.get(path);
  const file = webcamFile ?? normalize(join(root, path === '/' ? 'index.html' : path));
  if ((!webcamFile && !file.startsWith(root + sep)) || !existsSync(file) || !extname(file)) {
    response.writeHead(404).end('Not found. Did you run "npm run tv:build"?');
    return;
  }
  response.writeHead(200, { 'Content-Type': types[extname(file).toLowerCase()] ?? 'application/octet-stream' });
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

http.listen(port, () => {
  console.log(`TV page: http://localhost:${port}`);
  for (const address of addresses()) console.log(`On your network: http://${address}:${port}`);
});
