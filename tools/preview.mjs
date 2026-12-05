/**
 * Runs the local preview: the in-memory demo API plus the Next.js web app.
 *
 *   pnpm preview
 *
 * The web app takes the first free port from WEB_PORT (default 3000), because
 * port 3000 is very often already taken by another project — and a silent
 * "already in use" failure looks exactly like "the demo button is broken".
 * The API stays on 8080 because `NEXT_PUBLIC_API_URL` is baked in at build time.
 *
 * Stop both with Ctrl+C. The production stack is `docker compose up --build`.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

const API_PORT = Number(process.env.API_PORT ?? 8080);
const WEB_START_PORT = Number(process.env.WEB_PORT ?? 3000);

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
  process.exit(code);
}

function run(label, command, env = {}) {
  const child = spawn(command, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, ...env },
  });
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`\n[preview] ${label} exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
  return child;
}

function portIsFree(port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(false));
    probe.once('listening', () => probe.close(() => resolve(true)));
    probe.listen(port, '127.0.0.1');
  });
}

async function firstFreePort(start, attempts = 20) {
  for (let port = start; port < start + attempts; port += 1) {
    if (await portIsFree(port)) return port;
  }
  throw new Error(`no free port in ${start}–${start + attempts - 1}`);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const webPort = await firstFreePort(WEB_START_PORT);
const apiFree = await portIsFree(API_PORT);

console.log('');
console.log('  FlagForge — local preview');
console.log(`  API      http://localhost:${API_PORT}`);
console.log(
  `  Web      http://localhost:${webPort}${webPort !== WEB_START_PORT ? `   (port ${WEB_START_PORT} was busy)` : ''}`,
);
console.log('  Demo     demo@flagforge.dev / demo1234');
console.log('');

if (apiFree) {
  run('api', 'node tools/demo-server.mjs');
} else {
  console.warn(
    `[preview] port ${API_PORT} is already in use — assuming an API is already there and not starting another.`,
  );
}

run('web', 'pnpm --filter @flagforge/web start', { PORT: String(webPort) });