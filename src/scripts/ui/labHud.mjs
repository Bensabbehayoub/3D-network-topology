// Interface du laboratoire (S7) : le bouton « Mode classique / Retour au labo », le viseur, la
// fiche de ce que Steve regarde, l'aide des touches, le joystick tactile et l'accueil.
//
// L'application s'ouvre dans le laboratoire ; le mode classique (vue d'ensemble de la topologie :
// qui est relié à qui) s'ouvre à la demande. `?classique` dans l'adresse ouvre directement le mode classique.
//
// La salle et la caméra sont dans src/scripts/render/lab.mjs ; ce fichier relie ce que Steve vise
// aux autres parties : sélection (panneau Équipement), consoles (terminal.mjs) et éditeur
// (pour poser un modèle pris sur l'étagère « Équipements »).
//
// Touches : ZQSD / WASD marcher · souris regarder · clic sélectionner (ou prendre, poser,
// brancher : labBuild.mjs) · F prendre / reposer · R tourner un meuble · E console ·
// V survol / marche · B construire · G salle des équipements (ou la porte verte) · Échap libérer la souris · L mode classique / retour au labo.

import { Topics } from '../sim/events.mjs';
import { MODELS, CABLES, cableSummary, modelOf, systemOf } from '../sim/catalog.mjs';
import { equipmentOf, simCableOf, CABLE_REELS } from '../render/equipment/catalog.mjs';
import { labEquivalentOf, isFixture, lookName } from '../render/labLook.mjs';
import { ROOMS } from '../render/equipment/rooms.mjs';
import { FURNITURE } from '../render/labLayout.mjs';
import * as B from '../sim/builder.mjs';
import { el } from './dom.mjs';
import { localize, onLangChange, registerStrings, t } from './i18n.mjs';
import { hasConsole } from './terminal.mjs';
import { toast } from './toast.mjs';
import { initLabBuild } from './labBuild.mjs';

registerStrings({
  fr: {
    'lab.enter': 'Retour au labo',
    'lab.enterTitle': 'Revenir dans le laboratoire (vue à la première personne) · touche L',
    'lab.exit': 'Mode classique',
    'lab.exitTitle': "Vue d'ensemble de la topologie : qui est relié à qui · touche L",
    'lab.walk': 'Marcher',
    'lab.overview': 'Survol',
    'lab.resume': 'Cliquez dans la scène pour regarder autour de vous',
    'lab.keys': 'ZQSD / WASD : marcher · Souris : regarder · Clic : choisir, poser, brancher · F : prendre / reposer · R : tourner · E : console · V : survol · L : mode classique · Échap : libérer la souris',
    'lab.keysTouch': 'Joystick : marcher · Glisser : regarder · Toucher : choisir',
    'lab.device': 'Clic : sélectionner · E : ouvrir la console',
    'lab.deviceTouch': 'Boutons « Console » et « Choisir »',
    'lab.deviceNoConsole': 'Clic : sélectionner · pas de console (non administrable)',
    'lab.catalog': 'Clic : le prendre en main, puis l\'installer sur un meuble (baie, bureau ou table)',
    'lab.planBoard': 'Visez un bouton ou le plan, puis cliquez (gâchette ou pincement en VR)',
    'lab.labFurniture': 'Clic : le prendre · E : l\'emporter dans le labo pour l\'y poser (R : tourner)',
    'lab.furnitureCarried': '{name} dans vos mains : posez-le dans le labo (R : tourner).',
    'lab.furniture': 'Meuble',
    'lab.grab': 'Prendre',
    'lab.rotate': 'Tourner',
    'lab.os': '{os} · commandes {dialect}',
    'lab.added': '{model} installé devant vous : reliez-le avec l\'outil « Relier » de l\'onglet Construire.',
    'lab.cable': 'Clic : prendre ce câble, puis brancher ses deux bouts, prise par prise',
    'lab.packet': "Clic : afficher son contenu dans l'inspecteur (mettez d'abord en pause)",
    'lab.cableChosen': 'Câble choisi : {cable}. Les prochains branchements (outil « Relier », bouton « Câbler » en VR) l\'utiliseront.',
    'lab.welcomeTitle': 'Bienvenue au labo, Steve',
    'lab.welcome': 'Les switchs, routeurs, pare-feu et serveurs du scénario sont installés dans les baies ; les PC sont sur les postes de travail. Visez un routeur, un switch ou un pare-feu et appuyez sur E pour ouvrir sa console. Pour monter votre propre réseau : prenez un meuble dans la salle du mobilier de l\'aile des équipements (passage au fond du labo, touche G) et posez-le (R : tourner), prenez un modèle sur l\'étagère « Équipements » et installez-le sur le bon meuble, puis prenez un câble et branchez-le prise par prise. F reprend ce que vous visez (ou débranche une prise) et repose ce que vous avez en main.',
    'lab.start': 'Commencer',
    'lab.missions': 'Missions',
    'lab.console': 'Console',
    'lab.select': 'Choisir',
    'lab.annex': 'Salles des équipements',
    'lab.annexBack': 'Retour au labo',
    'lab.annexTitle': 'Un couloir et dix salles, une par type de matériel, cinq grandes marques chacune · touche G',
    'lab.annexBackTitle': 'Revenir dans le laboratoire · touche G',
    'lab.annexDoor': 'Aile des équipements',
    'lab.annexDoorHint': 'Clic : entrer dans le couloir des salles d\'équipements',
    'lab.roomPick': 'Aller à une salle…',
    'lab.roomPickTitle': 'Aller directement dans une salle de l\'aile des équipements',
    'lab.annexExitHint': 'Clic : revenir dans le laboratoire',
    'lab.equipmentTake': 'Clic ou F : le prendre en main',
    'lab.equipmentAdd': 'E : l\'emporter dans le labo pour l\'y installer et le relier',
    'lab.fixtureAdd': 'E : l\'emporter dans le labo pour l\'installer dans une baie (accessoire passif)',
    'lab.fixtureNote': 'Accessoire passif : il occupe ses U dans la baie, hors du réseau simulé.',
    'lab.fixtureHint': 'F : le reprendre (Suppr ensuite : le retirer de la salle)',
    'lab.fixtureCarried': '{name} dans vos mains : installez-le dans une baie du labo (accessoire passif, hors du réseau simulé).',
    'lab.equipmentHeld': 'En main : {name}',
    'lab.equipmentPut': 'Clic ou F : le poser ici',
    'lab.equipmentNoPut': 'Ça ne tient pas ici (U pris, trop profond, ou passage bloqué)',
    'lab.equipmentBack': 'F ailleurs : le remettre où il était',
    'lab.notice.fixed': 'Fixé au plafond : on ne peut pas le prendre.',
    'lab.notice.full': 'Impossible à prendre : retirez d\'abord ce qu\'il porte.',
    'lab.notice.nofit': 'Ça ne tient pas ici : U déjà pris, trop profond ou passage bloqué.',
    'lab.equipmentCarried': '{name} dans vos mains : installez-le dans le labo (baie, table ou bureau selon le matériel), puis reliez-le.',
    'lab.equipment': 'Équipement',
    'lab.equipmentRack': '{rack} · U{u}',
    'lab.equipmentWhere': 'Emplacement : {where}',
  },
  en: {
    'lab.enter': 'Back to the lab',
    'lab.enterTitle': 'Go back into the laboratory (first-person view) · L key',
    'lab.exit': 'Classic view',
    'lab.exitTitle': 'Overview of the topology: who is connected to whom · L key',
    'lab.walk': 'Walk',
    'lab.overview': 'Overview',
    'lab.resume': 'Click in the scene to look around',
    'lab.keys': 'WASD / ZQSD: walk · Mouse: look · Click: choose, place, plug in · F: pick up / put back · R: rotate · E: console · V: overview · L: classic view · Esc: release the mouse',
    'lab.keysTouch': 'Joystick: walk · Drag: look · Tap: choose',
    'lab.device': 'Click: select · E: open the console',
    'lab.deviceTouch': '"Console" and "Choose" buttons',
    'lab.deviceNoConsole': 'Click: select · no console (unmanaged)',
    'lab.catalog': 'Click: take it in hand, then install it on a piece of furniture (rack, desk or bench)',
    'lab.planBoard': 'Aim at a button or the plan, then click (trigger or pinch in VR)',
    'lab.labFurniture': 'Click: take it · E: carry it to the lab to place it there (R: rotate)',
    'lab.furnitureCarried': '{name} in your hands: place it in the lab (R: rotate).',
    'lab.furniture': 'Furniture',
    'lab.grab': 'Pick up',
    'lab.rotate': 'Rotate',
    'lab.os': '{os} · {dialect} commands',
    'lab.added': '{model} installed in front of you: connect it with the "Connect" tool in the Build tab.',
    'lab.cable': 'Click: take this cable, then plug in both ends, port by port',
    'lab.packet': 'Click: show its content in the inspector (pause first)',
    'lab.cableChosen': 'Cable chosen: {cable}. The next connections ("Connect" tool, "Cable" button in VR) will use it.',
    'lab.welcomeTitle': 'Welcome to the lab, Steve',
    'lab.welcome': 'The scenario\'s switches, routers, firewalls and servers are installed in the racks; the PCs sit on the workstations. Aim at a router, a switch or a firewall and press E to open its console. To build your own network: take a piece of furniture in the furniture room of the equipment wing (passage at the back of the lab, G key) and place it (R: rotate), take a model from the "Equipment" shelf and install it on the right furniture, then take a cable and plug it in port by port. F picks up what you aim at (or unplugs a port) and puts back what you hold.',
    'lab.start': 'Start',
    'lab.missions': 'Missions',
    'lab.console': 'Console',
    'lab.select': 'Choose',
    'lab.annex': 'Equipment rooms',
    'lab.annexBack': 'Back to the lab',
    'lab.annexTitle': 'A corridor and ten rooms, one per kind of hardware, five major brands each · G key',
    'lab.annexBackTitle': 'Go back to the laboratory · G key',
    'lab.annexDoor': 'Equipment wing',
    'lab.annexDoorHint': 'Click: enter the corridor of equipment rooms',
    'lab.roomPick': 'Go to a room…',
    'lab.roomPickTitle': 'Go straight to a room of the equipment wing',
    'lab.annexExitHint': 'Click: go back to the laboratory',
    'lab.equipmentTake': 'Click or F: pick it up',
    'lab.equipmentAdd': 'E: take it to the lab to install and connect it',
    'lab.fixtureAdd': 'E: take it to the lab to install it in a rack (passive accessory)',
    'lab.fixtureNote': 'Passive accessory: it takes its U in the rack, outside the simulated network.',
    'lab.fixtureHint': 'F: take it back (then Del: remove it from the room)',
    'lab.fixtureCarried': '{name} in your hands: install it in a lab rack (passive accessory, outside the simulated network).',
    'lab.equipmentHeld': 'Holding: {name}',
    'lab.equipmentPut': 'Click or F: put it here',
    'lab.equipmentNoPut': 'It does not fit here (U taken, too deep, or aisle blocked)',
    'lab.equipmentBack': 'F elsewhere: put it back where it was',
    'lab.notice.fixed': 'Fixed to the ceiling: it cannot be picked up.',
    'lab.notice.full': 'Cannot pick it up: remove what it carries first.',
    'lab.notice.nofit': 'It does not fit here: U already taken, too deep or aisle blocked.',
    'lab.equipmentCarried': '{name} in your hands: install it in the lab (rack, bench or desk depending on the hardware), then connect it.',
    'lab.equipment': 'Equipment',
    'lab.equipmentRack': '{rack} · U{u}',
    'lab.equipmentWhere': 'Location: {where}',
  },
});

const TYPE_KEYS = { host: 'info.type.host', server: 'info.type.server', switch: 'info.type.switch', router: 'info.type.router', firewall: 'info.type.firewall' };

export function initLabHud(app) {
  const { sim, render } = app;
  const lab = render && render.lab;
  const sceneBox = document.getElementById('scene');
  if (!lab || !sceneBox) return null;
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let welcomed = false;
  const lang = () => (document.documentElement.lang === 'en' ? 'en' : 'fr');
  /** Un matériel de l'aile s'emporte dans le labo s'il y a un équivalent, ou s'il s'installe en baie (accessoire). */
  const carriable = (id) => { try { return !!labEquivalentOf(id) || isFixture(id); } catch { return false; } };

  // ----------------------------------------------------------- éléments
  const crosshair = el('div', { class: 'lab-crosshair', 'aria-hidden': 'true' });
  const card = el('div', { class: 'lab-card', hidden: true, role: 'status' });
  const resume = el('div', { class: 'lab-resume', hidden: true }, t('lab.resume'));
  const keys = el('div', { class: 'lab-keys' });
  const modeButton = el('button', { type: 'button', class: 'btn', id: 'lab-mode', onclick: () => lab.toggleMode() });
  // Un seul bouton pour changer de vue, en haut à droite de la scène : « Mode classique » dans le
  // labo (à côté de « Survol / Marcher »), « Retour au labo » en mode classique.
  const viewButton = el('button', { type: 'button', class: 'btn', id: 'lab-view', onclick: () => (lab.active ? lab.exit() : lab.enter()) });
  // Salle des équipements : même geste dans les deux sens (bouton, touche G ou clic sur la porte).
  const roomButton = el('button', { type: 'button', class: 'btn', id: 'lab-room', hidden: true, onclick: () => lab.toggleEquipmentRoom() });
  // Aller directement dans une salle de l'aile (la liste suit l'ordre du couloir : à gauche, puis à droite).
  const roomPick = el('select', { id: 'lab-room-pick', hidden: true, onchange: () => {
    const id = roomPick.value;
    roomPick.value = '';
    roomPick.blur(); // sinon ZQSD changent de salle au lieu de faire marcher Steve
    if (id) lab.goToRoom(id);
  } });
  const fillRoomPick = () => roomPick.replaceChildren(el('option', { value: '' }, t('lab.roomPick')),
    ...ROOMS.map((room) => el('option', { value: room.id }, localize(room.title))));
  fillRoomPick();
  const planButton = el('button', { type: 'button', class: 'btn', id: 'lab-plan', onclick: () => app.plan2d.open() }, t('plan.open'));
  const bar = el('div', { class: 'lab-bar' }, planButton, roomPick, roomButton, modeButton, viewButton);
  const touchButtons = el('div', { class: 'lab-touch-actions' },
    el('button', { type: 'button', class: 'btn btn-primary', id: 'lab-touch-console', onclick: () => act('console') }, t('lab.console')),
    el('button', { type: 'button', class: 'btn', id: 'lab-touch-select', onclick: () => act('select') }, t('lab.select')),
    el('button', { type: 'button', class: 'btn', id: 'lab-touch-grab', onclick: () => { if (build) build.grab(lab.target || lastTouched); } }, t('lab.grab')),
    el('button', { type: 'button', class: 'btn', id: 'lab-touch-rotate', onclick: () => { if (build) build.rotate(); } }, t('lab.rotate')));
  const knob = el('div', { class: 'lab-knob' });
  const joystick = el('div', { class: 'lab-joystick', 'aria-hidden': 'true' }, knob);
  const welcome = el('div', { class: 'lab-welcome', hidden: true, role: 'dialog' });
  const hud = el('div', { class: 'lab-hud', hidden: true },
    crosshair, card, resume, welcome,
    keys,
    touch ? joystick : null,
    touch ? touchButtons : null);
  sceneBox.append(hud, bar); // la barre reste visible en mode classique

  // ----------------------------------------------------------- fiche de l'objet visé
  function paintCard(target) {
    if (!lab.active) { card.hidden = true; return; }
    const holding = build && build.card(target);
    if (holding) {
      card.replaceChildren(el('strong', {}, holding.title), ...holding.lines.filter(Boolean).map((line) => el('p', { class: holding.ok ? 'lab-ok' : '' }, line)), el('p', { class: 'lab-hint' }, holding.hint));
      card.hidden = false;
      return;
    }
    if (!target || target.kind === 'surveillance') { card.hidden = true; return; }
    // La table à dessin se lit elle-même : une fiche par-dessus la cacherait.
    if (target.kind === 'planBoard') { card.hidden = true; return; }
    let title = ''; let lines = []; let hint = '';
    if (target.kind === 'device') {
      const def = sim.scenario.devices.find((d) => d.id === target.id);
      if (!def) { card.hidden = true; return; }
      const model = modelOf(def);
      const system = systemOf(def);
      const live = sim.device(def.id);
      const ips = live ? live.interfaces.filter((i) => i.ip).map((i) => `${i.name} ${i.ip}/${i.prefix}`) : [];
      title = `${def.name} — ${t(TYPE_KEYS[def.type] || 'info.type.host')}`;
      lines = [model ? model.name : '', model && (def.type !== 'switch' || model.os) && system ? t('lab.os', { os: system.name, dialect: system.dialect.toUpperCase() }) : '', ips.slice(0, 3).join(' · ')];
      hint = !hasConsole(def) ? t('lab.deviceNoConsole') : touch ? t('lab.deviceTouch') : t('lab.device');
    } else if (target.kind === 'planBoard') {
      title = t('plan.title');
      hint = t('lab.planBoard');
    } else if (target.kind === 'catalog') {
      const model = MODELS[target.model];
      title = model.name;
      lines = [localize(model.description)];
      hint = t('lab.catalog');
    } else if (target.kind === 'labFurniture') {
      title = localize(FURNITURE[target.furniture].name);
      lines = [localize(FURNITURE[target.furniture].description)];
      hint = t('lab.labFurniture');
    } else if (target.kind === 'fixture') {
      // Accessoire passif installé en baie (labLook.mjs) : il occupe ses U, hors du réseau simulé.
      const fixture = ((lab.layout && lab.layout.fixtures) || []).find((f) => f.id === target.id);
      const spec = fixture ? equipmentOf(fixture.look) : null;
      title = spec ? localize(spec.name) : target.id;
      lines = [spec ? localize(spec.description) : '', t('lab.fixtureNote')];
      hint = t('lab.fixtureHint');
    } else if (target.kind === 'furniture') {
      title = localize(FURNITURE[target.furniture].name);
      lines = [];
      hint = '';
    } else if (target.kind === 'cable') {
      const cable = CABLES[target.cable];
      title = cable.name;
      lines = [localize(cableSummary(target.cable)), localize(cable.description)];
      hint = t('lab.cable');
    } else if (target.kind === 'annexDoor') {
      title = lab.inEquipmentRoom ? t('lab.annexBack') : t('lab.annexDoor');
      hint = lab.inEquipmentRoom ? t('lab.annexExitHint') : t('lab.annexDoorHint');
    } else if (target.kind === 'equipment') {
      const spec = equipmentOf(target.id);
      title = spec ? localize(spec.name) : target.id;
      lines = [spec ? localize(spec.description) : '', target.u ? t('lab.equipmentRack', { rack: target.rack, u: target.u }) : t('lab.equipmentWhere', { where: target.where })];
      hint = t('lab.equipmentTake');
      if (spec && carriable(target.id)) lines.push(t(isFixture(target.id) ? 'lab.fixtureAdd' : 'lab.equipmentAdd'));
    } else if (target.kind === 'reel') {
      const reel = CABLE_REELS[target.id];
      title = reel ? localize(reel.name) : target.id;
      const cable = simCableOf(target.id); // le câble de la simulation qui lui correspond (Cat 6, fibre…)
      lines = reel ? [reel.kind] : [];
      if (cable && CABLES[cable]) lines.push(localize(cableSummary(cable)), t('lab.equipmentAdd'));
      hint = t('lab.equipmentTake');
    } else if (target.kind === 'rackBay' || target.kind === 'annexFloor') {
      const spec = equipmentOf(target.id);
      title = t('lab.equipmentHeld', { name: localize(spec.name) });
      lines = target.kind === 'rackBay' ? [t('lab.equipmentRack', { rack: target.rack, u: target.u })] : [];
      hint = target.fits ? t('lab.equipmentPut') : t('lab.equipmentNoPut');
    } else if (target.kind === 'packet') {
      const { packet } = target;
      title = packet.label;
      lines = [packet.ip ? `${packet.ip.src} → ${packet.ip.dst}` : packet.ipv6 ? `${packet.ipv6.src} → ${packet.ipv6.dst}` : `${packet.eth.src} → ${packet.eth.dst}`];
      hint = t('lab.packet');
    }
    const extra = build ? build.extraHint(target) : '';
    card.replaceChildren(...[el('strong', {}, title), ...lines.filter(Boolean).map((line) => el('p', {}, line)),
      hint ? el('p', { class: 'lab-hint' }, hint) : null, extra ? el('p', { class: 'lab-hint' }, extra) : null].filter(Boolean));
    card.hidden = false;
  }

  // ----------------------------------------------------------- actions
  function addFromCatalog(type, model) {
    if (!app.editor) return;
    const at = lab.spotAhead();
    let created = null;
    const add = (draft) => {
      const result = B.addDevice(draft, type, { model, position: B.freePosition(draft, at) });
      created = result.id;
      return result.draft;
    };
    // Premier ajout : le scénario affiché devient un brouillon de l'éditeur (une seule recharge).
    if (!app.editor.active) app.editor.start(add(B.draftFrom(sim.scenario)));
    else app.editor.change(add);
    if (created) toast(t('lab.added', { model: MODELS[model].name }));
  }

  /** Choisit le câble des prochains branchements (outil « Relier », bouton « Câbler » en VR). */
  function pickCable(id) {
    if (!CABLES[id]) return;
    if (app.editor && app.editor.setCable) app.editor.setCable(id);
    toast(t('lab.cableChosen', { cable: CABLES[id].name }));
  }

  /** `what` : 'select' | 'console' — sur la cible du viseur (ou celle passée). */
  function act(what, target = lab.target) {
    if (lab.inputPaused) return;
    if (target?.kind === 'surveillance' && !build?.held) { app.surveillance?.open(target); return; }
    if (!target && !(build && build.held)) target = lastTouched; // mains pleines : pas d'ancienne cible
    if (build && what !== 'console' && build.click(target)) { paintCard(lab.target); return; }
    if (!target) return;
    if (target.kind === 'catalog') { addFromCatalog(target.type, target.model); return; }
    if (target.kind === 'cable') { pickCable(target.cable); return; }
    if (target.kind === 'packet') {
      // Le contenu du paquet s'affiche dans l'inspecteur (onglet Lecture), champ par champ.
      if (document.pointerLockElement) document.exitPointerLock();
      if (app.selection) app.selection.select({ kind: 'packet', packet: target.packet });
      return;
    }
    if (target.kind === 'reel') {
      if (what === 'console' && CABLES[simCableOf(target.id)]) lab.carryToLab(target); // E : un câble de la simulation, dans les mains du labo
      return;
    }
    if (target.kind === 'labFurniture') {
      if (what === 'console') lab.carryToLab(target); // E : le meuble, dans les mains du labo
      return;
    }
    if (target.kind === 'equipment') {
      // E : l'emporter dans le labo, où il garde son apparence (labLook.mjs) ; il arrive dans les mains de Steve.
      const spec = equipmentOf(target.id);
      if (what === 'console' && spec && carriable(target.id)) lab.carryToLab(target);
      return;
    }
    if (target.kind !== 'device') return;
    if (app.selection) app.selection.select({ kind: 'device', id: target.id });
    if (what === 'console' && app.terminals) {
      if (document.pointerLockElement) document.exitPointerLock();
      app.terminals.open(target.id);
    }
  }

  const build = initLabBuild(app);
  lab.onTarget(paintCard);
  // Les mains pleines, la fiche suit ce qui change sans que la cible change (place au sol, U visé).
  let cardClock = 0;
  render.onFrame((dt) => {
    if (!build || !build.held || !lab.active) return;
    cardClock += dt;
    if (cardClock > 120) { cardClock = 0; paintCard(lab.target); }
  });
  let lastTouched = null;
  lab.onTap((hit) => {
    // Les mains pleines, un clic sans cible (on regarde le sol pour poser un meuble) pose quand même.
    if (!hit) { if (build && build.held) act('select', null); return; }
    // Sur écran tactile, toucher un équipement le vise : la fiche et les boutons suivent.
    if (touch && hit.kind === 'device') { paintCard(hit); lastTouched = hit; }
    act('select', hit);
  });

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (event.target && event.target.isContentEditable)) return;
    // L : du mode classique, retour au labo (dans le labo, la même touche ouvre le mode classique).
    if (!lab.active) {
      if (event.code === 'KeyL' && !(render.isPresenting && render.isPresenting())) lab.enter();
      return;
    }
    if (event.code === 'KeyE') act('console', lab.target || lastTouched);
    else if (event.code === 'KeyV') lab.toggleMode();
    else if (event.code === 'KeyG') lab.toggleEquipmentRoom();
    else if (event.code === 'KeyL') lab.exit();
    else if (event.code === 'KeyB' && app.tabs) {
      if (document.pointerLockElement) document.exitPointerLock();
      app.tabs.select('build');
    }
  });

  // ----------------------------------------------------------- joystick tactile
  let stick = null;
  joystick.addEventListener('pointerdown', (event) => {
    stick = { id: event.pointerId };
    joystick.setPointerCapture(event.pointerId);
    moveStick(event);
  });
  joystick.addEventListener('pointermove', (event) => { if (stick && stick.id === event.pointerId) moveStick(event); });
  const release = () => { stick = null; knob.style.transform = ''; lab.setMove(0, 0); };
  joystick.addEventListener('pointerup', release);
  joystick.addEventListener('pointercancel', release);
  function moveStick(event) {
    const rect = joystick.getBoundingClientRect();
    const radius = rect.width / 2;
    let x = (event.clientX - rect.left - radius) / radius;
    let y = (event.clientY - rect.top - radius) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
    lab.setMove(x, -y);
  }

  // ----------------------------------------------------------- états
  function paintMode(mode) {
    const on = !!mode;
    hud.hidden = !on;
    document.body.classList.toggle('in-lab', on);
    viewButton.textContent = on ? t('lab.exit') : t('lab.enter');
    viewButton.title = on ? t('lab.exitTitle') : t('lab.enterTitle');
    modeButton.hidden = !on;
    paintRoom();
    modeButton.textContent = mode === 'walk' ? t('lab.overview') : t('lab.walk');
    crosshair.hidden = mode !== 'walk';
    keys.textContent = touch ? t('lab.keysTouch') : t('lab.keys');
    keys.hidden = mode !== 'walk';
    joystick.hidden = mode !== 'walk';
    touchButtons.hidden = mode !== 'walk';
    paintResume();
    if (on && !welcomed && !(render.isPresenting && render.isPresenting())) showWelcome();
    if (!on) welcome.hidden = true;
  }
  function paintRoom() {
    const on = lab.active;
    const inside = lab.inEquipmentRoom;
    roomButton.hidden = !on;
    roomPick.hidden = !on;
    roomPick.title = t('lab.roomPickTitle');
    roomButton.textContent = inside ? t('lab.annexBack') : t('lab.annex');
    roomButton.title = inside ? t('lab.annexBackTitle') : t('lab.annexTitle');
  }
  function paintResume() {
    resume.hidden = touch || !lab.active || lab.mode !== 'walk' || document.pointerLockElement === render.domElement || !welcome.hidden;
  }
  document.addEventListener('pointerlockchange', paintResume);

  function showWelcome() {
    welcomed = true;
    welcome.replaceChildren(
      el('h2', {}, t('lab.welcomeTitle')),
      el('p', {}, t('lab.welcome')),
      el('div', { class: 'ed-row' },
        el('button', { type: 'button', class: 'btn btn-primary', id: 'lab-start', onclick: () => { welcome.hidden = true; paintResume(); } }, t('lab.start')),
        app.missions ? el('button', { type: 'button', class: 'btn', onclick: () => { welcome.hidden = true; paintResume(); app.missions.open(); } }, t('lab.missions')) : null));
    welcome.hidden = false;
  }

  function paintPoster() {
    const scenario = sim.scenario;
    if (scenario) lab.setPoster(localize(scenario.title) || '', localize(scenario.summary) || '');
  }

  lab.onMode(paintMode);
  // Steve revient de l'aile des équipements avec un modèle, un câble ou un meuble : il le tient, à installer dans le labo.
  lab.onCarry((carried) => {
    if (carried.furniture) {
      if (build) build.takeNewFurniture(carried.furniture);
      toast(t('lab.furnitureCarried', { name: localize(FURNITURE[carried.furniture].name) }));
    } else if (carried.cable) {
      if (build) build.takeCableInHand(carried.cable);
      toast(t('lab.cableChosen', { cable: CABLES[carried.cable].name }));
    } else if (carried.fixture) {
      if (build) build.takeFixture(carried.fixture);
      toast(t('lab.fixtureCarried', { name: lookName(carried.fixture, lang()) }));
    } else {
      // Matériel de marque : il garde son apparence, la simulation fait tourner son équivalent (labLook.mjs).
      if (build) build.takeNew(MODELS[carried.ref].type, carried.ref, carried.look || null);
      toast(t('lab.equipmentCarried', { name: carried.look ? `${lookName(carried.look, lang())} (${MODELS[carried.ref].name})` : MODELS[carried.ref].name }));
    }
  });
  // « Appliquer » sur la table à dessin du labo.
  lab.onPlan((from, drawn, run) => (run ? app.plan2d.ping(from, drawn, run.from, run.to) : app.plan2d.install(from, drawn)));
  lab.onNotice((code) => toast(t(`lab.notice.${code}`)));
  lab.onRoom(() => { paintRoom(); paintCard(lab.target); });
  paintMode(lab.active ? lab.mode : null); // libellé du bouton dès l'ouverture (mode classique avec ?classique)
  sim.on(Topics.SCENARIO_LOADED, paintPoster);
  onLangChange(() => {
    paintMode(lab.active ? lab.mode : null);
    resume.textContent = t('lab.resume');
    paintPoster();
    fillRoomPick();
    planButton.textContent = t('plan.open');
    paintCard(lab.target);
  });
  // L'application s'ouvre dans le laboratoire, sauf avec `?classique` (ou `?classic`) dans l'adresse.
  const params = new URLSearchParams(window.location.search);
  if (!params.has('classique') && !params.has('classic')) {
    const open = () => { if (!lab.active) { lab.enter(); paintPoster(); } };
    if (sim.scenario) open();
    else { const off = sim.on(Topics.SCENARIO_LOADED, () => { off(); open(); }); }
  }
  paintPoster();
  return { hud, act, addFromCatalog, pickCable, get build() { return build; } };
}
