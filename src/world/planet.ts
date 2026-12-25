import * as THREE from 'three';
import { FRAG_COMMON, R, VERT_COMMON, shared } from './ink';

const V = THREE.Vector3;
export const dirOf = (lon: number, lat: number) => {
  const a = (lon * Math.PI) / 180, b = (lat * Math.PI) / 180;
  return new V(Math.cos(b) * Math.sin(a), Math.sin(b), Math.cos(b) * Math.cos(a));
};
export const NOSE = dirOf(0, -2), EYES = [dirOf(-19.5, 13.8), dirOf(19.5, 13.8)], MOUTH = dirOf(0, -25);
export const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);

const rnd = seeded(77);
const craters = Array.from({ length: 34 }, () => {
  const d = new V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
  return { d, r: 0.07 + rnd() * rnd() * 0.17 };
}).filter((c) => c.d.angleTo(dirOf(0, -4)) > 0.95 + c.r);
const lumps: [THREE.Vector3, number, number][] = [[NOSE, 0.2, 5.2], [dirOf(-35, -9), 0.26, 2.2], [dirOf(35, -9), 0.26, 2.2], [dirOf(0, -58), 0.3, 1.8]];
let pads: THREE.Vector3[] = [];
export const setPads = (p: THREE.Vector3[]) => { pads = p; };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Ground height above the sphere. The hare, the props and the mesh all use this one function. */
export function height(d: THREE.Vector3) {
  let flat = 1;
  for (const p of pads) { const c = d.dot(p); if (c > 0.95) flat *= smooth(0.11, 0.21, Math.acos(Math.min(1, c))); }
  let h = 0;
  if (flat > 0) {
    h = 0.45 * Math.sin(d.x * 7 + 1) * Math.sin(d.y * 6 + 2) + 0.35 * Math.sin(d.z * 9 + d.x * 4);
    for (const c of craters) {
      const cos = d.dot(c.d); if (cos < 0.9) continue;
      const x = Math.acos(Math.min(1, cos)) / c.r; if (x > 1.9) continue;
      h += c.r * 9 * ((x < 1 ? (x * x - 1) * 1.1 : 0) + 0.55 * Math.exp(-((x - 1) ** 2) * 14));
    }
  }
  h *= flat;
  for (const [l, r, a] of lumps) { const cos = d.dot(l); if (cos > 0.9) { const x = Math.acos(Math.min(1, cos)) / r; if (x < 1) h += a * (1 - x * x) ** 2; } }
  return h;
}

export const face = { uLid: { value: 1 }, uJoy: { value: 0 }, uOpen: { value: 0 }, uGaze: { value: new THREE.Vector2() }, uBlush: { value: 0.75 } };

export function makePlanet() {
  const g = new THREE.SphereGeometry(1, 320, 200), pos = g.attributes.position, nor = g.attributes.normal;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...shared, ...face },
    vertexShader: VERT_COMMON + /* glsl */ `out vec3 vN, vP; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(wobble(position), 1.); }`,
    fragmentShader: FRAG_COMMON + /* glsl */ `
      in vec3 vN, vP; uniform float uLid, uJoy, uOpen, uBlush; uniform vec2 uGaze;
      float soft; float aa(float d){ return 1. - smoothstep(-soft, soft, d); }
      void main(){
        vec3 n = normalize(vN), d = normalize(vP); soft = max(length(fwidth(d)) * .6, 1e-5); float h = length(vP) - ${R}.;
        float l = lit(n), t1 = acos(clamp(dot(d, normalize(vec3(.28, 1., .12))), -1., 1.)) * ${R}. + h * 1.3;
        float t2 = acos(clamp(dot(d, normalize(vec3(1., -.35, .2))), -1., 1.)) * ${R}. - h;
        vec3 c = print3(uPal[1], uPal[2], l, t1, t2);
        if (d.z > .1) {
          vec2 p = vec2(atan(d.x, d.z), asin(d.y));
          float s = p.x < 0. ? -1. : 1.;
          c = mix(c, uPal[4], lines(t2 * 1.2, smoothstep(.2, .02, length(vec2(abs(p.x) - .64, p.y + .17))) * uBlush));
          // eyes
          vec2 e = p - vec2(s * .34, .24); float k = 1. - e.x * e.x / .0289;
          if (k > 0.) {
            float H = .205 * sqrt(k), sq = .5 - .5 * cos(3.14159 * uJoy);
            float lo = mix(-H, H * .95, sq), hi = max(lo, mix(H, -H * .72, uLid));
            float in_ = aa(max(lo - e.y, e.y - hi)) * step(.002, hi - lo);
            vec2 q = e - uGaze * vec2(.055, .075); float r = length(q);
            vec3 w = uPal[5]; w = mix(w, uPal[2], aa(r - .1)); w = mix(w, uPal[3], aa(r - .068)); w = mix(w, uPal[5], aa(length(q - vec2(-.03, .035)) - .022));
            c = mix(c, w, in_);
            float rim = min(abs(e.y - lo), abs(e.y - hi)) - mix(.011, .02, max(uLid, sq));
            c = mix(c, uPal[3], aa(rim));
          }
          vec2 b = vec2(e.x, e.y - .3 - .05 * uOpen + .05 * uLid + e.x * s * .25); float bk = 1. - b.x * b.x / .03;
          if (bk > 0.) c = mix(c, uPal[3], aa(abs(b.y - .05 * bk) - .022 * sqrt(bk)));
          // mouth
          vec2 m = p - vec2(0., -.33); float W = .46 + .06 * uOpen, q = 1. - m.x * m.x / (W * W);
          if (q > 0.) {
            float up = -.13 * q, dn = -(.13 + .42 * uOpen) * q, in_ = aa(max(dn - m.y, m.y - up)) * step(.01, uOpen);
            vec3 w = uPal[3]; vec2 tg = m - vec2(0., -(.13 + .42 * uOpen) - .02);
            w = mix(w, uPal[2], aa(length(tg * vec2(.62, 1.)) - .2 * uOpen)); w = mix(w, uPal[3], aa(abs(tg.x) - .005) * step(tg.y, .13 * uOpen));
            float gap = abs(fract(m.x / .105 + .5) - .5) * .105;
            float th = max(m.y - up, up - .085 * sqrt(q) - m.y); w = mix(w, uPal[5], aa(max(th, .006 - gap)) * smoothstep(.08, .2, uOpen));
            c = mix(c, w, in_);
            c = mix(c, uPal[3], aa(min(abs(m.y - up), abs(m.y - dn)) - .014));
          }
          vec2 dm = vec2(abs(m.x) - W, m.y); c = mix(c, uPal[3], aa(abs(length(dm + vec2(.04, 0.)) - .055) - .011) * step(0., dm.x + .03));
        }
        oColor = vec4(c, 1.); oNormal = vec4(n * .5 + .5, .05);
      }`,
  }));
  mesh.frustumCulled = false;
  const base = Array.from({ length: pos.count }, (_, i) => new V().fromBufferAttribute(pos, i).normalize());
  const reshape = () => {
    const a = new V(), b = new V(), t = new V(), s = new V(), p = new V(), E = 0.004;
    base.forEach((d, i) => {
      t.set(-d.z, 0, d.x); if (t.lengthSq() < 1e-6) t.set(1, 0, 0); t.normalize(); s.crossVectors(d, t);
      const at = (o: THREE.Vector3) => (o.normalize(), o.multiplyScalar(R + height(o)));
      p.copy(d).multiplyScalar(R + height(d)); at(a.copy(d).addScaledVector(t, E)).sub(p); at(b.copy(d).addScaledVector(s, E)).sub(p);
      a.cross(b).normalize(); if (a.dot(d) < 0) a.negate();
      pos.setXYZ(i, p.x, p.y, p.z); nor.setXYZ(i, a.x, a.y, a.z);
    });
    pos.needsUpdate = nor.needsUpdate = true;
  };
  return { mesh, reshape };
}

/** Plants and stones that lean away from the hare. */
export function makeScatter(avoid: (d: THREE.Vector3) => boolean) {
  const group = new THREE.Group(), rnd = seeded(9), m = new THREE.Matrix4(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), up = new V(0, 1, 0), s = new V();
  const spots = (n: number, size: (k: number) => number) => {
    const out: THREE.Matrix4[] = [];
    for (let tries = 0; out.length < n && tries < n * 8; tries++) {
      const d = new V(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize(); if (avoid(d)) continue;
      const k = size(rnd()); q.setFromUnitVectors(up, d); spin.setFromAxisAngle(up, rnd() * 6.3); q.multiply(spin);
      out.push(new THREE.Matrix4().compose(d.clone().multiplyScalar(R + height(d) - 0.05), q, s.setScalar(k)));
    }
    return out;
  };
  return { group, spots, add: (geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Matrix4[]) => {
    const im = new THREE.InstancedMesh(geo, mat, at.length); at.forEach((x, i) => im.setMatrixAt(i, m.copy(x))); im.frustumCulled = false; group.add(im); return im;
  } };
}
