import * as THREE from 'three';
import { inkMat, type Role } from './ink';

const ball = new THREE.SphereGeometry(1, 24, 18);
const part = (role: Role, s: [number, number, number], p: [number, number, number], parent: THREE.Object3D, flat = false) => {
  const m = new THREE.Mesh(ball, inkMat({ role, flat })); m.scale.set(...s); m.position.set(...p); parent.add(m); return m;
};
export function makeHare(scarf: Role = 'accent') {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  part('paper', [0.5, 0.52, 0.72], [0, 0.62, 0], body);
  part('paper', [0.22, 0.22, 0.22], [0, 0.72, -0.74], body);
  const head = new THREE.Group(); head.position.set(0, 1.12, 0.5); body.add(head);
  part('paper', [0.4, 0.38, 0.44], [0, 0.12, 0.08], head);
  for (const x of [-0.27, 0.27]) part('ink', [0.075, 0.1, 0.075], [x, 0.18, 0.38], head, true);
  part('shade', [0.07, 0.05, 0.05], [0, 0.08, 0.52], head, true);
  const ears = [-0.17, 0.17].map((x) => {
    const e = new THREE.Group(); e.position.set(x, 0.42, -0.04); e.rotation.z = -x * 0.9; head.add(e);
    part('paper', [0.13, 0.56, 0.08], [0, 0.48, 0], e); part('accent', [0.07, 0.4, 0.05], [0, 0.46, 0.05], e, true); return e;
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.11, 10, 24), inkMat({ role: scarf })); ring.rotation.x = Math.PI / 2 - 0.35; ring.position.set(0, 0.98, 0.3); body.add(ring);
  const tail = new THREE.Group(); tail.position.set(0.16, 1, 0.1); body.add(tail); part(scarf, [0.13, 0.07, 0.42], [0, 0, -0.36], tail);
  const feet = [-0.3, 0.3].flatMap((x) => [part('paper', [0.17, 0.14, 0.36], [x, 0.14, -0.22], root), part('paper', [0.12, 0.13, 0.18], [x * 0.75, 0.13, 0.5], root)]);
  let flop = 0, vel = 0, last = 0;
  return {
    root, body, head,
    /** phase: position in the hop (0 to 1), lift: height of the hop, go: 0 standing, 1 running */
    pose(lift: number, phase: number, go: number, t: number, dt: number) {
      const up = (lift - last) / Math.max(dt, 0.001); last = lift;
      vel += (-up * 0.09 - flop * 90 - vel * 9) * Math.min(dt, 0.03) + -up * 0.012; flop = Math.max(-1.1, Math.min(1.1, flop + vel * Math.min(dt, 0.03)));
      const land = go * Math.max(0, 1 - lift * 3.2), breathe = Math.sin(t * 2.4) * 0.02 * (1 - go);
      body.scale.set(1 + land * 0.14, 1 - land * 0.2 + breathe, 1 + land * 0.1 - lift * 0.05); body.rotation.x = -Math.cos(phase * Math.PI) * 0.28 * go;
      ears.forEach((e, i) => { e.rotation.x = -0.18 - 0.5 * go + flop + (i ? 1 : -1) * Math.sin(t * 1.3) * 0.05; });
      tail.rotation.x = 0.5 - 0.5 * go + flop * 0.5; tail.rotation.y = Math.sin(t * 7) * 0.3 * (0.3 + go);
      feet.forEach((f, i) => { f.rotation.x = go * (i % 2 ? -1 : 1) * Math.sin(phase * Math.PI) * 0.9; f.position.y = 0.14 + go * lift * 0.12; });
      head.rotation.y = (1 - go) * Math.sin(t * 0.7) * 0.35; head.rotation.x = -body.rotation.x * 0.7;
    },
  };
}
