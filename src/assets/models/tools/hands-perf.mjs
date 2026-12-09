// Mesure ce que coûtent les mains de Steve dans le laboratoire (à lancer à la main, il faut Chrome) :
//   node src/assets/models/tools/hands-perf.mjs
//
// Sert l'application (src/) sur un port libre, ouvre Chrome sans écran (WebGPU), entre dans le labo et
// mesure, sur 240 images, dans quatre situations (mains vides, câble en main, routeur en main, survol) :
//   - le temps de calcul des mains par image (labHands.mjs, update) ;
//   - les appels de dessin de l'image entière (renderer.info) et les maillages des mains visibles ;
// puis compare au budget (BUDGET). Code de sortie 1 si un budget est dépassé.
//
// Pourquoi ces budgets : un casque autonome (Quest) a 13,9 ms par image à 72 Hz et dessine chaque objet
// une fois par œil ; son processeur est environ trois fois plus lent qu'un PC de bureau. Les mains
// doivent rester une petite part de l'image : peu de maillages (une main fusionnée par côté) et moins
// d'une milliseconde de calcul sur PC.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Budgets par situation : calcul des mains (ms, PC de bureau) et maillages des mains visibles. */
export const BUDGET = Object.freeze({ updateMs: 1.0, handMeshes: 14 });

const site = resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(site, '.' + path);
    if (!file.startsWith(site + sep)) throw new Error('hors du site');
    response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
    response.end(await readFile(file));
  } catch { response.writeHead(404); response.end(); }
});
await new Promise((r) => server.listen(0, r));
const url = `http://localhost:${server.address().port}/?scenario=ping`;

const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
let executable = null;
for (const candidate of candidates) { try { await access(candidate); executable = candidate; break; } catch { /* suivant */ } }
if (!executable) { server.close(); throw new Error('Indiquez CHROME_PATH : un Chrome ou un Edge qui sait faire du WebGPU.'); }
const profile = await mkdtemp(join(tmpdir(), 'mains-perf-'));
const port = 9351;
const browser = spawn(executable, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new', '--enable-unsafe-webgpu',
  '--ignore-gpu-blocklist', '--no-first-run', '--no-default-browser-check', '--window-size=1366,800', 'about:blank'], { stdio: 'ignore', windowsHide: true });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
try {
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await delay(200); }
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => { const m = JSON.parse(event.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const until = async (expression, ms = 30000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (await js(expression).catch(() => false)) return; await delay(250); }
    throw new Error('délai dépassé : ' + expression);
  };

  await send('Runtime.enable');
  await send('Page.navigate', { url });
  await until('!!(window.app && app.render && app.render.lab && app.labHud && app.labHud.build && document.querySelector(".backend-badge"))');
  await delay(3000);
  await js(`[...document.querySelectorAll('button')].find((b) => /Commencer|Start/.test(b.textContent))?.click()`);
  await delay(800);
  // Steve devant l'étagère des câbles, regard vers la salle.
  await js(`(() => { const L = app.render.lab; let it = null; app.render.scene.traverse((o) => { if (!it && o.userData && o.userData.kind === 'cable') it = o; });
    const p = it.getWorldPosition(new (L.position.constructor)()); const b = L.bounds; const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const d = Math.hypot(cx - p.x, cz - p.z); L.teleport(p.x + (cx - p.x) / d * 0.9, p.z + (cz - p.z) / d * 0.9, [p.x + (cx - p.x) / d * 3, 1, p.z + (cz - p.z) / d * 3]); })()`);
  await delay(800);

  const measure = (label) => js(`(async () => {
    const H = app.render.lab.hands; const R = app.render.renderer; const body = app.render.scene.getObjectByName('corps');
    const update = H.update; let time = 0; let frames = 0;
    H.update = function (...args) { const t = performance.now(); const r = update.apply(this, args); time += performance.now() - t; frames++; return r; };
    const calls = [];
    for (let i = 0; i < 240; i++) { await new Promise((r) => requestAnimationFrame(r)); calls.push(R.info.render.drawCalls); }
    H.update = update;
    let meshes = 0;
    body.traverse((o) => { if (!o.isMesh) return; for (let p = o; p; p = p.parent) if (!p.visible) return; meshes++; });
    calls.sort((a, b) => a - b);
    return { label: ${JSON.stringify(label)}, updateMs: +(time / Math.max(1, frames)).toFixed(3), drawCalls: calls[calls.length >> 1], handMeshes: meshes };
  })()`);

  const rows = [];
  rows.push(await measure('mains vides'));
  await js(`app.labHud.build.takeCableInHand('cat6')`); await delay(1500);
  rows.push(await measure('câble en main'));
  await js(`app.labHud.build.release(); app.labHud.build.takeNew('router', 'rt-2g')`); await delay(2500);
  rows.push(await measure('routeur en main'));
  await js(`app.labHud.build.release(); app.render.lab.toggleMode()`); await delay(1500);
  rows.push(await measure('survol (mains cachées)'));

  let over = false;
  console.log('Situation                 calcul des mains   appels de dessin   maillages des mains');
  for (const row of rows) {
    const bad = row.updateMs > BUDGET.updateMs || row.handMeshes > BUDGET.handMeshes;
    over = over || bad;
    console.log(`${row.label.padEnd(26)}${(row.updateMs.toFixed(2) + ' ms').padStart(10)}${String(row.drawCalls).padStart(17)}${String(row.handMeshes).padStart(20)}${bad ? '   ← au-delà du budget' : ''}`);
  }
  console.log(`Budget : ${BUDGET.updateMs} ms de calcul, ${BUDGET.handMeshes} maillages visibles au plus.`);
  process.exitCode = over ? 1 : 0;
} finally {
  if (ws) ws.close();
  browser.kill();
  server.close();
  await delay(300);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
