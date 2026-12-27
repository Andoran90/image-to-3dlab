// Места на теле: к какой кости крепить, парная ли деталь, где и какого размера её поставить сначала.
import * as THREE from 'three';

export const SLOTS = {
  hair: { label: 'Волосы', bone: 'Head', on: ['Head'], fill: 1.1 },
  helmet: { label: 'Шлем, рога', bone: 'Head', on: ['Head'], fill: 1.25 },
  chest: { label: 'Нагрудник', bone: 'UpperChest', on: ['Spine', 'Chest', 'UpperChest', 'LeftShoulder', 'RightShoulder'], fill: 1.12, skinned: true },
  belt: { label: 'Пояс', bone: 'Hips', on: ['Hips'], fill: 1.08 },
  skirt: { label: 'Юбка, набедренник', bone: 'Hips', on: ['Hips', 'LeftUpperLeg', 'RightUpperLeg'], fill: 1.05, skinned: true },
  shoulder: { label: 'Наплечник', bone: 'LeftUpperArm', on: ['LeftUpperArm'], fill: 1.05, pair: true },
  bracer: { label: 'Наруч', bone: 'LeftLowerArm', on: ['LeftLowerArm'], fill: 1.12, pair: true },
  glove: { label: 'Перчатка', bone: 'LeftHand', on: ['LeftHand'], fill: 1.3, pair: true },
  thigh: { label: 'Поножи: бедро', bone: 'LeftUpperLeg', on: ['LeftUpperLeg'], fill: 1.08, pair: true },
  shin: { label: 'Поножи: голень', bone: 'LeftLowerLeg', on: ['LeftLowerLeg'], fill: 1.08, pair: true },
  boot: { label: 'Сапог', bone: 'LeftFoot', on: ['LeftFoot', 'LeftToes'], fill: 1.12, pair: true },
  weapon: { label: 'Оружие в правой руке', bone: 'RightHand', on: ['RightHand'], tall: .52 },
  shield: { label: 'Щит на левой руке', bone: 'LeftLowerArm', on: ['LeftLowerArm'], tall: .46 },
};
export const FILE_HEIGHT = 1.85, FILE_CHEST = .04;  // рост тела и глубина его груди (м), под которые сделаны детали с местом в файле

const round = (v) => v.toArray().slice(0, 3);

// Новая деталь: по рамке костей места или как стоит в файле.
export function place(body, slot, file, asInFile = false) {
  const s = SLOTS[slot];
  if (asInFile) {
    const size = body.height / FILE_HEIGHT, at = file.center.clone().multiplyScalar(size);
    at.y += body.box.min.y;
    at.z += body.boxes.get('UpperChest').getCenter(new THREE.Vector3()).z - FILE_CHEST * size;
    return { pos: round(at), rot: [0, 0, 0, 1], size, stretch: [1, 1, 1] };
  }
  const box = new THREE.Box3();
  for (const name of s.on) if (body.boxes.has(name)) box.union(body.boxes.get(name));
  const want = box.getSize(new THREE.Vector3()), have = file.size;
  const size = s.tall ? s.tall * body.height / Math.max(have.x, have.y, have.z)
    : s.fill * Math.cbrt((want.x / have.x) * (want.y / have.y) * (want.z / have.z));
  // Доспех облегает: вытягиваем по осям под тело, но не до неузнаваемости.
  const stretch = s.tall ? [1, 1, 1] : ['x', 'y', 'z'].map((a) => THREE.MathUtils.clamp(s.fill * want[a] / (have[a] * size), .75, 1.45));
  return { pos: round(box.getCenter(new THREE.Vector3())), rot: [0, 0, 0, 1], size, stretch };
}

export const fresh = (part, slot) => ({
  name: part.name, url: part.url, slot, bone: SLOTS[slot].bone, skinned: !!SLOTS[slot].skinned, pair: !!SLOTS[slot].pair, grow: 0, hides: [], visible: true,
});
