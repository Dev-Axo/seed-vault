// Rime: one scene, two rooms. Outside: a vault door of ice blocks in a misty mountainside.
// Inside: seeds frozen in crystals, then the halls of sealed boxes. Scroll position drives the camera.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { iceMaterial, backMaterial } from './ice.js';
import { seedModel, frostTexture, snowPillow, driftGeometry, tunnelGeometry } from './models.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }

export const MIST = new THREE.Color('#5b7193');
export const FROST = new THREE.Color('#0a1017');
const SUN_DIR = new THREE.Vector3(-0.9, 0.27, 0.35).normalize(); // low, from the left of the camera

// ---------------------------------------------------------------- the mountain
function heightAt(x, z) {
  let h = (fbm(x * 0.06 + 10, z * 0.06 - 4) - 0.5) * 2.4;
  const back = Math.max(0, -z - 1.2);
  h += 7.5 * (1 - Math.exp(-back / 5)) + back * 0.07;
  h += fbm(x * 0.035, z * 0.035, 6) * Math.min(back, 14) * 0.3;
  const far = Math.max(0, -z - 22);
  h += fbm(x * 0.018 + 3, z * 0.02) * far * 0.3;
  const side = Math.max(0, Math.abs(x) - 5.5);
  h += side * (0.08 + fbm(x * 0.05, z * 0.05) * 0.2) * smooth(-30, 4, -z + 6);
  const pad = Math.exp(-((x * x) / 16 + ((z - 3.5) * (z - 3.5)) / 26));
  h = h * (1 - pad * 0.8) - pad * 0.1;
  // wind-cut drifts everywhere, softer on the pad
  h += (fbm(x * 0.35 + 7, z * 0.22, 4) - 0.5) * (0.55 - pad * 0.3);
  return h;
}

function noiseTexture(size, seed, scale) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const r = rng(seed);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x / scale, y / scale, 4) * 0.7 + r() * 0.3;
    const v = Math.floor(n * 255); const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function radialTexture(inner = 'rgba(255,255,255,1)') {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
// the lit panel over the door: a field of facets, some brighter than others
function facetTexture() {
  const c = document.createElement('canvas'); c.width = 192; c.height = 288; const g = c.getContext('2d'); const r = rng(31);
  const n = 6, m = 9, w = c.width / n, h = c.height / m;
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    const v = Math.floor(120 + Math.pow(r(), 1.6) * 135); g.fillStyle = `rgb(${v},${v},${v})`;
    const flip = (i + j) % 2; g.beginPath();
    if (k === 0) { g.moveTo(i * w, j * h); g.lineTo((i + 1) * w, flip ? j * h : (j + 1) * h); g.lineTo(i * w, (j + 1) * h); }
    else { g.moveTo((i + 1) * w, (j + 1) * h); g.lineTo(flip ? i * w : (i + 1) * w, flip ? (j + 1) * h : j * h); g.lineTo((i + 1) * w, flip ? j * h : j * h); if (!flip) g.lineTo(i * w, j * h); }
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function streakTexture(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); const r = rng(seed);
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = r() * 256, y = r() * 256, a = r() * Math.PI, l = 20 + r() * 120;
    g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.25})`; g.lineWidth = r() * 1.4 + 0.3;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const fade = g.createRadialGradient(128, 128, 30, 128, 128, 128);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out'; g.fillStyle = fade; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// texture coordinates from the box faces, so a scanned texture keeps its real size on any box
function boxUV(geo, s = 0.3) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s); else if (ay >= az) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s); else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
  }
  return geo;
}
function scaleUV(geo, sx, sy) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy); return geo; }
// centre a scanned shape, optionally stand its longest side up, and scale it to a height
function fitGeometry(src, { height, upright = false, minThick = 0 }) {
  const g = src.clone(); g.computeBoundingBox();
  const s = g.boundingBox.getSize(new THREE.Vector3()), c = g.boundingBox.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  if (upright) { if (s.x >= s.y && s.x >= s.z) g.rotateZ(Math.PI / 2); else if (s.z >= s.y) g.rotateX(Math.PI / 2); }
  g.computeBoundingBox(); g.boundingBox.getSize(s);
  const k = height / s.y; g.scale(Math.max(k, minThick / s.x), k, Math.max(k, minThick / s.z));
  g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
// snow settles on whatever faces the sky
function snowify(mat, amount = 0.5) {
  const lo = (0.8 - amount * 0.6).toFixed(3), hi = (1.0 - amount * 0.5).toFixed(3);
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 wn = inverseTransformDirection(normal, viewMatrix); float sn = smoothstep(${lo}, ${hi}, wn.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.96), sn); roughnessFactor = mix(roughnessFactor, 0.93, sn); metalnessFactor *= 1.0 - sn; }`);
  };
  mat.customProgramCacheKey = () => `snow${lo}`;
  return mat;
}

// how big each seed sits in its crystal
const SEEDS = { wheat: { scale: 0.7 }, barley: { scale: 0.62 }, sorghum: { scale: 0.7 } };

export class World {
  constructor(canvas, { phone = false, reduced = false, assets } = {}) {
    this.canvas = canvas; this.phone = phone; this.reduced = reduced; this.A = assets;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.3 : 1.6));
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;

    const s = this.scene = new THREE.Scene();
    s.background = MIST.clone(); s.fog = new THREE.FogExp2(MIST.clone(), 0.03);
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.05, 400);

    this._environment();
    this.outside = new THREE.Group(); this.inside = new THREE.Group();
    s.add(this.outside, this.inside);
    this._lights(); this._terrain(); this._door(); this._crystals(); this._halls(); this._motes();
    this._sky();
    this._post();

    this.room = 'out'; this.white = 0; this.chroma = 0; this.intro = reduced ? 0 : 1;
    this.pointer = new THREE.Vector2(); this.pointerS = new THREE.Vector2();
    this.camPos = V(0, 0, 0); this.camTgt = V(0, 0, 0);
    this.active = -1; this.activeWeight = 0;
    this.resize();
  }

  _environment() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.envOut = pm.fromEquirectangular(this.A.tex.skyEnv).texture;
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 8), new THREE.MeshBasicMaterial({ color: '#05080c', side: THREE.BackSide })));
    const box = (w, h, x, y, z, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
    box(7, 3, 0, 8, 1, new THREE.Color(5, 5.4, 6));        // overhead
    box(2, 9, -8, 1, 3, new THREE.Color(3, 3.6, 4.4));     // a tall strip, camera left
    box(2, 9, 8, 0, -4, new THREE.Color(1.6, 2.2, 3.2));   // rim, behind right
    box(5, 1.2, 2, -7, 5, new THREE.Color(0.5, 0.7, 1.0)); // a low kick
    this.envIn = pm.fromScene(env, 0.02).texture; pm.dispose();
    this.scene.environment = this.envOut; this.scene.environmentIntensity = 0.5;
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight('#8fb0e0', '#27313f', 0.9); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight('#ffc694', 3.1);
    sun.position.copy(SUN_DIR).multiplyScalar(60); sun.castShadow = true;
    sun.shadow.mapSize.set(this.phone ? 1024 : 2048, this.phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -14, near: 1, far: 140 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; sun.shadow.radius = 5;
    this.outside.add(sun);
    const back = new THREE.DirectionalLight('#9cc4ff', 2.2); back.position.set(3, 3, -12); this.inside.add(back);
    const key = new THREE.DirectionalLight('#ffffff', 1.1); key.position.set(-5, 7, 6); this.inside.add(key);
  }

  _terrain() {
    const size = 170, seg = this.phone ? 170 : 240;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -45);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const n = geo.attributes.normal, col = []; const snow = new THREE.Color('#dfe6ee'), rock = new THREE.Color('#414b57'), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const steep = 1 - n.getY(i); const k = smooth(0.32, 0.62, steep + (vnoise(p.getX(i) * 0.4, p.getZ(i) * 0.4) - 0.5) * 0.2);
      tmp.copy(snow).lerp(rock, k * 0.85); col.push(tmp.r, tmp.g, tmp.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    scaleUV(geo, 70, 70);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, normalMap: this.A.tex.snowN, normalScale: new THREE.Vector2(0.75, 0.75) });
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.castShadow = true;
    this.outside.add(mesh);
  }

  _door() {
    const A = this.A; const g = this.door = new THREE.Group(); this.outside.add(g);
    g.position.y = heightAt(0, 0.6) - 0.15;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const box = (w, h, d, s = 0.3) => boxUV(new THREE.BoxGeometry(w, h, d), s);
    const add = (geo, mat, x, y, z, shadow = true) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = shadow; g.add(o); return o; };

    // the portal: a concrete wedge driven into the slope, like the real vault on Svalbard
    const conc = new THREE.MeshStandardMaterial({ map: A.tex.concD, normalMap: A.tex.concN, normalScale: new THREE.Vector2(1.3, 1.3), color: '#8d97a3', roughness: 0.86 });
    snowify(conc, 0.35);
    const W = 2.9, H = 6.3, front = 0.9;
    add(box(W, H, 10), conc, 0, H / 2 - 0.3, front - 5);
    [-1, 1].forEach((sx) => add(box(0.3, H + 0.1, 0.7), conc, sx * (W / 2 + 0.02), H / 2 - 0.3, front - 0.05)); // side fins
    add(box(W + 0.5, 0.34, 0.9), conc, 0, H - 0.3, front - 0.1); // lintel
    add(box(W + 0.34, 0.16, 0.62), conc, 0, 3.05, front + 0.02); // ledge over the door

    // steel doors, left ajar: the light of the vault shows through the gap
    const steel = new THREE.MeshStandardMaterial({ color: '#4a5661', roughness: 0.5, metalness: 0.7, normalMap: A.tex.concN, normalScale: new THREE.Vector2(0.25, 0.25) });
    const dark = new THREE.MeshStandardMaterial({ color: '#1f262d', roughness: 0.8 });
    add(box(1.9, 3.0, 0.1), dark, 0, 1.3, front + 0.0, false);
    [-1, 1].forEach((sx) => {
      add(box(0.74, 2.8, 0.07), steel, sx * 0.49, 1.25, front + 0.07);
      for (let k = 0; k < 3; k++) add(box(0.66, 0.05, 0.03), steel, sx * 0.49, 0.35 + k * 0.9, front + 0.115, false); // ribs
    });
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.3, 1.25), fog: false });
    add(new THREE.PlaneGeometry(0.11, 2.8), coreMat, 0, 1.25, front + 0.06, false);

    // the lit panel above the door, cut by steel bars
    const panelMat = new THREE.MeshBasicMaterial({ map: facetTexture(), color: new THREE.Color(1.3, 2.2, 2.7), fog: false });
    add(new THREE.PlaneGeometry(1.5, 2.3), panelMat, 0, 4.45, front + 0.012, false);
    for (let k = 0; k < 6; k++) add(box(1.56, 0.05, 0.06), steel, 0, 3.4 + k * 0.42, front + 0.03, false);
    [-0.25, 0.25].forEach((x) => add(box(0.05, 2.36, 0.06), steel, x, 4.45, front + 0.03, false));

    // snow: a pillow on the roof and drifts banked against the foot
    const snowMat = new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.93, normalMap: A.tex.snowN, normalScale: new THREE.Vector2(0.9, 0.9) });
    const pillow = add(snowPillow(W + 0.6, 10.2, 5), snowMat, 0, H - 0.2, front - 5);
    pillow.scale.y = 1.6;
    const ledgeSnow = add(snowPillow(W + 0.3, 0.6, 9), snowMat, 0, 3.12, front + 0.02); ledgeSnow.scale.y = 0.7;
    [[-2.0, 1.2, 1.3, 0.6, 2.4, 0.25, 2], [2.05, 0.6, 1.1, 0.5, 2.8, -0.2, 8], [-1.2, 2.2, 0.8, 0.26, 1.0, 0.5, 13], [1.3, 2.0, 0.65, 0.2, 0.85, -0.4, 17]]
      .forEach(([x, z, sx, sy, sz, ry, sd]) => {
        const dm = add(driftGeometry(sd), snowMat, x, heightAt(x, z) - g.position.y - 0.12, z); dm.scale.set(sx, sy, sz); dm.rotation.y = ry;
      });

    const glow = new THREE.PointLight('#ffb070', 22, 16, 2); glow.position.set(0, 2.0, 2.6); g.add(glow);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7), new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#ffb478', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, heightAt(0, 3.5) - g.position.y + 0.04, 3.6); g.add(pool);
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 4.2), new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#ffc08a', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    shaft.position.set(0, 1.6, front + 0.3); g.add(shaft);

    // scanned rock, half buried: big outcrops by the portal, loose boulders on the pad
    const place = (part, mat, x, z, s, ry, sink = 0.3, rx = 0) => {
      const geo = part.geometry; geo.computeBoundingBox();
      const o = new THREE.Mesh(geo, mat); o.scale.setScalar(s); o.rotation.set(rx, ry, 0);
      o.position.set(x, heightAt(x, z) - geo.boundingBox.min.y * s - sink, z); o.castShadow = o.receiveShadow = true; this.outside.add(o); return o;
    };
    // boulders, mostly under snow
    const r = rng(11);
    ['rock_07', 'moon_rock_03', 'moon_rock_01'].forEach((n, bi) => {
      const part = A.models[n][0];
      const mat = new THREE.MeshStandardMaterial({ color: '#6b7580', roughness: 0.9, normalMap: part.material.normalMap, normalScale: new THREE.Vector2(1.4, 1.4) }); snowify(mat, 0.85);
      [[4.1, 3.4, 4], [6.8, 7.5, 6], [2.9, 9.2, 3], [-8.5, 1.5, 6], [9.5, 2.0, 9], [-2.2, 11.5, 4], [7.5, 12, 5], [-6, 9, 3],
        [15, -1, 18], [-14, 4, 15], [13, 8, 11]].forEach(([x, z, s], k) => {
        if (k % 3 !== bi) return;
        const base = n === 'rock_07' ? 1 : n === 'moon_rock_03' ? 2.2 : 1.3;
        const o = place(part, mat, x + (r() - 0.5), z + (r() - 0.5), s * base, r() * 6.28, 0); const hgt = (part.geometry.boundingBox.max.y - part.geometry.boundingBox.min.y) * s * base; o.position.y -= hgt * (s > 12 ? 0.45 : 0.22);
      });
    });
  }

  _crystals() {
    const A = this.A; this.crystals = [];
    const kinds = ['wheat', 'barley', 'sorghum'];
    const picks = [['rock_07', 3.6, 1.9], ['moon_rock_03', 3.7, 1.9], ['moon_rock_01', 3.3, 1.9]];
    const frost = frostTexture(512, 3);
    // a small buffer with the far side of each chunk and the seed in it: see ice.js
    this.backScene = new THREE.Scene(); this.backRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.iceRes = new THREE.Vector2(1, 1); this.iceMats = []; this.backPairs = [];
    const backMat = backMaterial(false), seedBack = backMaterial(true);
    const proxy = (src, mat) => { const o = new THREE.Mesh(src.geometry, mat); o.matrixAutoUpdate = false; this.backScene.add(o); this.backPairs.push([src, o]); };
    kinds.forEach((kind, i) => {
      const [name, height, thick] = picks[i]; const part = A.models[name][0];
      // a broken chunk of glacier ice: the shape is a scanned rock, stood on end
      const geo = fitGeometry(part.geometry, { height, upright: true, minThick: thick });
      const g = new THREE.Group(); g.position.set(i % 2 ? 0.6 : -0.3, 0, -400 - i * 42);
      const mat = iceMaterial({ normalMap: part.material.normalMap, frostMap: frost, back: this.backRT.texture, res: this.iceRes, seed: i * 7.3, steps: this.phone ? 14 : 22 });
      const shell = new THREE.Mesh(geo, mat); shell.renderOrder = 3; g.add(shell); this.iceMats.push([shell, mat]);
      proxy(shell, backMat);

      const seed = seedModel(kind);
      seed.scale.setScalar(SEEDS[kind].scale); seed.rotation.set(0.35, 0.6, kind === 'barley' ? 0.22 : -0.25); if (kind === 'barley') seed.position.y = -0.25;
      g.add(seed); proxy(seed.children[0], seedBack);

      g.userData = { kind, spin: (i % 2 ? -1 : 1) * 0.12, anchors: [V(0.1, 1.5, 0.2), V(0.75, -0.5, 0.25), V(-0.55, -1.25, 0.25)] };
      this.inside.add(g); this.crystals.push(g);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#1d4f86', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      halo.position.copy(g.position); halo.position.z -= 5; halo.renderOrder = -1; this.inside.add(halo);
    });
    // far chunks in the fog, out of focus
    const shardGeo = fitGeometry(A.models.moon_rock_03[0].geometry, { height: 3, upright: true });
    const shardMat = new THREE.MeshStandardMaterial({ color: '#5f86b5', roughness: 0.12, metalness: 0.3, transparent: true, opacity: 0.5, depthWrite: false });
    const r = rng(5);
    for (let k = 0; k < 16; k++) {
      const sh = new THREE.Mesh(shardGeo, shardMat);
      sh.position.set((r() < 0.5 ? -1 : 1) * (11 + r() * 10), (r() - 0.5) * 8, -405 - r() * 110); sh.rotation.set(r() * 3, r() * 3, r() * 3); sh.scale.setScalar(0.6 + r() * 1.4);
      this.inside.add(sh);
    }
  }

  _halls() {
    const A = this.A; const g = this.halls = new THREE.Group(); this.inside.add(g);
    const z0 = -520, len = this.phone ? 64 : 100, pitch = 1.66, n = Math.floor(len / pitch);
    this.hallFade = [];
    const fade = (mat) => { mat.transparent = true; this.hallFade.push(mat); return mat; };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();

    const floorGeo = new THREE.PlaneGeometry(14, len + 20); scaleUV(floorGeo, 5, (len + 20) / 2.8);
    const floor = new THREE.Mesh(floorGeo, fade(new THREE.MeshStandardMaterial({ map: A.tex.concD, normalMap: A.tex.concN, normalScale: new THREE.Vector2(0.4, 0.4), color: '#7d8894', emissive: '#16222e', emissiveIntensity: 1, roughness: 0.62, metalness: 0 })));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, z0 - len / 2); g.add(floor);
    // the vault itself: an arch cut through frozen rock
    const tunGeo = tunnelGeometry(len + 30); scaleUV(tunGeo, 5, (len + 30) / 3);
    const tunnel = new THREE.Mesh(tunGeo, fade(new THREE.MeshStandardMaterial({ map: A.tex.rockD, normalMap: A.tex.rockN, normalScale: new THREE.Vector2(1.6, 1.6), color: '#aab4c0', emissive: '#111b26', emissiveIntensity: 1, roughness: 0.9, side: THREE.BackSide })));
    tunnel.position.set(0, 0.9, z0 - len / 2 - 6); g.add(tunnel);

    // steel shelving, scanned: the long side runs down the aisle
    const rackPart = A.models.steel_frame_shelves_01[0];
    const rackGeo = fitGeometry(rackPart.geometry, { height: 3.1 }); rackGeo.rotateY(Math.PI / 2); rackGeo.translate(0, 1.55, 0);
    const racks = new THREE.InstancedMesh(rackGeo, fade(rackPart.material), n * 2);
    const shelfY = [0.03, 0.265, 0.5, 0.735, 0.968].map((f) => f * 3.1);

    const boxPart = A.models.cardboard_box_01[0], cratePart = A.models.plastic_crate_02[0];
    const boxGeo = fitGeometry(boxPart.geometry, { height: 0.46 }); boxGeo.translate(0, 0.23, 0);
    const crateGeo = fitGeometry(cratePart.geometry, { height: 0.3 }); crateGeo.translate(0, 0.15, 0);
    const boxes = new THREE.InstancedMesh(boxGeo, fade(boxPart.material), n * 2 * 10);
    const crates = new THREE.InstancedMesh(crateGeo, fade(cratePart.material), n * 2 * 3);
    boxPart.material.color.set('#4a5560'); cratePart.material.color.set('#8894a0'); // sealed grey boxes, not shop cardboard
    const r = rng(21); let ri = 0, bi = 0, ci = 0;
    for (const side of [-1, 1]) for (let k = 0; k < n; k++) {
      const x = side * 2.15, z = z0 - 0.9 - k * pitch;
      m.compose(V(x, 0, z), q.identity(), V(1, 1, 1)); racks.setMatrixAt(ri++, m);
      shelfY.forEach((y, l) => [-0.4, 0.4].forEach((dz) => {
        if (r() < 0.1) return;
        const crate = r() < 0.12; const s = 0.92 + r() * 0.14;
        e.set(0, (r() - 0.5) * 0.14 + (r() < 0.5 ? Math.PI : 0), 0); q.setFromEuler(e);
        m.compose(V(x + (r() - 0.5) * 0.08, y + 0.015, z + dz + (r() - 0.5) * 0.05), q, V(s, crate ? s : s * (0.85 + r() * 0.3), s));
        if (crate) { if (ci < crates.count) crates.setMatrixAt(ci++, m); } else if (bi < boxes.count) boxes.setMatrixAt(bi++, m);
      }));
    }
    boxes.count = bi; crates.count = ci; g.add(racks, boxes, crates);

    // fluorescent fixtures hung from the rock
    const lamp = A.models.mounted_fluorescent_lights; const lampN = Math.floor(len / 6);
    const tube = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 3.0, 3.6) });
    lamp.forEach((part) => {
      const geo = part.geometry.clone(); geo.scale(2.7, 2.7, 2.7); geo.rotateY(Math.PI / 2);
      const glass = /glass/i.test(part.material.name);
      const im = new THREE.InstancedMesh(geo, glass ? tube : fade(part.material), lampN);
      for (let k = 0; k < lampN; k++) { m.compose(V(0, 3.9, z0 - 2 - k * 6), q.identity(), V(1, 1, 1)); im.setMatrixAt(k, m); }
      g.add(im);
    });
    const wires = new THREE.InstancedMesh(new THREE.BoxGeometry(0.006, 1.9, 0.006), fade(new THREE.MeshStandardMaterial({ color: '#8a939c', roughness: 0.6 })), lampN * 2);
    for (let k = 0; k < lampN; k++) [-0.9, 0.9].forEach((dz, j) => { m.compose(V(0, 4.85, z0 - 2 - k * 6 + dz), q.identity(), V(1, 1, 1)); wires.setMatrixAt(k * 2 + j, m); });
    g.add(wires);
    // light on the floor under every tube, and real lamps for the nearest few
    const poolMat = fade(new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#5fa0d0', opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(7, 6.5).rotateX(-Math.PI / 2), poolMat, lampN);
    for (let k = 0; k < lampN; k++) { m.compose(V(0, 0.02, z0 - 2 - k * 6), q.identity(), V(1, 1, 1)); pools.setMatrixAt(k, m); }
    g.add(pools);
    for (let k = 0; k < (this.phone ? 3 : 5); k++) { const l = new THREE.PointLight('#bfe2ff', 8, 11, 1.8); l.position.set(0, 3.6, z0 - 2 - k * 6); g.add(l); }
  }

  _motes() {
    const n = this.phone ? 700 : 1500; const pos = new Float32Array(n * 3); const r = rng(77);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = (r() - 0.5) * 16; pos[i * 3 + 2] = (r() - 0.5) * 30; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: this.phone ? 0.05 : 0.04, map: radialTexture(), color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
    this.motes.frustumCulled = false; this.scene.add(this.motes);
  }

  _sky() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.A.tex.sky }, uFog: { value: MIST.clone() }, uTint: { value: new THREE.Color(0.8, 0.86, 1.0) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tMap; uniform vec3 uFog; uniform vec3 uTint; varying vec2 vUv;
        void main(){ vec3 c = texture2D(tMap, vUv).rgb * uTint; c = mix(uFog, c, smoothstep(0.115, 0.3, vUv.y)); gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), mat);
    // turn the panorama until its sun sits where the light comes from
    this.sky.rotation.y = Math.atan2(-0.588, 0.809) - Math.atan2(SUN_DIR.z, SUN_DIR.x);
    this.sky.frustumCulled = false; this.sky.renderOrder = -2; this.scene.add(this.sky);
  }

  _post() {
    const c = this.composer = new EffectComposer(this.renderer);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.35, 1.2); c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.fx = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uChroma: { value: 0 }, uWhite: { value: 0 }, uTime: { value: 0 }, uGrain: { value: 0.035 }, uBlur: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uChroma; uniform float uWhite; uniform float uTime; uniform float uGrain; uniform float uBlur; uniform vec2 uRes;
        varying vec2 vUv;
        float rnd(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec2 d = vUv - 0.5; float r = length(d);
          vec2 off = d * uChroma * (0.35 + r * 1.8);
          vec3 acc = vec3(0.0);
          for (int i = 0; i < 6; i++) {
            float k = float(i) / 5.0; vec2 u2 = vUv - d * uBlur * k;
            acc.r += texture2D(tDiffuse, u2 + off).r; acc.g += texture2D(tDiffuse, u2).g; acc.b += texture2D(tDiffuse, u2 - off).b;
          }
          vec3 col = acc / 6.0;
          col = mix(col, vec3(1.0, 0.93, 0.84), uWhite);
          vec3 lo = clamp(col, 0.0, 1.0); col += (lo * lo * (3.0 - 2.0 * lo) - lo) * 0.4; // a little more contrast, highlights left alone
          col += (rnd(vUv * uRes + fract(uTime) * 61.0) - 0.5) * uGrain;
          col *= 1.0 - smoothstep(0.35, 1.0, r) * 0.42;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    c.addPass(this.fx);
  }

  // ---------------------------------------------------------------- the camera's road
  keyframes() {
    const tall = this.aspect < 0.85;
    const k = [
      { room: 'out', pos: tall ? V(4.6, 3.2, 21) : V(8.5, 3.4, 15.5), tgt: tall ? V(0.2, -1.5, 0) : V(-4.8, 3.0, 0), fov: tall ? 46 : 36 },
      { room: 'out', pos: tall ? V(2.2, 2.6, 15) : V(2.6, 2.3, 9.2), tgt: tall ? V(0.1, 0.2, 0) : V(-1.9, 2.5, 0), fov: tall ? 44 : 34,
        exit: { pos: V(0, 2.2, 0.9), tgt: V(0, 2.2, -4) } },
      ...this.crystals.map((c) => {
        const p = c.position;
        return { room: 'in', sample: true, pos: tall ? V(p.x, p.y + 0.3, p.z + 12) : V(p.x + 0.5, p.y + 0.2, p.z + 9.6), tgt: tall ? V(p.x, p.y - 1.6, p.z) : V(p.x - 1.7, p.y, p.z), fov: tall ? 40 : 33,
          entry: { pos: V(p.x, p.y + 0.5, p.z + 20), tgt: V(p.x, p.y, p.z) }, arc: true };
      }),
      { room: 'in', pos: tall ? V(0.3, 1.8, -512) : V(0.6, 1.7, -513), tgt: tall ? V(-0.2, 1.0, -540) : V(-0.6, 1.3, -540), fov: tall ? 52 : 40, arc: true,
        exit: { pos: V(0, 1.6, -580), tgt: V(0, 1.5, -640) } },
      { room: 'out', pos: tall ? V(-6, 7.5, 30) : V(-13, 7.5, 24), tgt: tall ? V(0, -1.2, 0) : V(-1.5, 3.0, 0), fov: tall ? 44 : 32,
        entry: { pos: V(-2, 4, 12), tgt: V(0, 2.4, 0) } },
    ];
    k[2].entry = { pos: V(0, 0.4, -376), tgt: V(0, 0, -400) };
    return k;
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.width = w; this.height = h; this.aspect = w / h;
    this.renderer.setSize(w, h, false); this.composer.setSize(w, h);
    const pr = this.renderer.getPixelRatio();
    this.bloom.resolution.set(w * pr * 0.5, h * pr * 0.5);
    this.fx.uniforms.uRes.value.set(w * pr, h * pr);
    this.iceRes.set(w * pr, h * pr); this.backRT.setSize(Math.ceil(w * pr / 2), Math.ceil(h * pr / 2));
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
    this.K = this.keyframes();
  }

  setPointer(x, y) { this.pointer.set(x, y); }

  // f: 0 at the first section, 1 at the second, and so on
  update(f, dt, speed, time) {
    const K = this.K; const last = K.length - 1;
    f = f >= 0 ? clamp(f, 0, last) : 0;
    const i = Math.min(Math.floor(f), last - 1); const t = f - i;
    const A = K[i], B = K[i + 1];
    const pos = V(0, 0, 0), tgt = V(0, 0, 0); let fov, room, white = 0;
    if (A.room === B.room) {
      const e = ease(t); pos.lerpVectors(A.pos, B.pos, e); tgt.lerpVectors(A.tgt, B.tgt, e); fov = A.fov + (B.fov - A.fov) * e; room = A.room;
      if (A.arc && B.arc) { const s = Math.sin(Math.PI * e); pos.x += s * 3.4; pos.y += s * 0.7; }
    } else {
      const ax = A.exit || A, be = B.entry || B;
      if (t < 0.5) { const e = ease(t * 2); pos.lerpVectors(A.pos, ax.pos, e); tgt.lerpVectors(A.tgt, ax.tgt, e); fov = A.fov + 18 * e; room = A.room; }
      else { const e = ease((t - 0.5) * 2); pos.lerpVectors(be.pos, B.pos, e); tgt.lerpVectors(be.tgt, B.tgt, e); fov = B.fov + 18 * (1 - e); room = B.room; }
      white = smooth(0.12, 0.47, t) * (1 - smooth(0.53, 0.88, t));
    }
    // the first look: a slow settle onto the door
    if (this.intro > 0) { const k = ease(this.intro); pos.z += k * 9; pos.y += k * 2.4; pos.x += k * 2; }

    this.pointerS.lerp(this.pointer, 1 - Math.pow(0.001, dt));
    pos.x += this.pointerS.x * 0.35; pos.y += this.pointerS.y * 0.18;
    if (!this.reduced) pos.y += Math.sin(time * 0.6) * 0.04;

    this.camera.position.copy(pos); this.camera.lookAt(tgt); this.sky.position.copy(pos);
    if (Math.abs(this.camera.fov - fov) > 0.01) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }

    if (room !== this.room) this._setRoom(room); else if (!this._roomSet) this._setRoom(room);

    // which crystal is in front of us
    let best = -1, bw = 0;
    K.forEach((k, idx) => { if (!k.sample) return; const w = 1 - clamp(Math.abs(f - idx) * 2.6, 0, 1); if (w > bw) { bw = w; best = idx - 2; } });
    this.active = best; this.activeWeight = bw;

    const hf = smooth(-486, -506, pos.z); this.hallFade.forEach((mt) => { mt.opacity = hf; }); this.halls.visible = hf > 0.01;
    this.crystals.forEach((c, n) => { c.rotation.y += dt * c.userData.spin * (this.reduced ? 0.3 : 1); c.rotation.x = Math.sin(time * 0.3 + n) * 0.08; c.position.y = Math.sin(time * 0.5 + n * 2) * 0.06; });

    // motes drift down and wrap around the camera
    const mp = this.motes.geometry.attributes.position; const fall = dt * (room === 'out' ? 0.55 : 0.08);
    for (let k = 0; k < mp.count; k++) {
      let y = mp.getY(k) - fall; if (y < -8) y += 16; mp.setY(k, y);
      let x = mp.getX(k) + (room === 'out' ? dt * (2.6 + (k % 7) * 0.35) : Math.sin(time * 0.4 + k) * dt * 0.06); if (x > 15) x -= 30; mp.setX(k, x);
    }
    mp.needsUpdate = true; this.motes.position.set(Math.round(pos.x / 30) * 30, pos.y, Math.round(pos.z / 30) * 30);

    const targetChroma = this.reduced ? 0 : clamp(Math.abs(speed) * 0.000012, 0, 0.012) + white * 0.03;
    this.chroma += (targetChroma - this.chroma) * (1 - Math.pow(0.0005, dt));
    const u = this.fx.uniforms; u.uChroma.value = this.chroma; u.uWhite.value = white; u.uTime.value = time; u.uBlur.value = this.reduced ? 0 : white * 0.08 + this.chroma * 1.5;
    this.white = white;

    if (room === 'in' && pos.z > -500) { // the far side of the ice, for the chunks' shader
      const lp = V(0, 0, 0);
      this.backPairs.forEach(([src, o]) => { src.updateWorldMatrix(true, false); o.matrix.copy(src.matrixWorld); o.matrixWorldNeedsUpdate = true; });
      this.iceMats.forEach(([shell, mat]) => { lp.copy(pos); shell.worldToLocal(lp); mat.uniforms.uCam.value.copy(lp); });
      const r = this.renderer; r.setRenderTarget(this.backRT); r.setClearColor(0x000000, 0); r.clear(); r.render(this.backScene, this.camera); r.setRenderTarget(null);
    }
    this.composer.render(dt);
  }

  _setRoom(room) {
    this.room = room; this._roomSet = true;
    const out = room === 'out';
    this.outside.visible = out; this.inside.visible = !out; this.sky.visible = out;
    const c = out ? MIST : FROST;
    this.scene.background.copy(c); this.scene.fog.color.copy(c); this.scene.fog.density = out ? 0.011 : 0.03;
    this.scene.environment = out ? this.envOut : this.envIn;
    this.scene.environmentIntensity = out ? 0.5 : 1.0; this.hemi.intensity = out ? 0.9 : 0.12;
    document.documentElement.dataset.room = room;
  }

  // screen points of the active crystal's label anchors
  anchors() {
    if (this.active < 0) return null;
    const c = this.crystals[this.active]; const out = [];
    c.userData.anchors.forEach((a) => {
      const v = a.clone(); c.localToWorld(v); v.project(this.camera);
      out.push({ x: (v.x * 0.5 + 0.5) * this.width, y: (-v.y * 0.5 + 0.5) * this.height });
    });
    return { kind: c.userData.kind, points: out, weight: this.activeWeight };
  }
}
