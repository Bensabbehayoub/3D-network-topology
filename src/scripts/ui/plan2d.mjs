// « Plan 2D » : on dessine sa topologie vue de dessus, puis « Appliquer » l'installe dans la salle 3D.
//
// Le plan est un brouillon ordinaire (sim/builder.mjs) : une fois appliqué, il passe par l'éditeur
// (onglet Construire), avec son historique, son enregistrement automatique et son export. Rien ne
// change dans la salle tant qu'on n'a pas appuyé sur « Appliquer ».
//
// S'ouvre par le bouton « Plan 2D » de la barre ou par l'écran mural du laboratoire.

import { CABLES, DEFAULT_CABLE, MODELS, modelsOfType } from '../sim/catalog.mjs';
import { Topics } from '../sim/events.mjs';
import * as B from '../sim/builder.mjs';
import { snap, isTaken, freeCell, planToApply, connected, GRID } from '../sim/plan2d.mjs';
import { drawPlan, drawTraffic, viewOf } from '../render/planDrawing.mjs';
import { pictureOf, pictureUrl, modelIdOf } from '../render/devicePictures.mjs';
import { createTraffic } from '../render/planTraffic.mjs';
import { pingEnds } from '../render/planBoard.mjs';
import { el } from './dom.mjs';
import { localize, registerStrings, t } from './i18n.mjs';
import { toast } from './toast.mjs';

registerStrings({
  fr: {
    'plan.title': 'Plan 2D du réseau', 'plan.open': 'Plan 2D',
    'plan.help': 'Ajoutez des équipements et glissez-les. « Relier » puis deux clics pour un câble. En haut du plan : le fond de la salle ; en bas : l\'entrée.',
    'plan.link': 'Relier', 'plan.delete': 'Supprimer', 'plan.undo': 'Annuler', 'plan.clear': 'Plan vide',
    'plan.auto': 'Adressage automatique', 'plan.apply': 'Appliquer dans la salle', 'plan.close': 'Fermer',
    'plan.run': '▶ Lancer un ping', 'plan.from': 'De', 'plan.to': 'Vers', 'plan.pause': 'Pause', 'plan.resume': 'Reprendre', 'plan.step': 'Pas à pas',
    'plan.needTwo': 'Choisissez deux équipements différents (hors switch).',
    'plan.notWired': '{from} et {to} ne sont pas reliés. Cliquez « Relier », puis les deux équipements (deux PC passent par un switch).',
    'plan.sent': 'Ping {from} → {to} en cours…', 'plan.ok': '✓ Ping réussi : {from} a reçu la réponse de {to}.',
    'plan.ko': '✗ Pas de réponse de {to}. Voyez l\'onglet Diagnostic.', 'plan.notLoaded': 'Le plan n\'a pas pu être installé.',
    'plan.full': 'Le plan est plein.', 'plan.applied': 'Plan installé dans la salle.',
    'plan.note': 'Ajouter, retirer ou déplacer un équipement réaménage les meubles de la salle.',
    'plan.kept': 'Votre brouillon précédent est gardé dans « Mes réseaux enregistrés ».',
  },
  en: {
    'plan.title': '2D network plan', 'plan.open': '2D plan',
    'plan.help': 'Add devices and drag them. “Connect”, then two clicks, for a cable. Top of the plan: the back of the room; bottom: the entrance.',
    'plan.link': 'Connect', 'plan.delete': 'Delete', 'plan.undo': 'Undo', 'plan.clear': 'Empty plan',
    'plan.auto': 'Automatic addressing', 'plan.apply': 'Apply to the room', 'plan.close': 'Close',
    'plan.run': '▶ Run a ping', 'plan.from': 'From', 'plan.to': 'To', 'plan.pause': 'Pause', 'plan.resume': 'Resume', 'plan.step': 'Step',
    'plan.needTwo': 'Choose two different devices (not switches).',
    'plan.notWired': '{from} and {to} are not connected. Click “Connect”, then the two devices (two PCs go through a switch).',
    'plan.sent': 'Pinging {from} → {to}…', 'plan.ok': '✓ Ping succeeded: {from} got the reply from {to}.',
    'plan.ko': '✗ No reply from {to}. See the Diagnostic tab.', 'plan.notLoaded': 'The plan could not be installed.',
    'plan.full': 'The plan is full.', 'plan.applied': 'Plan installed in the room.',
    'plan.note': 'Adding, removing or moving a device rearranges the furniture of the room.',
    'plan.kept': 'Your previous draft is kept under “My saved networks”.',
  },
});

const TYPES = ['host', 'server', 'switch', 'router', 'firewall'];
const WIDTH = 900;
const HEIGHT = 700;

export function initPlan2d(app) {
  const { sim } = app;
  let dialog = null;
  let canvas = null;
  let original = null; // le réseau à l'ouverture
  let plan = null;
  let past = []; // états précédents du plan (Annuler)
  let selected = null; // { kind: 'device'|'link', id }
  let linking = null; // null | { first }
  let drag = null; // { id, from: plan, moved }
  let cable = DEFAULT_CABLE;
  const traffic = createTraffic(sim);
  let ends = { from: null, to: null }; // bouts du ping
  let logNode = null;
  let pauseButton = null;
  let status = null; // { text, kind } : message affiché dans la fenêtre (les bulles passeraient derrière elle)
  let watching = null; // { from, to } : le ping dont on attend la réponse

  const say = (text, kind = 'info') => {
    status = { text, kind };
    if (!dialog) toast(text, { kind });
  };

  function draw() {
    const g = canvas.getContext('2d');
    drawPlan(g, WIDTH, HEIGHT, plan, {
      selected, first: linking && linking.first, cableName: (link) => (CABLES[link.cable || DEFAULT_CABLE] || {}).name || '',
      picture: (def) => pictureOf(modelIdOf(def), () => { if (dialog) draw(); }),
    });
    drawTraffic(g, WIDTH, HEIGHT, plan, traffic.packets());
  }

  /** Tant que la fenêtre est ouverte : les paquets avancent et la liste des messages suit. */
  function animate() {
    if (!dialog) return;
    draw();
    const name = (id) => (plan.devices.find((d) => d.id === id) || { name: id }).name;
    if (watching && (traffic.repliedTo(watching.from) || sim.state === 'finished')) {
      const names = { from: name(watching.from), to: name(watching.to) };
      if (traffic.repliedTo(watching.from)) say(t('plan.ok', names), 'ok'); else say(t('plan.ko', names), 'error');
      watching = null;
    }
    const messages = traffic.log.map((m) => `${name(m.from)} → ${name(m.to)} : ${m.label}`).join('   ·   ');
    const text = [status && status.text, messages].filter(Boolean).join('   —   ');
    if (logNode && logNode.textContent !== text) {
      logNode.textContent = text;
      logNode.className = `plan-log plan-log-${status ? status.kind : 'info'}`;
    }
    if (pauseButton) {
      pauseButton.textContent = t(sim.can('pause') ? 'plan.pause' : 'plan.resume');
      pauseButton.disabled = !sim.can('pause') && !sim.can('play');
    }
    requestAnimationFrame(animate);
  }

  function edit(operation) {
    try {
      const next = operation(plan);
      if (!next || next === plan) return false;
      past.push(plan);
      plan = next;
      paint();
      return true;
    } catch (error) {
      say(error.text ? localize(error.text) : error.message, 'error');
      return false;
    }
  }

  function add(model) {
    const type = MODELS[model].type;
    const near = selected && selected.kind === 'device' && plan.devices.find((d) => d.id === selected.id);
    const position = freeCell(plan, near ? near.position[0] : 0, near ? near.position[2] : 0);
    if (!position) { say(t('plan.full'), 'error'); return; }
    let id = null;
    edit((d) => { const result = B.addDevice(d, type, { model, position }); id = result.id; return result.draft; });
    if (id) { selected = { kind: 'device', id }; paint(); }
  }

  function remove() {
    if (!selected) return;
    const { kind, id } = selected;
    selected = null;
    edit((d) => (kind === 'device' ? B.removeDevice(d, id) : B.removeLink(d, id)));
  }

  function undo() {
    if (!past.length) return;
    plan = past.pop();
    selected = null;
    linking = linking ? { first: null } : null;
    paint();
  }

  // ------------------------------------------------------------------ souris et doigt
  /** Point du plan sous le pointeur (le canevas est affiché réduit). */
  function pointOf(event) {
    const box = canvas.getBoundingClientRect();
    const scale = Math.min(box.width / WIDTH, box.height / HEIGHT); // object-fit: contain
    const left = box.left + (box.width - WIDTH * scale) / 2;
    const top = box.top + (box.height - HEIGHT * scale) / 2;
    return viewOf(plan, WIDTH, HEIGHT).toPlan((event.clientX - left) / scale, (event.clientY - top) / scale);
  }
  const deviceAt = ([x, z]) => plan.devices.find((d) => Math.abs(d.position[0] - x) < GRID * 0.35 && Math.abs(d.position[2] - z) < GRID * 0.35);
  function linkAt([x, z]) {
    const at = (end) => plan.devices.find((d) => d.id === end.slice(0, end.indexOf(':'))).position;
    return plan.links.find((link) => {
      const a = at(link.a); const b = at(link.b);
      const dx = b[0] - a[0]; const dz = b[2] - a[2];
      const k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - a[0] - k * dx, z - a[2] - k * dz) < GRID * 0.15;
    });
  }

  function down(event) {
    const point = pointOf(event);
    const device = deviceAt(point);
    if (linking) {
      if (!device) return;
      if (!linking.first) linking.first = device.id;
      else if (linking.first !== device.id) {
        const first = linking.first;
        linking.first = null;
        edit((d) => B.addLink(d, first, device.id, { cable }).draft);
      }
      paint();
      return;
    }
    const link = !device && linkAt(point);
    selected = device ? { kind: 'device', id: device.id } : link ? { kind: 'link', id: link.id } : null;
    if (device) {
      drag = { id: device.id, from: plan, moved: false };
      canvas.setPointerCapture(event.pointerId);
    }
    paint();
  }

  function move(event) {
    if (!drag) return;
    const [x, , z] = snap(...pointOf(event));
    const def = plan.devices.find((d) => d.id === drag.id);
    if ((def.position[0] === x && def.position[2] === z) || isTaken(plan, x, z, drag.id)) return;
    plan = B.moveDevice(plan, drag.id, [x, 0, z]);
    drag.moved = true;
    draw();
  }

  function up() {
    if (drag && drag.moved) { past.push(drag.from); paint(); }
    drag = null;
  }

  // ------------------------------------------------------------------ fenêtre
  const button = (key, onclick, extra = {}) => el('button', { type: 'button', class: 'btn', onclick, ...extra }, t(key));
  const select = (options, value, onchange) => {
    const node = el('select', { onchange: (event) => onchange(event.target.value) }, options.map(([v, label]) => el('option', { value: v }, label)));
    node.value = value;
    return node;
  };

  function paint() {
    if (!dialog) return;
    const targets = plan.devices.filter((d) => d.type !== 'switch');
    // Les deux premiers équipements reliés ; sans câble, les deux premiers (« Lancer » dira alors quoi relier).
    const guess = pingEnds(plan) || { from: targets[0] && targets[0].id, to: targets[1] && targets[1].id };
    for (const key of ['from', 'to']) if (!targets.some((d) => d.id === ends[key])) ends[key] = guess[key];
    const endSelect = (key) => el('label', { class: 'plan-end' }, t('plan.' + key),
      select(targets.map((d) => [d.id, d.name]), ends[key] || '', (value) => { ends[key] = value; }));
    logNode = el('p', { class: 'plan-log', role: 'status' });
    pauseButton = button('plan.pause', () => sim.execute(sim.can('pause') ? 'pause' : 'play'), { id: 'plan-pause' });
    dialog.replaceChildren(
      el('div', { class: 'plan-head' }, el('h2', {}, t('plan.title')), button('plan.close', close, { id: 'plan-close' })),
      el('p', { class: 'muted small' }, t('plan.help')),
      el('div', { class: 'plan-body' },
      // La palette : chaque modèle avec son image ; un clic l'ajoute au plan.
      el('div', { class: 'plan-palette' }, TYPES.flatMap((type) => modelsOfType(type).map((m) =>
        el('button', { type: 'button', class: `plan-model plan-${type}`, id: `plan-model-${m.id}`, title: localize(m.description), onclick: () => add(m.id) },
          el('img', { src: pictureUrl(m.id), alt: '' }),
          el('span', {}, m.name))))),
      el('div', { class: 'plan-main' },
      el('div', { class: 'plan-tools' },
        button('plan.link', () => { linking = linking ? null : { first: null }; selected = null; paint(); },
          { id: 'plan-link', class: `btn ${linking ? 'btn-primary' : ''}`, 'aria-pressed': String(!!linking) }),
        select(Object.entries(CABLES).map(([id, c]) => [id, c.name]), cable, (value) => { cable = value; }),
        button('plan.delete', remove, { id: 'plan-delete', disabled: !selected }),
        button('plan.undo', undo, { id: 'plan-undo', disabled: !past.length }),
        button('plan.auto', () => edit((d) => B.autoAddress(d).draft), { id: 'plan-auto' }),
        button('plan.clear', () => { selected = null; edit(() => B.emptyDraft()); }, { id: 'plan-clear' })),
      el('div', { class: 'plan-tools plan-run' },
        endSelect('from'), endSelect('to'),
        button('plan.run', () => run(ends.from, ends.to), { id: 'plan-run', class: 'btn btn-primary', disabled: targets.length < 2 }),
        pauseButton,
        button('plan.step', () => sim.execute('step'), { id: 'plan-step' })),
      logNode,
      canvas,
      el('div', { class: 'plan-head' },
        el('p', { class: 'muted small' }, t('plan.note')),
        button('plan.apply', apply, { id: 'plan-apply', class: 'btn btn-primary' })))));
    draw();
  }

  function open() {
    if (dialog || !app.editor || !sim.scenario) return;
    original = app.editor.active ? app.editor.draft : B.draftFrom(sim.scenario);
    plan = original;
    past = [];
    selected = null;
    linking = null;
    drag = null;
    status = null;
    watching = null;
    if (document.pointerLockElement) document.exitPointerLock();
    canvas = el('canvas', { class: 'plan-canvas', width: WIDTH, height: HEIGHT, onpointerdown: down, onpointermove: move, onpointerup: up, onpointercancel: up });
    dialog = el('dialog', { class: 'plan-dialog', id: 'plan2d' });
    // Les touches restent dans la fenêtre : ni marche, ni raccourcis du labo ou de la lecture.
    dialog.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.code === 'Delete' || event.code === 'Backspace') { if (event.target.tagName !== 'SELECT') { event.preventDefault(); remove(); } }
      else if ((event.ctrlKey || event.metaKey) && event.code === 'KeyZ') { event.preventDefault(); undo(); }
    });
    // Échap : on retire la fenêtre nous-mêmes, sans attendre l'événement « close » (il peut tarder).
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); });
    document.body.append(dialog);
    paint();
    dialog.showModal();
    requestAnimationFrame(animate);
  }

  function close() {
    if (!dialog) return;
    dialog.close();
    dialog.remove();
    dialog = null;
    drag = null;
  }

  /** Installe `drawn` dans la salle, à la place de `from` (le réseau sur lequel il a été dessiné). */
  function install(from, drawn) {
    let next = planToApply(from, drawn);
    if (next === from) return null;
    if (app.editor.active) app.editor.change(() => next);
    else {
      const kept = app.editor.keepSavedDraft();
      if (next.id === sim.scenario.id) next = B.draftFrom(next); // un scénario fourni : on n'en modifie qu'une copie
      app.editor.start(next, B.draftFrom(sim.scenario));
      if (kept) toast(t('plan.kept'));
    }
    toast(t('plan.applied'));
    return next;
  }

  /** Attend que la simulation ait chargé ce réseau. */
  const loaded = (scenario) => new Promise((resolve) => {
    if (sim.scenario === scenario) { resolve(); return; }
    const off = sim.on(Topics.SCENARIO_LOADED, (event) => { if (event.scenario === scenario) { off(); resolve(); } });
  });

  /**
   * Installe le plan s'il a changé (en donnant les adresses qui manquent), puis lance un ping de `from`
   * vers `to`. Appelé par le bouton de la fenêtre et par celui de la table à dessin.
   */
  async function ping(base, drawn, from, to) {
    try {
      const addressed = B.autoAddress(drawn);
      const next = install(base, addressed.changes ? addressed.draft : drawn);
      if (next) await Promise.race([loaded(next), new Promise((resolve, reject) => setTimeout(() => reject(new Error(t('plan.notLoaded'))), 6000))]);
      sim.runAction({ action: 'ping', from, to });
      return true;
    } catch (error) {
      say(error.text ? localize(error.text) : error.message, 'error');
      return false;
    }
  }

  /** Bouton « Lancer » de la fenêtre : elle reste ouverte pour regarder passer les paquets. */
  async function run(from, to) {
    watching = null;
    if (!from || !to || from === to) { say(t('plan.needTwo'), 'error'); return; }
    const name = (id) => (plan.devices.find((d) => d.id === id) || { name: id }).name;
    const names = { from: name(from), to: name(to) };
    if (!connected(plan, from, to)) { say(t('plan.notWired', names), 'error'); return; }
    if (!(await ping(original, plan, from, to))) return;
    original = sim.scenario;
    plan = sim.scenario;
    past = [];
    say(t('plan.sent', names));
    watching = { from, to };
    paint();
  }

  function apply() {
    install(original, plan);
    close();
  }

  return { open, close, install, ping, get opened() { return !!dialog; }, get plan() { return plan; } };
}
