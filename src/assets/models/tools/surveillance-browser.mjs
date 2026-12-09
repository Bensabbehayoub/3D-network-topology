// Vérification opt-in sur Chrome/Edge local. npm start doit servir l'application.
// node src/assets/models/tools/surveillance-browser.mjs
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, access, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve, sep, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = resolve(fileURLToPath(new URL('../../../../', import.meta.url)), 'docs/captures/surveillance');
await mkdir(output, { recursive: true });
let productionServer = null;
let startUrl = process.env.CCTV_URL || 'http://localhost:8080/?quality=low';
if (process.argv.includes('--production')) {
  const site = resolve(fileURLToPath(new URL('../../../../dist/', import.meta.url)));
  const prefix = '/review/';
  const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary' };
  productionServer = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (!path.startsWith(prefix)) throw new Error('outside prefix');
      const file = resolve(site, path.slice(prefix.length) || 'index.html');
      if (!file.startsWith(site + sep)) throw new Error('outside site');
      response.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' });
      response.end(await readFile(file));
    } catch { response.writeHead(404); response.end('Not found'); }
  });
  await new Promise((r) => productionServer.listen(0, r));
  startUrl = `http://localhost:${productionServer.address().port}${prefix}?quality=low`;
}
const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
let executable;
for (const candidate of candidates) { try { await access(candidate); executable = candidate; break; } catch { /* suivant */ } }
if (!executable) throw new Error('Set CHROME_PATH to a WebGPU-capable Chromium browser');
const profile = await mkdtemp(join(tmpdir(), 'cctv-browser-'));
const port = 9347;
const browser = spawn(executable, [`--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--headless=new',
  '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', 'about:blank'],
{ stdio: 'ignore', windowsHide: true });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function endpoint(path, options) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}${path}`, options); if (r.ok) return r.json(); } catch { /* démarrage */ }
    await delay(100);
  }
  throw new Error('DevTools unavailable');
}
let socket; let sequence = 0; const waiting = new Map(); const events = [];
try {
  const page = await endpoint('/json/new?about:blank', { method: 'PUT' });
  socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, reject) => { socket.onopen = r; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { waiting.get(message.id)?.(message); waiting.delete(message.id); } else events.push(message);
  };
  const send = (method, params = {}) => new Promise((r, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`Timeout: ${method}`)); }, 60000);
    waiting.set(id, (data) => { clearTimeout(timer); data.error ? reject(new Error(data.error.message)) : r(data.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const shot = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(output, `${name}.png`), Buffer.from(data, 'base64'));
  };
  const report = { browser: executable, url: startUrl, production: !!productionServer, checks: {} };
  const check = (name, passed, details = null) => {
    report.checks[name] = { passed, details };
    console.log(name, JSON.stringify(report.checks[name]));
    if (!passed) throw new Error(`Browser check failed: ${name}`);
  };
  const choose = (id) => evaluate(`(()=>{const p=document.querySelector('.cctv-picker');p.value=${JSON.stringify(id)};p.dispatchEvent(new Event('change'))})()`);
  const waitOnline = async (id) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(`app.render.surveillance.registry.get(${JSON.stringify(id)}).status==='online'`)) return;
      await delay(100);
    }
    throw new Error(`No live frame: ${id}`);
  };
  const key = async (code, keyValue = code) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyValue });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyValue });
  };
  const measureFrames = () => evaluate(`new Promise(resolve=>{const durations=[];let last=performance.now();function tick(now){durations.push(now-last);last=now;if(durations.length<90)requestAnimationFrame(tick);else {durations.shift();durations.sort((a,b)=>a-b);resolve({frames:durations.length,meanMs:durations.reduce((a,b)=>a+b,0)/durations.length,p95Ms:durations[Math.floor(durations.length*.95)]})}}requestAnimationFrame(tick)})`);
  const measureFeeds = () => evaluate(`new Promise(resolve=>{const before=app.render.surveillance.stats,start=performance.now();setTimeout(()=>{const after=app.render.surveillance.stats,seconds=(performance.now()-start)/1000,n=after.renders-before.renders;resolve({seconds,captures:n,totalCapturesPerSecond:n/seconds,averagePerActiveCamera:n/seconds/Math.max(after.active,1),captureCpuMs:(after.cpuMs-before.cpuMs)/Math.max(n,1),active:after.active,targets:after.targets,estimatedBytes:after.estimatedBytes,dimensions:after.dimensions})},2000)})`);
  await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: startUrl });
  for (let i = 0; i < 150; i++) { if (await evaluate('!!window.app?.sim?.scenario')) break; await delay(200); }
  const startup = await evaluate(`({ready:!!window.app?.render?.surveillance, backend:window.app?.render?.backend, fatal:document.querySelector('.fatal-error')?.textContent, error:document.querySelector('.scene-error')?.textContent})`);
  console.log('startup', JSON.stringify(startup));
  report.startup = startup;
  if (!startup.ready) { await shot('startup-error'); throw new Error('WebGPU surveillance did not initialize'); }
  await evaluate(`document.querySelector('#lab-start')?.click()`);
  const station = await evaluate(`(()=>{const a=window.app,s=a.render.surveillance.station.root,p=s.position;a.render.lab.teleport(p.x,p.z-1.7,[p.x,p.y+.09,p.z]);return {position:a.render.lab.position.toArray(),station:p.toArray()}})()`);
  await delay(150); await shot('station');
  console.log('station', JSON.stringify(station));
  await key('KeyF', 'f');
  const opened = await evaluate(`app.surveillance.isOpen`);
  check('contextual-F', opened);
  const unbuilt = await evaluate(`!app.render.lab.equipmentRoom?.built.servers`);
  await choose('CAM-09'); await waitOnline('CAM-09');
  check('remote-room-first-view', await evaluate(`app.render.lab.equipmentRoom.built.servers && app.render.lab.equipmentRoom.currentRoom===null`), { unbuiltBeforeSelection: unbuilt });
  await evaluate(`document.querySelector('.cctv-toolbar button:last-child').click()`);
  // Revenir à la première page du grid.
  await evaluate(`document.querySelector('.cctv-toolbar button').click();document.querySelector('.cctv-toolbar button').click()`);
  await delay(4500); await shot('grid');
  console.log('grid', JSON.stringify(await evaluate(`({stats:app.render.surveillance.stats,status:app.render.surveillance.registry.list().map(e=>({id:e.id,status:e.status,error:e.error})),tiles:[...document.querySelectorAll('.cctv-viewport')].map(e=>({w:e.clientWidth,h:e.clientHeight}))})`)));
  check('four-live-feeds', await evaluate(`app.render.surveillance.feeds.activeIds.length===4 && app.render.surveillance.feeds.activeIds.every(id=>!!app.render.surveillance.feeds.texture(id))`));
  report.lowGridFrames = await measureFrames();
  report.lowGridFeeds = await measureFeeds();
  await evaluate(`(()=>{const p=document.querySelector('.cctv-picker');p.value='CAM-09';p.dispatchEvent(new Event('change'))})()`);
  await delay(3500); await shot('server-single');
  console.log('single', JSON.stringify(await evaluate(`({stats:app.render.surveillance.stats,status:app.render.surveillance.registry.get('CAM-09').status,player:app.render.lab.position.toArray()})`)));
  const dynamic = await evaluate(`(()=>{const a=app.render.lab.equipmentRoom,plan=a.plans.servers,rack=plan.racks[0],item=rack.items.find(i=>i.id.startsWith('dell-'));window.__cctvOriginalModel=app.render.surveillance.registry.get('CAM-09').model;window.__cctvOriginalPlan=plan;return {item:item?.id,taken:item? a.take({kind:'equipment',id:item.id,room:'servers',where:rack.id,rack:rack.id,u:item.u}):false}})()`);
  await waitOnline('CAM-09'); await delay(500); await shot('server-modified');
  check('equipment-change-live', dynamic.taken && await evaluate(`app.render.lab.equipmentRoom.plans.servers!==window.__cctvOriginalPlan && app.render.surveillance.registry.get('CAM-09').model!==window.__cctvOriginalModel && app.render.surveillance.feeds.texture('CAM-09')!==null`), dynamic);
  await evaluate(`app.render.lab.equipmentRoom.putBack()`); await waitOnline('CAM-09');
  await evaluate(`app.render.surveillance.setCameraOnline('CAM-09',false)`); await delay(300);
  const offlineCount = await evaluate(`app.render.surveillance.stats.renders`); await delay(600);
  check('signal-loss-skips-render', await evaluate(`app.render.surveillance.stats.renders===${offlineCount} && app.render.surveillance.feeds.texture('CAM-09')===null`)); await shot('signal-loss');
  await evaluate(`app.render.surveillance.setCameraOnline('CAM-09',true)`); await waitOnline('CAM-09');
  await evaluate(`import('./scripts/ui/i18n.mjs').then(m=>m.setLang('en'));app.render.setQuality('high')`);
  await delay(1800); await shot('server-high-english');
  check('english-and-high-quality', await evaluate(`document.querySelector('#cctv-title').textContent==='Surveillance' && app.render.surveillance.stats.dimensions[0][0]===960`));
  report.highSingleFrames = await measureFrames();
  report.highSingleFeeds = await measureFeeds();
  await evaluate(`document.querySelector('.cctv-toolbar button:last-child').click()`); await delay(900);
  check('high-grid-resolution', await evaluate(`app.render.surveillance.feeds.activeIds.length===4 && app.render.surveillance.stats.dimensions.every(d=>d[0]===480 && d[1]===270)`));
  report.highGridFrames = await measureFrames(); report.highGridFeeds = await measureFeeds(); await shot('grid-high');
  for (let i = 1; i <= 13; i++) {
    const id = `CAM-${String(i).padStart(2, '0')}`; await choose(id); await waitOnline(id);
    if ([5, 6, 7, 8, 11, 12, 13].includes(i)) { await delay(550); await shot(`view-${id}`); }
  }
  check('all-thirteen-live', await evaluate(`app.render.surveillance.registry.list().every(e=>e.lastFrameAt!==null && e.online)`));
  await evaluate(`document.querySelector('.cctv-toolbar button:last-child').click()`); await delay(500); await shot('final-page');
  check('last-page-one-tile', await evaluate(`document.querySelectorAll('.cctv-viewport').length===1 && app.render.surveillance.feeds.activeIds[0]==='CAM-13'`));
  await key('ArrowLeft', 'ArrowLeft'); await delay(800);
  check('keyboard-page-navigation', await evaluate(`app.render.surveillance.feeds.activeIds[0]==='CAM-09'`));
  await key('Tab', 'Tab');
  check('focus-contained', await evaluate(`document.querySelector('.cctv-panel').contains(document.activeElement)`));
  await key('Escape', 'Escape');
  check('escape-closes', await evaluate(`!app.surveillance.isOpen && !app.render.lab.inputPaused`));
  report.closedFrames = await measureFrames();
  report.closedFeeds = await measureFeeds();
  await key('KeyF', 'f');
  await evaluate(`app.render.bridgePresenting=true`); await delay(200);
  check('XR-guard-suspends', await evaluate(`!app.surveillance.isOpen && app.render.surveillance.stats.active===0`));
  await evaluate(`app.render.bridgePresenting=false`);
  const cycles = [];
  for (let i = 0; i < 5; i++) {
    await key('KeyF', 'f'); await delay(600); await evaluate(`app.surveillance.close({restorePointer:false})`); await delay(150);
    cycles.push(await evaluate(`({targets:app.render.surveillance.stats.targets,textures:app.render.renderer.info.memory.textures})`));
  }
  check('repeat-close-releases-targets', cycles.every((e) => e.targets === 0), cycles);
  await evaluate(`app.surveillance.close({restorePointer:false})`); await delay(600);
  console.log('closed', JSON.stringify(await evaluate(`({stats:app.render.surveillance.stats,paused:app.render.lab.inputPaused,player:app.render.lab.position.toArray()})`)));
  const preserved = await evaluate(`({position:app.render.lab.position.toArray(),paused:app.render.lab.inputPaused})`);
  check('player-position-preserved', JSON.stringify(preserved.position) === JSON.stringify(station.position) && !preserved.paused, preserved);
  const closedCount = await evaluate(`app.render.surveillance.stats.renders`); await delay(300);
  check('closed-zero-renders', await evaluate(`app.render.surveillance.stats.renders===${closedCount}`));
  await key('KeyF', 'f'); await evaluate(`app.render.lab.exit()`);
  check('classic-mode-restores-controls', await evaluate(`!app.surveillance.isOpen && app.render.controls.enabled && !app.render.lab.inputPaused`));
  await evaluate(`app.render.lab.enter();document.querySelector('#lab-start')?.click()`); await delay(250);
  // Gros plans : la caméra du joueur peut être placée en survol sans toucher aux équipements.
  async function cameraPortrait(id, name) {
    await evaluate(`(()=>{const r=app.render,e=r.surveillance.registry.get(${JSON.stringify(id)}),m=e.model,p=m.opticalPose(),c=m.root.getWorldPosition(p.position.clone());r.lab.setMode('overview');r.controls.enabled=false;r.manualCamera=true;r.camera.position.copy(p.position).addScaledVector(p.forward,.43).addScaledVector(p.up,.08);r.camera.lookAt(c);r.camera.fov=38;r.camera.updateProjectionMatrix()})()`);
    await delay(600); await shot(name);
  }
  await cameraPortrait('CAM-01', 'camera-close');
  await evaluate(`app.render.lab.setMode('walk');app.render.camera.fov=50;app.render.camera.updateProjectionMatrix()`);
  const inventory = [];
  for (const id of ['routers','switches','firewalls','wireless','internet','furniture','cables','servers','power','endpoints']) {
    await evaluate(`app.render.lab.goToRoom(${JSON.stringify(id)})`); await delay(180);
    inventory.push(await evaluate(`(()=>{const r=app.render,e=r.surveillance.registry.byRoom(${JSON.stringify(id)})[0],g=r.lab.equipmentRoom.built[${JSON.stringify(id)}].group;return {id:e.id,room:e.roomId,models:g.children.filter(o=>o.userData.cameraId===e.id).length}})()`));
  }
  check('one-physical-camera-each-room', inventory.every((e) => e.models === 1), inventory);
  await evaluate(`app.render.lab.goToRoom('servers')`); await delay(200);
  await cameraPortrait('CAM-09', 'room-camera-close');
  await evaluate(`app.render.lab.setMode('walk');app.render.camera.fov=50;app.render.camera.updateProjectionMatrix()`);
  await cameraPortrait('CAM-12', 'corridor-entrance-camera');
  await cameraPortrait('CAM-13', 'corridor-end-camera');
  await evaluate(`app.render.lab.setMode('walk');app.render.lab.leaveEquipmentRoom();app.render.camera.fov=50;app.render.camera.updateProjectionMatrix()`);
  await delay(400); await shot('laboratory');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w' });
  const beforeMove = await evaluate(`app.render.lab.position.toArray()`); await delay(250);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w' });
  const afterMove = await evaluate(`app.render.lab.position.toArray()`);
  check('movement-resumes', JSON.stringify(beforeMove) !== JSON.stringify(afterMove));
  const gestures = await evaluate(`(()=>{const b=app.labHud.build;b.takeCableInHand('cat6');const held=!!b.held;b.release();return held&&!b.held})()`);
  check('equipment-controls-resume', gestures);
  const inventoryPositions = await evaluate(`app.render.surveillance.registry.list().map(e=>({id:e.id,roomId:e.roomId,name:e.name,position:e.position,target:e.target,fov:e.fov,optical:e.model.opticalPose().position.toArray()}))`);
  report.inventory = inventoryPositions;
  await evaluate(`navigator.serviceWorker.ready.then(()=>true)`); await delay(1500);
  await send('Network.enable'); await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.reload');
  for (let i = 0; i < 100; i++) { if (await evaluate(`!!window.app?.sim?.scenario && !!window.app?.render?.surveillance`)) break; await delay(200); }
  check('offline-reload', await evaluate(`!!window.app?.sim?.scenario && !!window.app?.render?.surveillance`));
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const errors = events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(e.params.type)) || (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params.entry.level)));
  await writeFile(join(output, 'browser-events.json'), JSON.stringify(errors, null, 2));
  console.log('errors', JSON.stringify(errors.map((e) => e.params)));
  console.log('screenshots', output);
  report.browserWarnings = errors; report.realXR = 'Unavailable: no headset/emulator in this browser session';
  report.environment = await evaluate(`({userAgent:navigator.userAgent,adapter:app.render.renderer.backend.device?.adapterInfo?{vendor:app.render.renderer.backend.device.adapterInfo.vendor,architecture:app.render.renderer.backend.device.adapterInfo.architecture,device:app.render.renderer.backend.device.adapterInfo.device,description:app.render.renderer.backend.device.adapterInfo.description}:null})`);
  await writeFile(join(output, 'verification.json'), JSON.stringify(report, null, 2));
  if (!opened || errors.some((e) => e.method === 'Runtime.exceptionThrown' || (e.params.entry?.level === 'error') || e.params.type === 'error')) process.exitCode = 1;
} finally {
  socket?.close(); browser.kill();
  productionServer?.close();
  // Effacement limité au profil temporaire créé par CETTE exécution, jamais au profil de l'utilisateur.
  const checkedProfile = resolve(profile);
  if (checkedProfile.startsWith(resolve(tmpdir()) + sep) && basename(checkedProfile).startsWith('cctv-browser-')) {
    await delay(300); await rm(checkedProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }).catch(() => {});
  }
}
