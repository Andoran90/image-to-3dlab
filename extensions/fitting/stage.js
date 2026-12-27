// Сцена: камера, свет, пол и перетаскивание деталей мышью.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export class Stage {
  constructor(canvas, { onFrame, onPick, onDrag, onDrop }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x34302e);
    this.camera = new THREE.PerspectiveCamera(28, 1, .05, 60);
    this.controls = new OrbitControls(this.camera, canvas);
    const key = new THREE.DirectionalLight(0xffffff, 2.2), back = new THREE.DirectionalLight(0xffffff, 1);
    key.position.set(2, 4, 4); back.position.set(-3, 3, -4);
    this.grid = new THREE.GridHelper(6, 24, 0x6b5a50, 0x463c36);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b625c, 1.7), key, back, this.grid);
    this.ray = new THREE.Raycaster();
    this.targets = () => [];
    this.#drag(onPick, onDrag, onDrop);
    let last = performance.now();
    this.renderer.setAnimationLoop((now) => {
      const dt = Math.min((now - last) / 1000, .1);
      last = now;
      this.#fit();
      onFrame(dt);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    });
    this.view(42);
  }

  #fit() {
    const { clientWidth: w, clientHeight: h } = this.canvas, size = this.renderer.getSize(new THREE.Vector2());
    if (!w || !h || (size.x === w && size.y === h)) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // Тело ростом 2 м, ноги на полу.
  show(body) {
    if (this.body) this.scene.remove(this.body.root);
    this.body = body;
    body.root.scale.setScalar(2 / body.height);
    body.root.position.set(0, -body.box.min.y * 2 / body.height, 0);
    this.scene.add(body.root);
  }

  view(angle) {
    const game = angle === 'game', a = THREE.MathUtils.degToRad(game ? 20 : Number(angle)), tilt = game ? THREE.MathUtils.degToRad(50) : .06, far = game ? 26 : 6.2, middle = .8;  // чуть ниже середины: снизу проигрыватель
    this.controls.target.set(0, middle, 0);
    this.camera.position.set(Math.sin(a) * Math.cos(tilt) * far, middle + Math.sin(tilt) * far, Math.cos(a) * Math.cos(tilt) * far);
  }

  hit(event) {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((event.clientX - r.left) / r.width * 2 - 1, 1 - (event.clientY - r.top) / r.height * 2), this.camera);
    return this.ray.intersectObjects(this.targets(), false)[0];
  }

  #drag(onPick, onDrag, onDrop) {
    let held = null;
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.button) return;
      const hit = this.hit(event);
      if (!hit) return;
      held = { part: hit.object.userData.part, mirror: hit.object.userData.mirror, depth: hit.distance, x: event.clientX, y: event.clientY, moved: false };
      this.controls.enabled = false;
      this.canvas.setPointerCapture(event.pointerId);
      onPick(held.part);
    }, true);
    this.canvas.addEventListener('pointermove', (event) => {
      if (!held) return;
      const dx = event.clientX - held.x, dy = event.clientY - held.y;
      if (!held.moved && Math.hypot(dx, dy) < 3) return;
      Object.assign(held, { x: event.clientX, y: event.clientY });
      const first = !held.moved;
      held.moved = true;
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      const pixel = 2 * held.depth * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / this.canvas.clientHeight;
      onDrag(held.part, {
        first, mirror: held.mirror, dx, dy, right, up,
        kind: event.shiftKey ? 'turn' : event.altKey ? 'size' : 'move',
        shift: right.clone().multiplyScalar(dx * pixel).addScaledVector(up, -dy * pixel),
      });
    });
    const drop = () => {
      if (!held) return;
      this.controls.enabled = true;
      if (held.moved) onDrop(held.part);
      held = null;
    };
    this.canvas.addEventListener('pointerup', drop);
    this.canvas.addEventListener('pointercancel', drop);
  }
}
