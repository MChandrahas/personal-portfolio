// Everything is printed with six inks. Swapping the inks reprints the whole world.
import * as THREE from 'three';
import type { Inks } from '../content';

THREE.ColorManagement.enabled = false;
export const R = 40;
export const PAPER = '#FFFCF2';
export type Role = 'sky' | 'moon' | 'shade' | 'ink' | 'accent' | 'paper';
const ROLES: Role[] = ['sky', 'moon', 'shade', 'ink', 'accent', 'paper'];
const SHADOW: Record<Role, Role> = { sky: 'ink', moon: 'shade', shade: 'ink', ink: 'ink', accent: 'ink', paper: 'accent' };

export const SUN = new THREE.Vector3(-0.62, 0.55, 0.56).normalize();
export const pal = ROLES.map(() => new THREE.Color());
export const shared = {
  uPal: { value: pal }, uTime: { value: 0 }, uLaugh: { value: 0 }, uSun: { value: SUN },
  uHare: { value: new THREE.Vector3(0, R, 0) }, uPx: { value: 1 },
};
export const setInks = (i: Inks, k = 1) => {
  [i.sky, i.moon, i.shade, i.ink, i.accent, PAPER].forEach((hex, n) => pal[n].lerp(tmp.set(hex), k));
};
const tmp = new THREE.Color();

export const VERT_COMMON = /* glsl */ `
uniform float uTime, uLaugh; uniform vec3 uHare;
// A laugh rolls out from the mouth and lifts everything standing on the moon.
vec3 wobble(vec3 w){
  vec3 d = normalize(w);
  float a = acos(clamp(dot(d, vec3(0., -.33, .944)), -1., 1.));
  return w + d * uLaugh * sin(a * 9. - uTime * 14.) * 1.1 * smoothstep(.0, .5, a) * (1. - a * .22);
}`;

export const FRAG_COMMON = /* glsl */ `
precision highp float;
layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oNormal;
uniform vec3 uPal[6]; uniform vec3 uSun; uniform float uTime, uPx;
// Engraved lines that stick to the surface but keep the same spacing on screen, near or far.
float lines(float t, float cover){
  float w = max(fwidth(t), 1e-5), lv = log2(w * 6.5 * uPx), f = fract(lv), s = exp2(floor(lv));
  float e = abs(t / (2. * s) - floor(t / (2. * s) + .5)) * 2., aa = w / s * .8;
  float even = 1. - smoothstep(-aa, aa, e - cover * (1. + f) * .5);
  float odd = 1. - smoothstep(-aa, aa, (1. - e) - cover * (1. - f) * .5);
  return cover < .01 ? 0. : clamp(max(even, odd * step(.02, 1. - f)), 0., 1.);
}
vec3 print3(vec3 base, vec3 dark, float l, float t1, float t2){
  vec3 c = mix(base, dark, lines(t1, smoothstep(.99, .3, l)));
  c = mix(c, uPal[3], lines(t2, smoothstep(.36, .02, l) * .5));
  return mix(c, uPal[5], smoothstep(.975, .982, l) * .75);
}
float lit(vec3 n){ return smoothstep(-.45, 1.09, dot(n, uSun)); }`;

let nextId = 0.12;
type Opts = { role?: Role; flat?: boolean; bend?: boolean; map?: THREE.Texture; id?: number };
/** One printed material. `flat` ignores the light, `map` prints a black-on-white drawing in ink on the base colour. */
export function inkMat({ role = 'paper', flat = false, bend = false, map, id }: Opts = {}) {
  if (id === undefined) { id = nextId; nextId = nextId > 0.92 ? 0.12 : nextId + 0.0371; }
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...shared, uId: { value: id }, uBase: { value: ROLES.indexOf(role) }, uDark: { value: ROLES.indexOf(SHADOW[role]) }, uMap: { value: map ?? null } },
    defines: { ...(flat && { FLAT: 1 }), ...(bend && { BEND: 1 }), ...(map && { MAP: 1 }) },
    side: map ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: VERT_COMMON + /* glsl */ `
      out vec3 vN, vP; out vec2 vUv; out float vId;
      void main(){
        vec4 p = vec4(position, 1.); vec3 n = normal; vId = 0.;
        #ifdef USE_INSTANCING
          // Anything right in front of the lens shrinks out of the way.
          p.xyz *= smoothstep(3., 7., distance(cameraPosition, instanceMatrix[3].xyz)); p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
          vId = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9, 78.2, 37.7))) * 43758.5) * .5;
        #endif
        vec4 w = modelMatrix * p;
        #ifdef BEND
          vec3 away = w.xyz - uHare; float near = smoothstep(5., .5, length(away)); vec3 up = normalize(w.xyz);
          w.xyz += (normalize(away - up * dot(away, up) + 1e-4) * 1.1 + cross(up, vec3(.3, .1, .9)) * sin(uTime * 14.) * .25) * near * position.y;
          w.xyz += cross(up, vec3(.2, 1., .1)) * sin(uTime * 1.7 + vId * 30.) * .06 * position.y;
        #endif
        vP = position; vUv = uv; vN = mat3(modelMatrix) * n;
        gl_Position = projectionMatrix * viewMatrix * vec4(wobble(w.xyz), 1.);
      }`,
    fragmentShader: FRAG_COMMON + /* glsl */ `
      in vec3 vN, vP; in vec2 vUv; in float vId; uniform int uBase, uDark; uniform float uId; uniform sampler2D uMap;
      void main(){
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), c = uPal[uBase];
        #ifndef FLAT
          c = print3(c, uPal[uDark], lit(n), dot(vP, vec3(.55, .8, .25)), dot(vP, vec3(-.7, .6, .35)));
        #endif
        #ifdef MAP
          vec2 u = gl_FrontFacing ? vUv : vec2(1. - vUv.x, vUv.y); c = mix(uPal[3], c, texture(uMap, u).r);
        #endif
        oColor = vec4(c, 1.); oNormal = vec4(n * .5 + .5, clamp(uId + vId, .1, 1.));
      }`,
  });
}

const FULL = new THREE.PlaneGeometry(2, 2);
/** The press: outlines, misregistered inks, worn paper, and a sunburst sky. */
export class Press {
  target = new THREE.WebGLRenderTarget(4, 4, { count: 2, samples: 4 });
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private scene = new THREE.Scene();
  mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false,
    uniforms: { ...shared, uC: { value: this.target.textures[0] }, uN: { value: this.target.textures[1] }, uRes: { value: new THREE.Vector2() }, uInv: { value: new THREE.Matrix4() }, uIris: { value: 2 }, uJolt: { value: new THREE.Vector2() } },
    vertexShader: `out vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `
      precision highp float; in vec2 v; out vec4 o;
      uniform vec3 uPal[6], uSun; uniform sampler2D uC, uN; uniform vec2 uRes, uJolt; uniform mat4 uInv; uniform float uTime, uPx, uIris;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float edge(vec2 u){
        vec2 p = .95 * uPx / uRes;
        vec4 a = texture(uN, u - p), b = texture(uN, u + p), c = texture(uN, u + vec2(p.x, -p.y)), d = texture(uN, u + vec2(-p.x, p.y));
        return max(smoothstep(.62, .95, length(a.rgb - b.rgb) + length(c.rgb - d.rgb)), smoothstep(.012, .03, max(abs(a.a - b.a), abs(c.a - d.a))));
      }
      vec3 sky(vec3 rd){
        vec3 T = normalize(cross(uSun, vec3(0., 1., 0.))), B = cross(uSun, T);
        float a = atan(dot(rd, T), dot(rd, B)) / 6.28318 * 22. + uTime * .06, near = acos(clamp(dot(rd, uSun), -1., 1.));
        float tri = abs(fract(a) - .5) * 2. - .5, aa = .02 / max(sin(near), .05);
        vec3 c = mix(uPal[0], mix(uPal[0], uPal[3], .3), smoothstep(-aa, aa, tri));
        // stars, one per cell on the six faces of a cube
        vec3 q = abs(rd); vec2 g; float face;
        if (q.x > q.y && q.x > q.z) { g = rd.yz / q.x; face = 1.; } else if (q.y > q.z) { g = rd.xz / q.y; face = 2.; } else { g = rd.xy / q.z; face = 3.; }
        face += dot(step(0., rd), vec3(3., 7., 11.)); g *= 7.; vec2 id = floor(g); float h = hash(id + face * 17.);
        vec2 s = abs(fract(g) - .5 - (vec2(hash(id + face), hash(id - face)) - .5) * .6);
        float size = (.1 + .2 * h) * (1. + .25 * sin(uTime * (1. + h * 3.) + h * 40.));
        if (h > .45) c = mix(c, h > .85 ? uPal[4] : uPal[5], smoothstep(.02, 0., pow(s.x, .55) + pow(s.y, .55) - pow(size, .55) ));
        // the sun, a stamped disc
        c = mix(c, uPal[1], smoothstep(.17, .165, near)); c = mix(c, uPal[2], smoothstep(.135, .13, near)); return mix(c, uPal[5], smoothstep(.11, .105, near));
      }
      void main(){
        vec2 u = v + uJolt, px = uPx / uRes;
        vec4 g = texture(uC, u + px * vec2(-1.1, .8));
        vec4 f = uInv * vec4(u * 2. - 1., 1., 1.); vec3 rd = normalize(f.xyz / f.w);
        vec3 c = g.a > .5 ? g.rgb : sky(rd);
        float grain = hash(floor(gl_FragCoord.xy / uPx) + 3.), blot = hash(floor(gl_FragCoord.xy / (uPx * 2.)));
        c = mix(c, uPal[5], step(.9965, blot) * .5); c *= .965 + .05 * grain;
        c = mix(c, uPal[3], edge(u) * (1. - step(.975, blot) * .7));
        vec2 k = (v - .5) * vec2(uRes.x / uRes.y, 1.); float r = length(k);
        c = mix(uPal[3], c, smoothstep(0., .004, uIris - r)); 
        o = vec4(c, 1.);
      }`,
  });
  constructor() { this.scene.add(new THREE.Mesh(FULL, this.mat)); }
  size(w: number, h: number, dpr: number) {
    this.target.setSize(Math.round(w * dpr), Math.round(h * dpr));
    this.mat.uniforms.uRes.value.set(w * dpr, h * dpr); shared.uPx.value = dpr;
  }
  run(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const inv: THREE.Matrix4 = this.mat.uniforms.uInv.value;
    inv.copy(cam.matrixWorldInverse).setPosition(0, 0, 0).premultiply(cam.projectionMatrix).invert();
    r.setRenderTarget(this.target); r.setClearColor(0, 0); r.clear(); r.render(scene, cam);
    r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
}
