import { Quaternion } from 'three/src/math/Quaternion.js';
import { Vector3 } from 'three/src/math/Vector3.js';

export const colors = {
  C: '#354766', H: '#e2e9f0', O: '#e84a45', N: '#326ae2', P: '#d67626',
  F: '#47ae91', Cl: '#37a171', Br: '#a24638', I: '#8062ba', S: '#e5b83f',
  B: '#d47785', Si: '#b39270', Fe: '#bc6150', Na: '#836bbc', Cu: '#c97b42',
};
export const elementColor = symbol => colors[symbol] || '#668594';

export function turn(rotation, pitch, yaw, roll = 0) {
  const q = new Quaternion().fromArray(rotation);
  for (const [axis, angle] of [[[1,0,0], pitch], [[0,1,0], yaw], [[0,0,1], roll]]) {
    if (angle) q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(...axis), angle));
  }
  return q.normalize().toArray();
}

export function initialView(key, structure) {
  const q = [0,0,0,1];
  const rotation = key === 'compound:cyclohexane' ? turn(turn(q, 0, 0, .53), -1.21, 0, -.11)
    : key === 'compound:caffeine' ? turn(q, -.51, .22, .21)
    : turn(q, -.32, .23, -.12);
  return { mode: structure.dimension === 3 ? '3d' : '2d', style: 'ball', zoom: 1, rotation, labels: false };
}

export function frameFor(structure, view, width, height) {
  const flat = view.mode === '2d';
  const points = flat ? structure.layout : structure.atoms;
  const center = new Vector3();
  const spans = [];
  for (const axis of ['x','y','z']) {
    const values = points.map(p => p[axis] || 0);
    const lo = Math.min(...values), hi = Math.max(...values);
    center[axis] = (lo + hi) / 2;
    spans.push(hi - lo);
  }
  const q = new Quaternion().fromArray(view.rotation);
  let radius = 0;
  const coords = new Map(points.map(p => {
    const pos = new Vector3(p.x, p.y, p.z || 0).sub(center);
    radius = Math.max(radius, pos.length());
    return [p.id, flat ? pos : pos.applyQuaternion(q)];
  }));
  const fit = Math.min(width / (spans[0] + 1.28), height / (spans[1] + 1.28));
  const scale = view.zoom * (flat ? Math.min(fit, 132)
    : Math.min(width / (2 * radius + 1.25), height / (1.55 * radius + 1.24), 150));
  const atoms = structure.atoms.map(atom => {
    const p = coords.get(atom.id);
    const size = atom.element === 'H' ? .23 : .39;
    const r = (flat ? .23 : view.style === 'stick' ? .14 : view.style === 'space' ? size * 2.5 : size) * scale;
    return { ...atom, x: width / 2 + p.x * scale, y: height / 2 - p.y * scale, z: p.z * scale,
      r, color: elementColor(atom.element) };
  });
  const byId = new Map(atoms.map(a => [a.id, a]));
  const bonds = structure.bonds.map(b => ({ ...b, start: byId.get(b.a), end: byId.get(b.b) }));
  return { width, height, scale, atoms, byId, bonds, flat };
}
