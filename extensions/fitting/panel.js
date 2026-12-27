// Правая панель: всё, что можно настроить у выбранной детали. Числа — в сантиметрах для роста 2 м и в градусах.
import * as THREE from 'three';
import { ZONES } from './body.js';

const $ = (id) => document.getElementById(id);
const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad;
const ROWS = [
  ['x', 'Вбок', -120, 120, .5], ['y', 'Вверх', 0, 230, .5], ['z', 'Вперёд', -80, 80, .5],
  ['rx', 'Наклон', -180, 180, 1], ['ry', 'Поворот', -180, 180, 1], ['rz', 'Крен', -180, 180, 1],
  ['size', 'Размер, %', 10, 300, 1], ['sx', 'Ширина, %', 40, 200, 1], ['sy', 'Высота, %', 40, 200, 1], ['sz', 'Глубина, %', 40, 200, 1],
  ['grow', 'Припуск', -4, 8, .1],
];

export class Panel {
  constructor({ before, change, hides }) {
    Object.assign(this, { before, change, part: null, inputs: {} });
    for (const [id, label, min, max, step] of ROWS) {
      const row = document.createElement('label'), range = document.createElement('input'), number = document.createElement('input');
      row.className = 'slide';
      Object.assign(range, { type: 'range', min, max, step });
      Object.assign(number, { type: 'number', step });
      number.ariaLabel = label;
      row.append(label, range, number);
      $('sliders').append(row);
      this.inputs[id] = [range, number];
      for (const input of [range, number]) {
        input.addEventListener('pointerdown', () => this.before());
        input.addEventListener('keydown', (event) => { if (!event.repeat && !event.metaKey && !event.ctrlKey) this.before(); });
        input.addEventListener('input', () => { if (input.value !== '') this.#set(id, Number(input.value), input); });
      }
    }
    for (const [id, [label]] of Object.entries(ZONES)) {
      const row = document.createElement('label'), box = Object.assign(document.createElement('input'), { type: 'checkbox', value: id });
      row.className = 'check';
      row.append(box, label);
      $('hides').append(row);
      box.onchange = () => {
        this.before();
        this.part.data.hides = [...$('hides').querySelectorAll(':checked')].map((b) => b.value);
        hides();
      };
    }
    $('bone').onchange = () => { this.before(); this.part.data.bone = $('bone').value; this.change(); };
    $('skinned').onchange = () => { this.before(); this.part.data.skinned = $('skinned').checked; this.change(); };
    $('pair').onchange = () => { this.before(); this.part.data.pair = $('pair').checked; this.change(); };
  }

  bones(names, body) {
    this.body = body;
    $('bone').replaceChildren(...names.map((n) => Object.assign(document.createElement('option'), { value: n, textContent: n })));
  }

  get cm() { return 200 / this.body.height; }

  #read() {
    const { pos, rot, size, stretch, grow } = this.part.data, e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...rot), 'YXZ'), cm = this.cm;
    return {
      x: pos[0] * cm, y: (pos[1] - this.body.box.min.y) * cm, z: pos[2] * cm, rx: deg(e.x), ry: deg(e.y), rz: deg(e.z),
      size: size / this.base * 100, sx: stretch[0] * 100, sy: stretch[1] * 100, sz: stretch[2] * 100, grow: grow * cm,
    };
  }

  #set(id, value, from) {
    const d = this.part.data, now = this.#read(), cm = this.cm;
    now[id] = value;
    d.pos = [now.x / cm, now.y / cm + this.body.box.min.y, now.z / cm];
    if (id[0] === 'r') d.rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(now.rx), rad(now.ry), rad(now.rz), 'YXZ')).toArray();
    if (id === 'size') d.size = Math.max(value, 1) / 100 * this.base;
    d.stretch = [now.sx, now.sy, now.sz].map((v) => Math.max(v, 1) / 100);
    d.grow = now.grow / cm;
    this.change();
    this.#fill(from);
  }

  #fill(skip = null) {
    for (const [id, value] of Object.entries(this.#read())) {
      for (const input of this.inputs[id]) if (input !== skip) input.value = Math.round(value * 10) / 10;
    }
  }

  show(part) {
    $('right').hidden = !part;
    if (!part) { this.part = null; return; }
    if (part !== this.part) this.base = part.data.size;  // 100 % — размер, с которым деталь выбрали
    this.part = part;
    $('partName').textContent = part.data.name;
    $('bone').value = part.data.bone;
    $('skinned').checked = part.data.skinned;
    $('pair').checked = part.data.pair;
    $('hides').querySelectorAll('input').forEach((b) => { b.checked = part.data.hides.includes(b.value); });
    this.#fill();
  }
}
