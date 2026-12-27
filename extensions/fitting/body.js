// Тело: загрузка, скелет, движения, зоны, которые можно спрятать под доспехом.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
export const load = (url) => loader.loadAsync(url);

export const ZONES = {
  head: ['Голова', /^(Head|Neck)$/], torso: ['Корпус', /^(Spine|Chest|UpperChest|LeftShoulder|RightShoulder)$/], hips: ['Таз и подол', /^Hips$/],
  upperArm: ['Плечи', /UpperArm$/], lowerArm: ['Предплечья', /LowerArm$/], hand: ['Кисти', /Hand$/],
  upperLeg: ['Бёдра', /UpperLeg$/], lowerLeg: ['Голени', /LowerLeg$/], foot: ['Стопы', /(Foot|Toes)$/],
};

export class Body {
  static async open(item) {
    const gltf = await load(item.url);
    let mesh = null;
    gltf.scene.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
    if (!mesh) throw new Error('В модели нет скелета');
    return new Body(item, gltf.scene, mesh);
  }

  constructor(item, root, mesh) {
    Object.assign(this, { item, root, mesh, clips: new Map(), action: null, playing: false, speed: 1 });
    mesh.frustumCulled = false;
    mesh.skeleton.pose();
    this.bones = mesh.skeleton.bones;
    this.index = new Map(this.bones.map((b, i) => [b.name, i]));
    this.zoneOfBone = this.bones.map((b) => this.#zone(b));
    this.#measure();
    this.mixer = new THREE.AnimationMixer(root);
  }

  #zone(bone) {
    for (let b = bone; b?.isBone; b = b.parent) {
      for (const [id, [, test]] of Object.entries(ZONES)) if (test.test(b.name)) return id;
    }
    return 'torso';
  }

  // Точки тела без повторов (в позе покоя) и рамка каждой кости: по ним ставим детали и берём веса.
  #measure() {
    const g = this.mesh.geometry, p = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const seen = new Set();
    this.points = [];
    this.boxes = new Map();
    this.main = new Uint16Array(p.count);
    const box = new THREE.Box3();
    for (let i = 0; i < p.count; i++) {
      const w = [sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i)], b = [si.getX(i), si.getY(i), si.getZ(i), si.getW(i)];
      this.main[i] = b[w.indexOf(Math.max(...w))];
      const at = new THREE.Vector3().fromBufferAttribute(p, i), key = `${at.x.toFixed(5)},${at.y.toFixed(5)},${at.z.toFixed(5)}`;
      box.expandByPoint(at);
      const name = this.bones[this.main[i]].name;
      if (!this.boxes.has(name)) this.boxes.set(name, new THREE.Box3());
      this.boxes.get(name).expandByPoint(at);
      if (!seen.has(key)) { seen.add(key); this.points.push({ at, b, w }); }
    }
    this.box = box;
    this.height = box.max.y - box.min.y;
    this.fullIndex = g.index ? g.index.clone() : new THREE.BufferAttribute(Uint32Array.from({ length: p.count }, (_, i) => i), 1);
  }

  hide(zones) {
    const from = this.fullIndex, out = [];
    for (let i = 0; i < from.count; i += 3) {
      const v = [from.getX(i), from.getX(i + 1), from.getX(i + 2)];
      if (!v.every((k) => zones.has(this.zoneOfBone[this.main[k]]))) out.push(...v);
    }
    this.mesh.geometry.setIndex(out);
  }

  // Куда кость увела точку из позы покоя: мировая матрица кости × обратная привязка.
  moved(boneName) {
    const i = this.index.get(boneName);
    this.bones[i].updateWorldMatrix(true, false);
    return new THREE.Matrix4().multiplyMatrices(this.bones[i].matrixWorld, this.mesh.skeleton.boneInverses[i]);
  }

  async play(clip) {
    this.mixer.stopAllAction();
    this.action = null;
    this.mesh.skeleton.pose();
    if (!clip) { this.playing = false; return; }
    if (!this.clips.has(clip.name)) this.clips.set(clip.name, (await load(clip.url)).animations[0]);
    this.action = this.mixer.clipAction(this.clips.get(clip.name)).reset().play();
    this.playing = true;
  }

  get duration() { return this.action ? this.action.getClip().duration : 0; }
  get time() { return this.action ? this.action.time : 0; }
  seek(t) {
    if (!this.action) return;
    this.action.time = THREE.MathUtils.euclideanModulo(t, this.duration);
    this.mixer.update(0);
  }
  tick(dt) { if (this.playing && this.action) this.mixer.update(dt * this.speed); }
}
