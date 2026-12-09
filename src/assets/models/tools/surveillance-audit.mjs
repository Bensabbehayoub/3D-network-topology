// Independent audit harness. No dependencies, no writes to the original CCTV evidence.
// node src/assets/models/tools/surveillance-audit.mjs --initial
// node src/assets/models/tools/surveillance-audit.mjs --final (includes five-minute soak)
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, copyFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { resolve, join, sep, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../../', import.meta.url));
const initial = process.argv.includes('--initial');
const verifyOnly = process.argv.includes('--verify-only');
const phase = verifyOnly ? 'verification' : initial ? 'initial' : 'final';
const out = join(repo, 'docs/captures/surveillance-audit', phase); await mkdir(out, { recursive: true });
const baselineRoot = resolve(repo, '../3D-network-topology-audit-baseline/src');
const currentRoot = join(repo, process.argv.includes('--production') ? 'dist' : 'src');
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { phase, started: new Date().toISOString(), scenarios: {}, probes: {}, samples: [], errors: [] };
report.source = { head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
  branch: execFileSync('git', ['branch', '--show-current'], { cwd: repo, encoding: 'utf8' }).trim(),
  precache: await readFile(join(currentRoot, 'precache-manifest.mjs'), 'utf8') };
async function save() { await writeFile(join(out, 'audit.json'), JSON.stringify(report, null, 2)); }
if (initial) {
  const names = execFileSync('git', ['ls-files', '-m', '-o', '--exclude-standard'], { cwd: repo, encoding: 'utf8' }).trim().split(/\r?\n/);
  const backup = await mkdtemp(join(tmpdir(), 'cctv-audit-input-')); const manifest = [];
  for (const name of names) {
    if (name.includes('surveillance-audit')) continue;
    const bytes = await readFile(join(repo, name)); const dest = join(backup, name); await mkdir(dirname(dest), { recursive: true }); await copyFile(join(repo, name), dest);
    manifest.push({ name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  report.preservedInput = { backup, manifest };
  await writeFile(join(out, 'input.patch'), execFileSync('git', ['diff'], { cwd: repo, encoding: 'utf8' }));
}
const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
async function serve(root) {
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (!pathname.startsWith('/audit/')) throw new Error('prefix');
      const file = resolve(root, pathname.slice(7) || 'index.html'); if (!file.startsWith(resolve(root) + sep)) throw new Error('path');
      const bytes = await readFile(file); response.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream' }); response.end(bytes);
    } catch { response.writeHead(404); response.end('Not found'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, url: `http://127.0.0.1:${server.address().port}/audit/?quality=high` };
}
const base = await serve(baselineRoot); const current = await serve(currentRoot);
const profile = await mkdtemp(join(tmpdir(), 'cctv-audit-browser-'));
const debug = 9358;
const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  [`--remote-debugging-port=${debug}`, `--user-data-dir=${profile}`, '--headless=new', '--enable-unsafe-webgpu', '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', 'about:blank'],
  { windowsHide: true, stdio: 'ignore' });
let socket; let sequence = 0; const pending = new Map(); let send;
try {
  let page;
  for (let i = 0; i < 100; i++) { try { page = await fetch(`http://127.0.0.1:${debug}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()); break; } catch { await delay(100); } }
  socket = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, reject) => { socket.onopen = r; socket.onerror = reject; });
  socket.onmessage = ({ data }) => {
    const value = JSON.parse(data);
    if (value.id) { pending.get(value.id)?.(value); pending.delete(value.id); }
    else if (value.method === 'Runtime.exceptionThrown' || (value.method === 'Runtime.consoleAPICalled' && ['error', 'warn'].includes(value.params.type)) || (value.method === 'Log.entryAdded' && ['error', 'warning'].includes(value.params.entry.level))) report.errors.push(value);
  };
  send = (method, params = {}) => new Promise((r, reject) => {
    const id = ++sequence; const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 45000);
    pending.set(id, (value) => { clearTimeout(timer); value.error ? reject(new Error(value.error.message)) : r(value.result); }); socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const value = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text);
    return value.result.value;
  };
  const snapshot = () => evaluate(`(()=>{const r=app.render,s=r.surveillance;return {time:performance.now(),heap:performance.memory?.usedJSHeapSize,rendererMemory:{...r.renderer.info.memory},stats:s?.stats||null,rooms:Object.keys(r.lab.equipmentRoom?.built||{}).length,position:r.lab.position.toArray(),quaternion:r.camera.quaternion.toArray(),currentRoom:r.lab.equipmentRoom?.currentRoom?.id||null,paused:r.lab.inputPaused,controls:r.controls.enabled}})()`);
  const gcSnapshot = async () => {
    await send('HeapProfiler.collectGarbage'); const heap = await send('Runtime.getHeapUsage');
    return { ...await snapshot(), heap: heap.usedSize, heapDetail: heap };
  };
  async function gpuMemory() {
    try { return execFileSync('nvidia-smi', ['--query-gpu=name,memory.total,memory.used,utilization.gpu', '--format=csv,noheader,nounits'], { encoding: 'utf8', windowsHide: true }).trim(); }
    catch { return null; }
  }
  async function processGpuMemory() {
    if (!report.gpuProcessId) return null;
    try {
      const script = `Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | Where-Object { $_.Name -like 'pid_${report.gpuProcessId}_*' } | Select-Object Name,DedicatedUsage,SharedUsage,TotalCommitted | ConvertTo-Json -Compress`;
      const rows = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim() || '[]');
      const entries = Array.isArray(rows) ? rows : [rows];
      return { dedicatedBytes: entries.reduce((s, e) => s + e.DedicatedUsage, 0), sharedBytes: entries.reduce((s, e) => s + e.SharedUsage, 0), entries };
    } catch { return null; }
  }
  const shot = async (name) => { const value = await send('Page.captureScreenshot', { format: 'png' }); await writeFile(join(out, `${name}.png`), Buffer.from(value.data, 'base64')); };
  async function navigate(url) {
    await send('Page.navigate', { url });
    for (let i = 0; i < 200; i++) { if (await evaluate('!!window.app?.sim?.scenario && !!app.render.lab')) break; await delay(100); }
    await evaluate(`document.querySelector('#lab-start')?.click()`); await delay(3300);
    await evaluate(`(()=>{const l=app.render.lab,b=l.bounds;l.teleport(b.minX+1.15,b.maxZ-1.705,[b.minX+1.15,1.72,b.maxZ-.005])})()`); await delay(400);
  }
  const choose = (id) => evaluate(`(()=>{const s=document.querySelector('.cctv-picker');s.value=${JSON.stringify(id)};s.dispatchEvent(new Event('change'))})()`);
  async function ready() {
    for (let i = 0; i < 150; i++) { if (await evaluate(`app.render.surveillance.feeds.activeIds.every(id=>!!app.render.surveillance.feeds.texture(id))`)) return; await delay(100); }
    throw new Error('Active feed did not become ready');
  }
  async function open() { const opened = await evaluate('app.surveillance.open()'); if (!opened) throw new Error('Station open failed'); await ready(); }
  async function beginMeasure() {
    await evaluate(`(()=>{const start=performance.now();window.__audit={intervals:[],cpu:[],last:start,started:start};const r=app.render;const original=r.runFrame;r.runFrame=function(...args){const start=performance.now();__audit.intervals.push(start-__audit.last);__audit.last=start;const result=original.apply(this,args);__audit.cpu.push(performance.now()-start);return result};__audit.stop=()=>r.runFrame=original})()`);
  }
  async function endMeasure() {
    return evaluate(`(()=>{const a=__audit;a.stop();const raw=a.intervals,sorted=[...raw].sort((x,y)=>x-y),slow=sorted.slice(-Math.max(1,Math.ceil(sorted.length*.01))),sum=raw.reduce((x,y)=>x+y,0),elapsed=performance.now()-a.started;delete window.__audit;return {frames:raw.length,seconds:elapsed/1000,averageFPS:raw.length*1000/elapsed,onePercentLowFPS:1000/(slow.reduce((x,y)=>x+y,0)/slow.length),averageFrameMs:sum/raw.length,p95Ms:sorted[Math.ceil(sorted.length*.95)-1],p99Ms:sorted[Math.ceil(sorted.length*.99)-1],averageCpuFrameMs:a.cpu.reduce((x,y)=>x+y,0)/a.cpu.length,rawFrameIntervalsMs:raw}})()`);
  }
  async function measure(name, ms = 10000, operation = null) {
    const before = await gcSnapshot(); const gpuBefore = await gpuMemory(); const gpuProcessBefore = await processGpuMemory(); await beginMeasure();
    if (operation) await operation(); else await delay(ms);
    const timings = await endMeasure(); const after = await gcSnapshot(); const gpuAfter = await gpuMemory(); const gpuProcessAfter = await processGpuMemory();
    const captures = (after.stats?.renders || 0) - (before.stats?.renders || 0);
    const captureCounterWindowSeconds = (after.time - before.time) / 1000;
    report.scenarios[name] = { before, after, ...timings, captures, captureCounterWindowSeconds, capturesPerSecond: captures / captureCounterWindowSeconds, gpuBefore, gpuAfter, gpuProcessBefore, gpuProcessAfter };
    console.log(name, JSON.stringify({ ...timings, rawFrameIntervalsMs: undefined, captures, heapGrowth: after.heap - before.heap, targets: after.stats?.targets })); await save();
  }
  await send('Runtime.enable'); await send('Log.enable'); await send('Performance.enable'); await send('HeapProfiler.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  // SystemInfo is a browser-target command, use its own websocket.
  const version = await fetch(`http://127.0.0.1:${debug}/json/version`).then((r) => r.json());
  const browserSocket = new WebSocket(version.webSocketDebuggerUrl); await new Promise((r) => { browserSocket.onopen = r; });
  report.systemInfo = await new Promise((r) => { browserSocket.onmessage = ({ data }) => { const v = JSON.parse(data); if (v.id === 1) r(v.result || v.error); }; browserSocket.send(JSON.stringify({ id: 1, method: 'SystemInfo.getInfo' })); });
  report.processInfo = await new Promise((r) => { browserSocket.onmessage = ({ data }) => { const v = JSON.parse(data); if (v.id === 2) r(v.result || v.error); }; browserSocket.send(JSON.stringify({ id: 2, method: 'SystemInfo.getProcessInfo' })); });
  report.gpuProcessId = report.processInfo.processInfo?.find((p) => p.type.toLowerCase() === 'gpu')?.id; browserSocket.close();
  report.gpuGlobalBefore = await gpuMemory();
  if (!verifyOnly) {
  await navigate(base.url); report.baseline = { url: base.url, snapshot: await snapshot() }; await measure('A-original-no-CCTV');
  await navigate(current.url); report.renderAdapter = await evaluate(`(()=>{const r=app.render.renderer,i=r.backend.device.adapterInfo;return {backend:r.backend.isWebGPUBackend,adapter:{vendor:i.vendor,architecture:i.architecture,device:i.device,description:i.description,isFallbackAdapter:i.isFallbackAdapter},userAgent:navigator.userAgent}})()`);
  await measure('B-installed-closed'); await shot('station');
  await open();
  report.probes.mainSceneDrawsWhileCovered = await evaluate(`new Promise(resolve=>{const r=app.render,original=r.renderer.render;let main=0;r.renderer.render=function(scene,camera){if(scene===r.scene&&camera===r.camera)main++;return original.apply(this,arguments)};setTimeout(()=>{r.renderer.render=original;resolve(main)},500)})`);
  await measure('C-four-feeds'); await shot('dashboard');
  await choose('CAM-09'); await ready(); await measure('D-individual'); await shot('individual');
  await measure('E-thirteen-switches', 0, async () => { for (let i = 1; i <= 13; i++) { await choose(`CAM-${String(i).padStart(2, '0')}`); await ready(); await delay(150); } });
  if (!initial) await measure('E-warm-thirteen-switches', 0, async () => { for (let i = 1; i <= 13; i++) { await choose(`CAM-${String(i).padStart(2, '0')}`); await ready(); await delay(150); } });
  await evaluate('app.surveillance.close({restorePointer:false})');
  await measure('F-fifty-open-close', 0, async () => {
    const cycles = [];
    for (let i = 0; i < 50; i++) { await open(); await delay(80); await evaluate('app.surveillance.close({restorePointer:false})'); if (i % 10 === 9) { cycles.push(await gcSnapshot()); console.log(`cycle ${i + 1}/50`); } }
    report.cycles = cycles;
  });
  // Focus must remain in the dialog when rebuilding it after a selection.
  await open();
  report.probes.focusBefore = await evaluate(`(()=>{const p=document.querySelector('.cctv-picker');p.focus();return document.activeElement===p})()`);
  await choose('CAM-09'); await ready(); report.probes.focusAfterSelection = await evaluate(`document.querySelector('.cctv-panel').contains(document.activeElement)`);
  await evaluate('app.surveillance.close({restorePointer:false})');
  // A touch/ray selection may differ from the centre crosshair target.
  report.probes.touchStation = await evaluate(`(()=>{app.render.lab.teleport(app.render.lab.bounds.minX+1.15,app.render.lab.bounds.maxZ-1.705,0);app.labHud.act('select',{kind:'surveillance',distance:1.7});return app.surveillance.isOpen})()`);
  await evaluate('app.surveillance.close({restorePointer:false})');
  await evaluate(`(()=>{const l=app.render.lab,b=l.bounds;l.teleport(b.minX+1.15,b.maxZ-1.705,[b.minX+1.15,1.72,b.maxZ-.005])})()`); await delay(200);
  if (!initial) {
    await open();
    await measure('G-five-minute-grid', 0, async () => {
      for (let i = 0; i < 30; i++) { await delay(10000); report.samples.push({ nominalSeconds: (i + 1) * 10, snapshot: await snapshot(), gpuGlobal: i % 3 === 2 ? await gpuMemory() : null }); await save(); console.log(`sustained ${(i + 1) * 10}/300 seconds`); }
    });
    await shot('sustained-dashboard'); await evaluate('app.surveillance.close({restorePointer:false})');
  }
  } else {
    await navigate(current.url);
    const check = (name, value) => { report.probes[name] = value; console.log(name, JSON.stringify(value)); };
    await evaluate(`import('./scripts/three/three.webgpu.mjs').then(m=>{window.__THREE=m;return true})`);
    const key = async (code, value = code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: value }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: value }); };
    await shot('monitoring-station'); await open(); await choose('CAM-09'); await ready();
    check('real-renderer-state', await evaluate(`(async()=>{
      const {withRendererState}=await import('./scripts/render/surveillance/renderScope.mjs'),T=__THREE,r=app.render.renderer,s=app.render.surveillance,l=app.render.lab;
      const state=()=>JSON.stringify({target:r.getRenderTarget()?.uuid,face:r.getActiveCubeFace(),mip:r.getActiveMipmapLevel(),viewport:r.getViewport(new T.Vector4()).toArray(),scissor:r.getScissor(new T.Vector4()).toArray(),test:r.getScissorTest(),color:r.getClearColor(new T.Color()).getHex(),alpha:r.getClearAlpha(),clear:[r.autoClear,r.autoClearColor,r.autoClearDepth,r.autoClearStencil],tone:r.toneMapping,exposure:r.toneMappingExposure,space:r.outputColorSpace,shadow:r.shadowMap.enabled});
      const visibility=()=>{const v=[];app.render.scene.traverse(o=>v.push([o.uuid,o.visible]));return JSON.stringify(v)};
      const player=()=>JSON.stringify([l.position.toArray(),app.render.camera.quaternion.toArray(),l.equipmentRoom.currentRoom?.id,l.equipmentRoom.pickables.map(o=>o.uuid),l.equipmentRoom.worldRects(),JSON.stringify(app.sim.scenario),JSON.stringify(l.equipmentRoom.plans)]);
      const shadows=()=>{const v=[];app.render.scene.traverse(o=>{if(o.shadow)v.push([o.uuid,o.castShadow,o.shadow.autoUpdate,o.shadow.needsUpdate,o.shadow.matrix.elements])});return JSON.stringify(v)};
      const target=new T.RenderTarget(96,54);let success,error,visibilitySuccess,visibilityError,playerPreserved,shadowPreserved,successCaptures,errorCaptures;
      withRendererState(r,()=>{
        r.setRenderTarget(target);r.setViewport(3,4,96,54);r.setScissor(5,6,80,40);r.setScissorTest(true);r.setClearColor(0x123456,.7);
        const before=state(),v=visibility(),p=player(),sh=shadows(),captures=s.stats.renders,failures=s.stats.failures;s.feeds.tick(performance.now()+1000,{quality:'high'});
        successCaptures=s.stats.renders-captures;
        success=before===state();visibilitySuccess=v===visibility();playerPreserved=p===player();shadowPreserved=sh===shadows();
        const draw=r.render;r.render=()=>{throw new Error('Controlled audit render failure')};
        try{s.feeds.tick(performance.now()+2000,{quality:'high'});error=before===state();visibilityError=v===visibility();errorCaptures=s.stats.failures-failures}finally{r.render=draw}
      });target.dispose();s.setCameraOnline('CAM-09',true);s.feeds.select(['CAM-09'],'single');
      return {success,error,visibilitySuccess,visibilityError,playerPreserved,shadowPreserved,successCaptures,errorCaptures};
    })()`));
    await ready();
    check('equipment-persists', await evaluate(`(()=>{const a=app.render.lab.equipmentRoom,p=a.plans.servers,r=p.racks[0],i=r.items.find(i=>i.id.startsWith('dell-'));window.__auditOriginalPlan=p;return a.take({kind:'equipment',id:i.id,room:'servers',where:r.id,rack:r.id,u:i.u}) && a.plans.servers!==p})()`));
    await ready(); await delay(400); await shot('modified-equipment');
    await evaluate(`app.render.lab.equipmentRoom.putBack()`); await ready();
    check('equipment-restored', await evaluate('app.render.lab.equipmentRoom.plans.servers===window.__auditOriginalPlan'));
    await evaluate(`(()=>{const p=document.querySelector('.cctv-picker');p.focus()})()`);await choose('CAM-05');await ready();
    check('focus-after-camera-change', await evaluate(`document.activeElement===document.querySelector('.cctv-picker')`));
    const before = await snapshot();
    await key('KeyW','w'); await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:800,y:400}); await delay(200);
    const after = await snapshot();check('modal-player-still',JSON.stringify(before.position)===JSON.stringify(after.position)&&JSON.stringify(before.quaternion)===JSON.stringify(after.quaternion));
    await choose('CAM-09');await ready();await delay(300);await shot('individual-server');
    await key('Escape','Escape');await ready();await delay(300);await shot('four-camera-dashboard');
    await key('Escape','Escape');
    await send('Page.bringToFront');
    await evaluate(`(()=>{window.__pointerErrors=[];const c=app.render.domElement,request=c.requestPointerLock;c.requestPointerLock=function(...args){return request.apply(this,args).catch(e=>{__pointerErrors.push({name:e.name,message:e.message});throw e})}})()`);
    const rect=await evaluate(`(()=>{const b=app.render.domElement.getBoundingClientRect();return{x:b.x+b.width/2,y:b.y+b.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1}); await send('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1});await delay(200);
    check('pointer-lock-acquired',await evaluate('document.pointerLockElement===app.render.domElement'));
    if(!await evaluate('document.pointerLockElement===app.render.domElement')) {
      const direct=await send('Runtime.evaluate',{expression:`app.render.domElement.requestPointerLock().then(()=>({locked:document.pointerLockElement===app.render.domElement})).catch(e=>({name:e.name,message:e.message,focused:document.hasFocus()}))`,awaitPromise:true,returnByValue:true,userGesture:true});
      check('pointer-lock-diagnostic',direct.result.value);
    }
    await key('KeyF','f');await delay(200);check('pointer-released-on-open',await evaluate('app.surveillance.isOpen && document.pointerLockElement===null'));
    await key('Escape','Escape');await delay(200);check('keyboard-restored',await evaluate('!app.surveillance.isOpen && !app.render.lab.inputPaused'));
    check('pointer-lock-after-close',await evaluate('document.pointerLockElement===app.render.domElement'));
    check('pointer-lock-errors',await evaluate('window.__pointerErrors'));
    await evaluate('document.exitPointerLock?.()');await delay(150);
    await open();await evaluate('app.render.bridgePresenting=true');await delay(150);
    check('XR-guard',await evaluate('!app.surveillance.isOpen && app.render.surveillance.stats.targets===0'));await evaluate('app.render.bridgePresenting=false');
    check('actual-XR-supported',await evaluate(`navigator.xr?.isSessionSupported('immersive-vr')||Promise.resolve(false)`));
    await evaluate(`(()=>{const l=app.render.lab,b=l.bounds;l.teleport(b.minX+1.15,b.maxZ-1.705,0);app.labHud.act('select',{kind:'surveillance',distance:1.7})})()`);
    check('touch-target-opens',await evaluate('app.surveillance.isOpen'));await evaluate('app.surveillance.close({restorePointer:false})');
    // Photograph physical models from each support frame, preserving all authoritative equipment plans.
    async function portrait(id, name) {
      const room=await evaluate(`app.render.surveillance.registry.get(${JSON.stringify(id)}).roomId`);
      if(!['lab','corridor'].includes(room)){await evaluate(`app.render.lab.goToRoom(${JSON.stringify(room)})`);await delay(200)}
      await evaluate(`(()=>{const r=app.render,e=r.surveillance.registry.get(${JSON.stringify(id)}),p=e.model.opticalPose(),c=e.model.root.getWorldPosition(p.position.clone());r.lab.setMode('overview');r.controls.enabled=false;r.manualCamera=true;r.camera.position.copy(p.position).addScaledVector(p.forward,.46).addScaledVector(p.up,.09);r.camera.lookAt(c);r.camera.fov=38;r.camera.updateProjectionMatrix()})()`);await delay(500);await shot(name);
      await evaluate(`(()=>{const r=app.render,e=r.surveillance.registry.get(${JSON.stringify(id)}),p=e.model.opticalPose(),c=e.model.root.getWorldPosition(p.position.clone());r.camera.position.copy(p.position).addScaledVector(p.forward,2).addScaledVector(p.up,-.4);r.camera.lookAt(c.addScaledVector(p.up,-.45));r.camera.fov=55;r.camera.updateProjectionMatrix()})()`);await delay(300);await shot(`${name}-installation`);
      await evaluate(`app.render.lab.setMode('walk');app.render.camera.fov=50;app.render.camera.updateProjectionMatrix()`);
    }
    await evaluate('app.render.lab.leaveEquipmentRoom()');await delay(200);
    await portrait('CAM-01','camera-close');await portrait('CAM-02','router-room-camera');await portrait('CAM-09','server-room-camera');
    await portrait('CAM-12','corridor-entrance-camera');await portrait('CAM-13','corridor-end-camera');
    check('all-optical-alignment',await evaluate(`(()=>{const T=__THREE;return app.render.surveillance.registry.list().map(e=>{const p=e.model.opticalPose(),target=e.model.root.parent.localToWorld(new T.Vector3(...e.target));return{id:e.id,cosine:p.forward.dot(target.sub(p.position).normalize())}})})()`));
    await evaluate('app.render.lab.leaveEquipmentRoom()');await delay(200);
    await evaluate(`(()=>{const l=app.render.lab,s=app.render.surveillance.station.root;l.teleport(s.position.x,s.position.z-1.7,[s.position.x,1.72,s.position.z])})()`);await delay(200);
    await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await delay(900);await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});
    check('station-wall-collision',await evaluate('app.render.lab.position.z<=app.render.lab.bounds.maxZ-.279'));
    // Validate actual offline feeds, not only that the page shell reloads.
    await evaluate('navigator.serviceWorker.ready');await delay(1500);await send('Network.enable');await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});await send('Page.reload');
    for(let i=0;i<150;i++){if(await evaluate('!!window.app?.sim?.scenario && !!app.render.surveillance'))break;await delay(100)}
    await evaluate(`document.querySelector('#lab-start')?.click();(()=>{const l=app.render.lab,s=app.render.surveillance.station.root;l.teleport(s.position.x,s.position.z-1.7,[s.position.x,1.72,s.position.z])})()`);await delay(200);await open();await choose('CAM-09');await ready();
    check('offline-remote-feed',await evaluate(`!!app.render.surveillance.feeds.texture('CAM-09')`));await shot('offline-remote-feed');await evaluate('app.surveillance.close({restorePointer:false})');
    await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    await open();
    check('asynchronous-GPU-error',await evaluate(`new Promise(resolve=>{const r=app.render,s=r.surveillance,draw=r.renderer.render;let draws=0;r.renderer.render=function(){draws++;return draw.apply(this,arguments)};r.renderer.onError({api:'WebGPU',type:'GPUValidationError',message:'Controlled audit asynchronous GPU error'});setTimeout(()=>{r.renderer.render=draw;resolve({active:s.stats.active,targets:s.stats.targets,draws,status:s.registry.get('CAM-01').status,message:document.querySelector('.cctv-message').textContent,htmlFallback:document.querySelector('.cctv-panel').classList.contains('cctv-render-error')})},500)})`));await shot('GPU-error-state');
    await evaluate('app.surveillance.close({restorePointer:false})');
    check('post-disposal-target',await evaluate(`(()=>{const l=app.render.lab;app.render.surveillance.dispose();l.refreshTarget();return l.target?.kind||null})()`));
    check('post-disposal-DOM',await evaluate(`document.querySelectorAll('.cctv-panel,.cctv-hint').length===0`));
  }
  report.afterAll = await gcSnapshot();
  report.finished = new Date().toISOString(); await save();
} catch (error) { report.fatal = String(error.stack || error); await save(); throw error; }
finally { socket?.close(); browser.kill(); base.server.close(); current.server.close(); }
