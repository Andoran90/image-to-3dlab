// Деталь на теле: жёстко на кости или тянется вместе с телом. Место хранится в позе покоя, поэтому не зависит от движения.
import * as THREE from 'three';
import { load } from './body.js';

const files = new Map();
export const other = (bone) => bone.startsWith('Left') ? 'Right' + bone.slice(4) : bone.startsWith('Right') ? 'Left' + bone.slice(5) : bone;

// Сетки файла в одной системе координат, со сглаженными нормалями для припуска.
async function open(url) {
  if (!files.has(url)) files.set(url, (async () => {
    const { scene } = await load(url);
    scene.updateMatrixWorld(true);
    const meshes = [], box = new THREE.Box3();
    scene.traverse((o) => {
      if (!o.isMesh || o.name.startsWith('Icosphere')) return;
      const geometry = o.geometry.clone();
      for (const extra of ['skinIndex', 'skinWeight']) geometry.deleteAttribute(extra);
      if (!o.isSkinnedMesh) geometry.applyMatrix4(o.matrixWorld);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      box.union(geometry.boundingBox);
      meshes.push({ geometry, material: o.material, soft: soften(geometry) });
    });
    if (!meshes.length) throw new Error('В файле нет сетки');
    return { meshes, box, center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) };
  })());
  return files.get(url);
}

function soften(geometry) {
  const p = geometry.attributes.position, n = geometry.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    keys.push(key);
    if (!sum.has(key)) sum.set(key, new THREE.Vector3());
    sum.get(key).add(new THREE.Vector3().fromBufferAttribute(n, i));
  }
  for (const v of sum.values()) v.normalize();
  return keys.map((k) => sum.get(k));
}

export class Part {
  static async open(body, data) { return new Part(body, data, await open(data.url)); }

  constructor(body, data, file) {
    Object.assign(this, { body, data, file, objects: [] });
    this.build();
  }

  matrix(mirror = false) {
    const { pos, rot, size, stretch } = this.data;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion(...rot), new THREE.Vector3(...stretch).multiplyScalar(size));
    return mirror ? new THREE.Matrix4().makeScale(-1, 1, 1).multiply(m) : m;
  }

  build() {
    this.clear();
    if (!this.data.visible) return;
    for (const mirror of this.data.pair ? [false, true] : [false]) {
      for (const source of this.file.meshes) this.objects.push(this.data.skinned ? this.#skinned(source, mirror) : this.#rigid(source, mirror));
    }
  }

  // Геометрия вокруг середины детали, раздутая на припуск.
  #shape(source) {
    const geometry = source.geometry.clone(), p = geometry.attributes.position, c = this.file.center, grow = this.data.grow / this.data.size;
    for (let i = 0; i < p.count; i++) {
      const n = source.soft[i];
      p.setXYZ(i, p.getX(i) - c.x + n.x * grow, p.getY(i) - c.y + n.y * grow, p.getZ(i) - c.z + n.z * grow);
    }
    geometry.boundingBox = geometry.boundingSphere = null;  // границы из файла уже не те: по ним деталь пропадала из кадра
    return geometry;
  }

  #rigid(source, mirror) {
    const bone = mirror ? other(this.data.bone) : this.data.bone, i = this.body.index.get(bone);
    const mesh = new THREE.Mesh(this.#shape(source), source.material);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.multiplyMatrices(this.body.mesh.skeleton.boneInverses[i], this.matrix(mirror));
    this.body.bones[i].add(mesh);
    return this.#mark(mesh, mirror);
  }

  #skinned(source, mirror) {
    const geometry = this.#shape(source), matrix = this.matrix(mirror);
    geometry.applyMatrix4(matrix);
    if (matrix.determinant() < 0) {  // зеркало выворачивает грани
      const index = geometry.index ? [...geometry.index.array] : Array.from({ length: geometry.attributes.position.count }, (_, i) => i);
      for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      geometry.setIndex(index);
    }
    this.#borrowWeights(geometry);
    const mesh = new THREE.SkinnedMesh(geometry, source.material);
    mesh.frustumCulled = false;
    this.body.mesh.parent.add(mesh);
    mesh.bind(this.body.mesh.skeleton, new THREE.Matrix4());
    return this.#mark(mesh, mirror);
  }

  // Вес точки — от четырёх ближайших точек тела.
  #borrowWeights(geometry) {
    const p = geometry.attributes.position, near = this.body.points, known = new Map();
    const index = new Uint16Array(p.count * 4), weight = new Float32Array(p.count * 4), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const key = `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`;
      if (!known.has(key)) {
        const best = [];
        for (const q of near) {
          const d = q.at.distanceToSquared(v);
          if (best.length < 4 || d < best[3][0]) { best.push([d, q]); best.sort((a, b) => a[0] - b[0]); best.length = Math.min(best.length, 4); }
        }
        const sum = new Map();
        for (const [d, q] of best) q.w.forEach((w, k) => w && sum.set(q.b[k], (sum.get(q.b[k]) || 0) + w / (Math.sqrt(d) + 1e-4)));
        const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((s, [, w]) => s + w, 0);
        known.set(key, top.map(([b, w]) => [b, w / all]));
      }
      known.get(key).forEach(([b, w], k) => { index[i * 4 + k] = b; weight[i * 4 + k] = w; });
    }
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  }

  #mark(mesh, mirror) { Object.assign(mesh.userData, { part: this, mirror }); return mesh; }

  clear() {
    for (const o of this.objects) { o.removeFromParent(); o.geometry.dispose(); }
    this.objects = [];
  }
}
