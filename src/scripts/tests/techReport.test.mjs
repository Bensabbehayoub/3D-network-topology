// Panneau « Technologies » : contenu et couleur de chaque ligne (src/scripts/ui/techReport.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techRows, reportText, valueText, gpuName, isHeadsetBrowser, isRealHeadset } from '../ui/techReport.mjs';

const base = {
  secure: true, backend: 'webgpu', threeRevision: '187', gpu: 'intel · xe', quality: { setting: 'auto', level: 'high' },
  xr: true, immersiveVR: false, xrgpuBinding: false, headset: false, serviceWorker: true, cached: true, standalone: false,
};
const level = (facts, id) => techRows({ ...base, ...facts }).find((row) => row.id === id);

test('Technologies : PC ordinaire avec WebGPU, sans casque', () => {
  const rows = techRows(base);
  assert.deepEqual(rows.map((row) => row.id), ['secure', 'render', 'gpu', 'quality', 'webxr', 'immersive', 'binding', 'vr', 'hands', 'haptics', 'immersiveAR', 'offline', 'installed']);
  assert.equal(level({}, 'render').level, 'ok');
  assert.deepEqual(level({}, 'render').value, { key: 'tech.v.webgpu', params: { revision: '187' } });
  assert.equal(level({}, 'immersive').level, 'na');
  assert.equal(level({}, 'vr').level, 'na');
  assert.equal(level({}, 'offline').level, 'ok');
  assert.equal(level({}, 'installed').level, 'na');
});

test('Technologies : la VR selon le casque et XRGPUBinding', () => {
  // Émulateur sur PC : pas de liaison native, la VR passe par le pont.
  assert.equal(level({ immersiveVR: true }, 'binding').level, 'warn');
  assert.deepEqual([level({ immersiveVR: true }, 'vr').level, level({ immersiveVR: true }, 'vr').value.key], ['ok', 'tech.v.vrBridge']);
  // Vrai casque sans XRGPUBinding : la VR ne marchera pas (rouge, avec le conseil).
  const quest = level({ immersiveVR: true, headset: true }, 'vr');
  assert.deepEqual([quest.level, quest.value.key, quest.tip], ['bad', 'tech.v.vrImpossible', 'tech.tip.binding']);
  assert.equal(level({ immersiveVR: true, headset: true }, 'binding').level, 'bad');
  // Casque dont le navigateur relie WebXR et WebGPU : VR directe.
  assert.deepEqual([level({ immersiveVR: true, headset: true, xrgpuBinding: true }, 'vr').level, level({ immersiveVR: true, xrgpuBinding: true }, 'binding').level], ['ok', 'ok']);
});

test('Technologies : sans WebGPU ni HTTPS', () => {
  const rows = techRows({ ...base, backend: 'mock', secure: false, xr: false, serviceWorker: false, cached: false, quality: null });
  const by = Object.fromEntries(rows.map((row) => [row.id, row]));
  assert.equal(by.secure.level, 'bad');
  assert.equal(by.render.level, 'bad');
  assert.equal(by.render.tip, 'tech.tip.webgpu');
  assert.equal(by.gpu, undefined); // pas de carte à nommer sans WebGPU
  assert.equal(by.quality, undefined);
  assert.equal(by.vr.level, 'bad');
  assert.equal(by.offline.tip, 'tech.tip.secure');
});

test('Technologies : nom de la carte, navigateur de casque', () => {
  assert.equal(gpuName({ vendor: 'intel', architecture: 'xe-lpg', description: '' }), 'intel · xe-lpg');
  assert.equal(gpuName({ vendor: '', architecture: '', description: 'Apple M3' }), 'Apple M3');
  assert.equal(gpuName(null), '');
  assert.equal(isHeadsetBrowser('Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/38.0 Chrome/138.0 Safari/537.36'), true);
  assert.equal(isHeadsetBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36'), false);
});

test('Technologies : rapport en texte, paramètres traduits', () => {
  const words = { 'tech.row.quality': 'Qualité', 'tech.v.quality': '{setting} → {level}', 'tech.q.auto': 'Auto', 'tech.q.high': 'haute' };
  const translate = (key, params = {}) => (words[key] || key).replace(/\{(\w+)\}/g, (all, name) => params[name] ?? all);
  const quality = techRows(base).find((row) => row.id === 'quality');
  assert.equal(valueText(quality, translate), 'Auto → haute');
  assert.equal(reportText([quality], translate, 'Titre'), 'Titre\n✓ Qualité : Auto → haute');
});

test('Technologies : suivi des mains et vibration, avant toute session VR', () => {
  // Sans casque : sans objet, quelle que soit l'API.
  assert.equal(level({ handApi: true }, 'hands').value.key, 'tech.v.noVr');
  // Émulateur actif, API connue : à confirmer en entrant en VR (orange, avec le conseil).
  const hands = level({ immersiveVR: true, handApi: true, hapticApi: true }, 'hands');
  assert.deepEqual([hands.level, hands.value.key, hands.tip], ['warn', 'tech.v.apiKnown', 'tech.tip.enterVr']);
  assert.equal(level({ immersiveVR: true, hapticApi: true }, 'haptics').level, 'warn');
  // API inconnue : les manettes serviront de mains (gris, pas une erreur).
  assert.deepEqual([level({ immersiveVR: true }, 'hands').level, level({ immersiveVR: true }, 'hands').value.key], ['na', 'tech.v.handsNoApi']);
  // Pas de ligne « Dernière session VR » tant qu'aucune session n'a été ouverte.
  assert.equal(level({ immersiveVR: true }, 'session'), undefined);
});

test('Technologies : ce que la dernière session VR a vraiment fourni', () => {
  const quest = { mode: 'native', features: ['hand-tracking', 'local-floor', 'webgpu'], hands: 2, handFeature: true, controllers: 2, haptics: true };
  const facts = { immersiveVR: true, headset: true, xrgpuBinding: true, handApi: true, hapticApi: true, observed: quest };
  assert.deepEqual(level(facts, 'hands').value, { key: 'tech.v.handsSeen', params: { n: 2 } });
  assert.equal(level(facts, 'haptics').level, 'ok');
  assert.deepEqual(level(facts, 'session').value, { key: 'tech.v.session', params: { mode: 'tech.v.modeNative', features: 'hand-tracking, local-floor, webgpu' } });
  // Suivi accordé mais aucune main vue (manettes en main) : orange, avec le conseil.
  const granted = level({ ...facts, observed: { ...quest, hands: 0 } }, 'hands');
  assert.deepEqual([granted.level, granted.value.key, granted.tip], ['warn', 'tech.v.handsGranted', 'tech.tip.hands']);
  // Émulateur par le pont, sans mains ni vibration, fonctions non communiquées.
  const bridge = { ...facts, headset: false, xrgpuBinding: false, observed: { mode: 'bridge', features: null, hands: 0, handFeature: false, controllers: 2, haptics: false } };
  assert.equal(level(bridge, 'hands').value.key, 'tech.v.handsNone');
  assert.equal(level(bridge, 'haptics').value.key, 'tech.v.hapticsNone');
  assert.deepEqual(level(bridge, 'session').value.params, { mode: 'tech.v.modeBridge', features: 'tech.v.featuresUnknown' });
});

test('Technologies : un émulateur qui se fait passer pour un Quest n\'est pas un vrai casque', () => {
  const quest = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/33.0.0.x.x.x Chrome/126.0.6478.122 VR Safari/537.36';
  // Vrai Meta Quest 3 : système Android ou Linux, puce Qualcomm.
  assert.equal(isRealHeadset({ userAgent: quest, platform: 'Linux armv8l', gpu: 'qualcomm · adreno-7xx' }), true);
  assert.equal(isRealHeadset({ userAgent: quest, platform: 'Android', gpu: '' }), true);
  // Immersive Web Emulator sur un PC (rapport du 09/12/2026) : système Windows, ou carte graphique Intel.
  assert.equal(isRealHeadset({ userAgent: quest, platform: 'Windows', gpu: 'intel · gen-12lp' }), false);
  assert.equal(isRealHeadset({ userAgent: quest, platform: 'Win32', gpu: '' }), false);
  assert.equal(isRealHeadset({ userAgent: quest, platform: '', gpu: 'intel · gen-12lp' }), false);
  assert.equal(isRealHeadset({ userAgent: quest, platform: 'MacIntel', gpu: 'apple · metal-3' }), false);
  // Navigateur de PC ordinaire.
  assert.equal(isRealHeadset({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0', platform: 'Windows' }), false);
  // Conséquence dans le panneau : la VR passe par le pont de l'émulateur, elle n'est plus annoncée impossible.
  assert.equal(level({ immersiveVR: true, headset: false }, 'vr').value.key, 'tech.v.vrBridge');
});

test('Technologies : réalité augmentée, session inline, manettes vues, inventaire WebXR', () => {
  assert.deepEqual([level({ immersiveAR: true }, 'immersiveAR').level, level({ immersiveAR: true }, 'immersiveAR').value.key], ['ok', 'tech.v.arSupported']);
  assert.equal(level({}, 'immersiveAR').tip, 'tech.tip.ar');
  const inline = level({ inline: { ok: true, fov: Math.PI / 4, views: 1 } }, 'inline');
  assert.deepEqual([inline.level, inline.value.params.fov], ['ok', '45']);
  assert.equal(level({ inline: { ok: false, error: 'NotSupportedError' } }, 'inline').level, 'warn');
  const ar = level({ arObserved: { blend: 'alpha-blend', overlay: 'screen', space: 'local-floor', features: ['anchors', 'hit-test'], hits: 2, anchors: 1, planes: 3 } }, 'arSession');
  assert.match(ar.value.params.seen, /hit-test ×2, anchors ×1, planes ×3/);
  assert.equal(ar.value.params.features, 'anchors, hit-test');
  assert.match(level({ inputs: [{ handedness: 'right', profile: 'meta-quest-touch-plus', mode: 'tracked-pointer' }] }, 'inputs').value.params.text, /right: meta-quest-touch-plus \(tracked-pointer\)/);
  assert.deepEqual(level({ xrInventory: { used: 40, total: 46 } }, 'xrApi').value.params, { used: '40', total: '46' });
});
