// Примерочная: связывает тело, детали, сцену и панели.
import * as THREE from 'three';
import { Body } from './body.js';
import { Part, other } from './part.js';
import { SLOTS, place, fresh } from './slots.js';
import { Stage } from './stage.js';
import { Panel } from './panel.js';

const FPS = 30;
const $ = (id) => document.getElementById(id);
let library = { bodies: [], parts: [], outfits: [] }, body = null, parts = [], chosen = null, past = [], dirty = false;

const say = (text) => { $('message').textContent = text; clearTimeout(say.timer); say.timer = setTimeout(() => { $('message').textContent = ''; }, 6000); };
const guard = (work) => async (...args) => { try { await work(...args); } catch (error) { say(String(error.message || error)); console.error(error); } };
const state = () => JSON.stringify(parts.map((p) => p.data));
const remember = () => { past.push(state()); if (past.length > 60) past.shift(); dirty = true; };

const stage = new Stage($('canvas'), {
  onFrame: (dt) => { body?.tick(dt); clock(); },
  onPick: (part) => choose(part),
  onDrag: drag,
  onDrop: (part) => { if (part.data.skinned) part.build(); panel.show(part); },
});
stage.targets = () => parts.flatMap((p) => p.objects);

const panel = new Panel({
  before: remember,
  change: () => { chosen.build(); hide(); listParts(); },
  hides: () => { hide(); },
});

function hide() { body.hide(new Set(parts.filter((p) => p.data.visible).flatMap((p) => p.data.hides))); }

function choose(part) {
  chosen = part;
  panel.show(part);
  listParts();
}

// Мышь двигает деталь в мире, а место хранится в позе покоя: переводим сдвиг через кость, на которой она висит.
function drag(part, move) {
  if (move.first) remember();
  const d = part.data, moved = body.moved(move.mirror ? other(d.bone) : d.bone), flip = move.mirror ? new THREE.Vector3(-1, 1, 1) : new THREE.Vector3(1, 1, 1);
  const back = new THREE.Matrix3().setFromMatrix4(moved).invert();
  if (move.kind === 'move') {
    d.pos = new THREE.Vector3(...d.pos).add(move.shift.applyMatrix3(back).multiply(flip)).toArray();
  } else if (move.kind === 'turn') {
    const side = move.mirror ? -1 : 1, turn = (axis, angle) => new THREE.Quaternion().setFromAxisAngle(axis.clone().applyMatrix3(back).multiply(flip).normalize(), angle * side);
    d.rot = turn(move.up, move.dx * .01).multiply(turn(move.right, move.dy * .01)).multiply(new THREE.Quaternion(...d.rot)).normalize().toArray();
  } else {
    d.size *= Math.exp(-move.dy * .005);
  }
  part.build();
  panel.show(part);
}

function listParts() {
  $('empty').hidden = parts.length > 0;
  $('parts').replaceChildren(...parts.map((part) => {
    const row = document.createElement('li'), eye = document.createElement('button'), pick = document.createElement('button');
    eye.textContent = part.data.visible ? '●' : '○';
    eye.ariaLabel = part.data.visible ? 'Спрятать' : 'Показать';
    eye.onclick = () => { remember(); part.data.visible = !part.data.visible; part.build(); hide(); listParts(); };
    pick.className = 'pick';
    pick.textContent = `${part.data.name} · ${SLOTS[part.data.slot]?.label || ''}`;
    pick.ariaPressed = String(part === chosen);
    pick.onclick = () => choose(part);
    row.append(eye, pick);
    return row;
  }));
}

async function wear(list, keep = null) {
  const next = [];
  for (const data of list) {
    if (!body.index.has(data.bone)) { say(`Нет кости ${data.bone}: ${data.name} пропущена`); continue; }
    try { next.push(await Part.open(body, data)); } catch (error) { say(`${data.name}: ${error.message}`); }
  }
  parts.forEach((p) => p.clear());
  parts = next;
  hide();
  choose(parts[keep] || null);
}

async function setBody(item) {
  const data = parts.map((p) => p.data), clip = $('clips').querySelector('[aria-pressed=true]')?.textContent;
  parts.forEach((p) => p.clear());
  body = await Body.open(item);
  stage.show(body);
  panel.bones(body.bones.map((b) => b.name).filter((n) => !n.startsWith('bone_')), body);
  await wear(data);
  const rest = document.createElement('button');
  rest.textContent = 'покой';
  $('clips').replaceChildren(rest, ...item.clips.map((c) => Object.assign(document.createElement('button'), { textContent: c.name })));
  [...$('clips').children].forEach((button, i) => { button.onclick = guard(() => playClip(button, i ? item.clips[i - 1] : null)); });
  const start = [...$('clips').children].find((b) => b.textContent === (clip || 'idle')) || rest;
  start.click();
}

async function playClip(button, clip) {
  await body.play(clip);
  [...$('clips').children].forEach((b) => { b.ariaPressed = String(b === button); });
}

function clock() {
  if (!body) return;
  const all = Math.round(body.duration * FPS);
  $('frame').textContent = `${Math.round(body.time * FPS)} / ${all}`;
  $('play').textContent = body.playing ? 'Пауза' : 'Пуск';
  if (!$('scrub').matches(':active')) $('scrub').value = body.duration ? body.time / body.duration * 1000 : 0;
}

const step = (by) => { body.playing = false; body.seek((Math.round(body.time * FPS) + by) / FPS); };
$('play').onclick = () => { if (body.action) body.playing = !body.playing; };
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('scrub').oninput = () => { body.playing = false; body.seek($('scrub').value / 1000 * body.duration * .9999); };
$('speeds').append(...[1, .5, .25, .1].map((speed) => {
  const button = Object.assign(document.createElement('button'), { textContent: `${speed}×`, ariaPressed: String(speed === 1) });
  button.onclick = () => { body.speed = speed; [...$('speeds').children].forEach((b) => { b.ariaPressed = String(b === button); }); };
  return button;
}));
document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => stage.view(b.dataset.view); });

async function add(source) {
  const slot = $('slot').value, data = fresh(source, slot), part = await Part.open(body, { ...data, pos: [0, 0, 0], rot: [0, 0, 0, 1], size: 1, stretch: [1, 1, 1], visible: false });
  remember();
  Object.assign(part.data, place(body, slot, part.file, $('asInFile').checked), { visible: true });
  part.build();
  parts.push(part);
  choose(part);
}
$('add').onclick = guard(() => { const source = library.parts[$('source').value]; if (!source) throw new Error('Деталей пока нет: загрузи GLB'); return add(source); });
$('upload').onclick = () => $('file').click();
$('file').onchange = guard(async () => {
  const file = $('file').files[0];
  if (!file) return;
  const saved = await send(`part?name=${encodeURIComponent(file.name.replace(/\.glb$/i, ''))}`, file);
  await refresh();
  await add(saved);
  $('file').value = '';
});

$('remove').onclick = () => { remember(); chosen.clear(); parts = parts.filter((p) => p !== chosen); hide(); choose(null); };
$('refit').onclick = () => { remember(); Object.assign(chosen.data, place(body, chosen.data.slot, chosen.file)); chosen.build(); panel.show(chosen); };
const undo = guard(async () => { const last = past.pop(); if (last) await wear(JSON.parse(last), parts.indexOf(chosen)); });
$('undo').onclick = undo;
addEventListener('keydown', (event) => {
  if (event.target.matches('input:not([type=range]):not([type=checkbox]), select')) return;
  if ((event.metaKey || event.ctrlKey) && event.key === 'z') { event.preventDefault(); undo(); }
  if (event.key === ' ' && !event.target.matches('button')) { event.preventDefault(); $('play').click(); }
  if (event.key === 'ArrowLeft' && !event.target.matches('input')) step(-1);
  if (event.key === 'ArrowRight' && !event.target.matches('input')) step(1);
});
addEventListener('beforeunload', (event) => { if (dirty) event.preventDefault(); });

async function send(route, payload) {
  const answer = await fetch(`/api/ext/fitting/${route}`, { method: 'POST', body: payload });
  const result = await answer.json();
  if (!answer.ok) throw new Error(result.error);
  return result;
}
$('save').onclick = guard(async () => {
  const name = $('outfitName').value.trim();
  if (!name) { $('outfitName').focus(); throw new Error('Назови наряд'); }
  await send('outfit', JSON.stringify({ name, body: body.item.name, parts: parts.map((p) => p.data) }));
  dirty = false;
  await refresh(name);
  say(`Сохранено: ${name}`);
});

const option = (text, value) => Object.assign(document.createElement('option'), { textContent: text, value });
async function refresh(outfit = $('outfit').value) {
  const answer = await fetch('/api/ext/fitting');
  if (!answer.ok) throw new Error('Студия не знает примерочную: перезапусти ./lab');
  library = await answer.json();
  const source = $('source').value;
  $('source').replaceChildren(...library.parts.map((p, i) => option(p.from === 'детали' ? p.name : `${p.name} (${p.from})`, i)));
  if (source) $('source').value = source;
  $('outfit').replaceChildren(option('— без наряда —', ''), ...library.outfits.map((o) => option(o.name, o.name)));
  $('outfit').value = outfit || '';
}
$('outfit').onchange = guard(async () => {
  const outfit = library.outfits.find((o) => o.name === $('outfit').value);
  remember();
  await wear(structuredClone(outfit?.parts || []));
  $('outfitName').value = outfit?.name || '';
  dirty = false;
});
$('body').onchange = guard(() => setBody(library.bodies[$('body').value]));
$('slot').replaceChildren(...Object.entries(SLOTS).map(([id, s]) => option(s.label, id)));

guard(async () => {
  await refresh();
  if (!library.bodies.length) throw new Error('В студии нет модели со скелетом');
  $('body').replaceChildren(...library.bodies.map((b, i) => option(b.name, i)));
  await setBody(library.bodies[0]);
  const wanted = new URLSearchParams(location.search).get('outfit');
  if (wanted) { $('outfit').value = wanted; $('outfit').onchange(); }
})();
window.fitting = { get parts() { return parts; }, get body() { return body; }, stage };  // для проверки из консоли
