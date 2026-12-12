// Rime: one scene, two rooms. Outside: a vault door of ice blocks in a misty mountainside.
// Inside: seeds frozen in crystals, then the halls of sealed boxes. Scroll position drives the camera.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { seedModel, crystalGeometry, frostTexture, iceTexture, iceBlockGeometry, snowPillow, driftGeometry, icicleGeometry, tunnelGeometry, labelTexture } from './models.js';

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

export const MIST = new THREE.Color('#a3aeba');
export const FROST = new THREE.Color('#dce2e8');

// ---------------------------------------------------------------- the mountain
function heightAt(x, z) {
  let h = (fbm(x * 0.06 + 10, z * 0.06 - 4) - 0.5) * 2.4;
  const back = Math.max(0, -z - 1.2);
  h += back * 0.62 + Math.pow(back, 1.4) * 0.05;
  h += fbm(x * 0.035, z * 0.035, 6) * back * 0.4;
  const far = Math.max(0, -z - 22);
  h += fbm(x * 0.018 + 3, z * 0.02) * far * 1.1;
  const side = Math.max(0, Math.abs(x) - 5.5);
  h += side * (0.18 + fbm(x * 0.05, z * 0.05) * 0.35) * smooth(-30, 4, -z + 6);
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

// how big each seed sits in its crystal
const SEEDS = { wheat: { scale: 0.78 }, barley: { scale: 0.74 }, sorghum: { scale: 0.76 } };

export class World {
  constructor(canvas, { phone = false, reduced = false } = {}) {
    this.canvas = canvas; this.phone = phone; this.reduced = reduced;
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
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16); const col = [];
    const c1 = new THREE.Color('#ffffff'), c2 = new THREE.Color('#8e9aa8'), tmp = new THREE.Color();
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; tmp.copy(c2).lerp(c1, clamp(y * 0.5 + 0.55, 0, 1)); col.push(tmp.r, tmp.g, tmp.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.7) });
    [[0, 8, 0, Math.PI / 2, 0], [7, 3, 4, 0, -Math.PI / 3], [-7, 2, -3, 0, Math.PI / 2.4]].forEach(([x, y, z, rx, ry]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), panel); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.lookAt(0, 0, 0); env.add(m);
    });
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, 0.03).texture; this.scene.environmentIntensity = 0.55; pm.dispose();
  }

  _lights() {
    this.hemi = new THREE.HemisphereLight('#e9eff5', '#55606d', 0.38); this.scene.add(this.hemi);
    const sun = this.sun = new THREE.DirectionalLight('#fff8f0', 1.15);
    sun.position.set(-14, 6.5, 3); sun.castShadow = true;
    sun.shadow.mapSize.set(this.phone ? 1024 : 2048, this.phone ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -8, near: 1, far: 50 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
    this.outside.add(sun);
    const back = new THREE.DirectionalLight('#dfeaf5', 0.95); back.position.set(2, 4, -12); this.inside.add(back);
    const key = new THREE.DirectionalLight('#ffffff', 0.85); key.position.set(-4, 6, 6); this.inside.add(key);
  }

  _terrain() {
    const size = 170, seg = this.phone ? 170 : 240;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -45);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const n = geo.attributes.normal, col = []; const snow = new THREE.Color('#e6ebf0'), rock = new THREE.Color('#58636f'), tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const steep = 1 - n.getY(i); const k = smooth(0.32, 0.62, steep + (vnoise(p.getX(i) * 0.4, p.getZ(i) * 0.4) - 0.5) * 0.2);
      tmp.copy(snow).lerp(rock, k * 0.85); col.push(tmp.r, tmp.g, tmp.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const bump = noiseTexture(256, 7, 9); bump.repeat.set(36, 36);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, bumpMap: bump, bumpScale: 2.2 });
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.castShadow = true;
    this.outside.add(mesh);
  }

  _door() {
    const g = this.door = new THREE.Group(); this.outside.add(g);
    const r = rng(11);
    const rows = 9, pitch = 0.6, depthSeg = [0.95, -0.4, -1.75], slit = 0.2, slitRows = 6;
    const mats = []; const hw = (row) => 1.55 - row * 0.1;
    for (let row = 0; row < rows; row++) {
      const y = row * pitch + 0.28 + heightAt(0, 1) * 0;
      const half = hw(row);
      const segs = []; // [x0, x1] spans along x
      if (row < slitRows) { segs.push([-half, -slit], [slit, half]); } else { segs.push([-half, half]); }
      segs.forEach(([x0, x1]) => {
        const span = x1 - x0; const n = Math.max(1, Math.round(span / 0.85)); const w = span / n;
        const shift = (row % 2) * w * 0.5;
        for (let k = 0; k < n; k++) {
          let a = x0 + k * w + (k === 0 ? 0 : shift * 0.0), b = a + w;
          depthSeg.forEach((z, di) => {
            const zz = z - (row % 2 ? 0.12 : 0) * (di === 0 ? 0 : 1);
            mats.push({ x: (a + b) / 2, y, z: zz, sx: w - 0.05, sy: pitch - 0.05, sz: 1.3, rz: (r() - 0.5) * 0.035, ry: (r() - 0.5) * 0.03, dy: (r() - 0.5) * 0.02 });
          });
        }
      });
    }
    // three cut variants so no two neighbours chip the same way
    const variants = [3, 21, 47].map((sd) => iceBlockGeometry(sd));
    const bump = noiseTexture(128, 3, 6);
    const rough = frostTexture(256, 9); rough.repeat.set(1.6, 1.6);
    // real ice: the light core inside the door shows through each block, tinted blue by its depth
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff', map: iceTexture(512, 7), vertexColors: true, roughness: 1, roughnessMap: rough, transmission: 0.62, thickness: 1.1, ior: 1.31,
      attenuationColor: '#a3c2de', attenuationDistance: 1.1, clearcoat: 0.7, clearcoatRoughness: 0.22, bumpMap: bump, bumpScale: 0.9, envMapIntensity: 1.25,
    });
    const insts = variants.map((geo) => { const im = new THREE.InstancedMesh(geo, mat, mats.length); im.count = 0; im.castShadow = im.receiveShadow = true; g.add(im); return im; });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const tint = new THREE.Color(), iceA = new THREE.Color('#ffffff'), iceB = new THREE.Color('#b9d0e4');
    mats.forEach((b) => {
      const im = insts[Math.floor(r() * 3)]; e.set((r() - 0.5) * 0.02, b.ry, b.rz); q.setFromEuler(e);
      m.compose(V(b.x, b.y + b.dy, b.z), q, V(b.sx, b.sy, b.sz)); im.setMatrixAt(im.count, m);
      tint.copy(iceA).lerp(iceB, Math.pow(r(), 1.6) * 0.85); im.setColorAt(im.count, tint); im.count++;
    });

    // the light that shows through every seam and the slit
    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.55, 1.8), fog: false });
    for (let row = 0; row < rows; row++) {
      const half = hw(row) - 0.07; const core = new THREE.Mesh(new THREE.BoxGeometry(half * 2, pitch, 3.3), coreMat);
      core.position.set(0, row * pitch + 0.28, -0.42); g.add(core);
    }
    // a cap so the stack reads as solid from above
    const capW = hw(rows) * 2 + 0.1, capY = rows * pitch + 0.06;
    const cap = new THREE.Mesh(variants[1], mat); cap.scale.set(capW, 0.22, 4.1);
    cap.position.set(0, capY, -0.42); cap.castShadow = true; g.add(cap);
    const snowMat = new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.93, bumpMap: noiseTexture(256, 4, 5), bumpScale: 1.2 });
    const pillow = new THREE.Mesh(snowPillow(capW + 0.14, 4.25, 5), snowMat); pillow.position.set(0, capY + 0.1, -0.42); pillow.castShadow = pillow.receiveShadow = true; g.add(pillow);

    // icicles: along the cap's front edge, and in front of the lit slit
    const iceMat = new THREE.MeshPhysicalMaterial({ color: '#bcd1e4', roughness: 0.08, clearcoat: 1, envMapIntensity: 1.7, emissive: '#9fc2e2', emissiveIntensity: 0.06 });
    const hang = [];
    for (let k = 0; k < 9; k++) hang.push([-capW / 2 + 0.08 + (k / 8) * (capW - 0.16) + (r() - 0.5) * 0.05, capY - 0.1, 1.6, 0.08 + Math.pow(r(), 1.5) * 0.55, 0.022 + r() * 0.02]);
    const slitTop = slitRows * pitch + 0.28 - pitch / 2;
    [-0.13, -0.04, 0.05, 0.14].forEach((x) => hang.push([x + (r() - 0.5) * 0.03, slitTop, 1.52, 0.12 + r() * 0.42, 0.018 + r() * 0.016]));
    const icicles = new THREE.InstancedMesh(icicleGeometry(), iceMat, hang.length);
    hang.forEach(([x, y, z, l, w], k) => { m.compose(V(x, y, z), q.identity(), V(w, l, w)); icicles.setMatrixAt(k, m); });
    icicles.castShadow = true; g.add(icicles);

    const glow = new THREE.PointLight('#cfe7ff', 2.2, 12, 2); glow.position.set(0, 1.6, 2.2); g.add(glow);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7), new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#dff0ff', transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(0, heightAt(0, 3.5) + 0.04, 3.6); g.add(pool);
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 4.4), new THREE.MeshBasicMaterial({ map: radialTexture(), color: '#ffffff', transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
    shaft.position.set(0, 1.9, 1.15); g.add(shaft);
    g.position.y = heightAt(0, 0.6) - 0.15;
    // snow banked against the foot of the door by the wind
    const driftMat = new THREE.MeshStandardMaterial({ color: '#e7ecf1', roughness: 0.95, bumpMap: noiseTexture(256, 6, 4), bumpScale: 1.4 });
    [[-1.85, 0.5, 1.15, 0.55, 2.3, 0.25, 2], [1.8, -0.3, 0.95, 0.46, 2.7, -0.2, 8], [-1.15, 1.95, 0.75, 0.26, 0.95, 0.5, 13], [1.25, 1.75, 0.6, 0.2, 0.8, -0.4, 17]]
      .forEach(([x, z, sx, sy, sz, ry, sd]) => {
        const dm = new THREE.Mesh(driftGeometry(sd), driftMat); dm.scale.set(sx, sy, sz); dm.rotation.y = ry;
        dm.position.set(x, heightAt(x, z) - g.position.y - 0.12, z); dm.castShadow = dm.receiveShadow = true; g.add(dm);
      });
  }

  _crystals() {
    this.crystals = [];
    const kinds = ['wheat', 'barley', 'sorghum'];
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: '#f6f9fc', metalness: 0, roughness: 1, roughnessMap: frostTexture(512, 3), transmission: 1, thickness: 1.4, ior: 1.31,
      attenuationColor: '#9dbcd9', attenuationDistance: 2.8, clearcoat: 1, clearcoatRoughness: 0.05, specularIntensity: 1,
      dispersion: 3, envMapIntensity: 2.1,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32 });
    // facets light up as they turn away from the eye, like real ice catching the room
    const rimMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6); gl_FragColor = vec4(vec3(0.82, 0.9, 1.0) * (0.04 + f * 0.75), 1.0); }',
    });
    const addRim = (geo, into) => { const m = new THREE.Mesh(geo, rimMat); m.scale.setScalar(1.004); m.renderOrder = 2; into.add(m); return m; };
    kinds.forEach((kind, i) => {
      const r = rng(40 + i * 13);
      const geo = crystalGeometry(r);
      const g = new THREE.Group(); g.position.set(i % 2 ? 0.6 : -0.3, 0, -400 - i * 42);
      const shell = new THREE.Mesh(geo, crystalMat); g.add(shell); addRim(geo, g);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 12), edgeMat);
      edges.scale.setScalar(1.002); g.add(edges);
      // two small crystals grown off the main one, low and high, away from the seed
      // a big and a small one, at different heights, so the cluster never looks symmetrical
      [[-1, -1.0, 1], [1, i === 1 ? -1.25 : -0.45, 0.62]].forEach(([sx, y, k]) => {
        const sg = crystalGeometry(r, { radius: 0.3 * k, half: 0.3 * k, tip: 0.64 * k, tipR: 0.1 * k, squash: 0.95 });
        const sat = new THREE.Mesh(sg, crystalMat); const a = r() * Math.PI * 2;
        sat.position.set(sx * (0.62 + k * 0.1), y, Math.sin(a) * 0.2); sat.rotation.set((r() - 0.5) * 0.4, a, -sx * (0.5 + r() * 0.25));
        g.add(sat); const sr = addRim(sg, g); sr.position.copy(sat.position); sr.rotation.copy(sat.rotation);
        const se = new THREE.LineSegments(new THREE.EdgesGeometry(sg, 12), edgeMat); se.position.copy(sat.position); se.rotation.copy(sat.rotation); g.add(se);
      });

      const seed = seedModel(kind);
      seed.scale.setScalar(SEEDS[kind].scale); seed.rotation.set(0.35, 0.6, kind === 'barley' ? 0.5 : -0.25);
      g.add(seed);

      const bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.15, metalness: 0.1 }), 34);
      const m = new THREE.Matrix4();
      for (let k = 0; k < 34; k++) {
        const s = 0.008 + Math.pow(r(), 3) * 0.035; const pos = V((r() - 0.5) * 1.2, (r() - 0.5) * 2.2, (r() - 0.5) * 1.0);
        m.compose(pos, new THREE.Quaternion(), V(s, s, s)); bubbles.setMatrixAt(k, m);
      }
      g.add(bubbles);
      for (let k = 0; k < 3; k++) {
        const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: streakTexture(90 + i * 7 + k), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        pl.scale.setScalar(0.75); pl.rotation.set(r() * Math.PI, r() * Math.PI, r() * Math.PI); pl.position.set((r() - 0.5) * 0.3, (r() - 0.5) * 0.8, (r() - 0.5) * 0.2); g.add(pl);
      }
      g.userData = { kind, spin: (i % 2 ? -1 : 1) * 0.12, anchors: [V(0.15, 1.55, 0.25), V(0.9, -0.55, 0.25), V(-0.55, -1.25, 0.3)] };
      this.inside.add(g); this.crystals.push(g);
    });
    // far shards in the fog, out of focus
    const shardMat = new THREE.MeshStandardMaterial({ color: '#eef2f6', roughness: 0.25, transparent: true, opacity: 0.22, depthWrite: false });
    const r = rng(5);
    for (let k = 0; k < 16; k++) {
      const pts = []; for (let j = 0; j < 14; j++) pts.push(V((r() - 0.5) * 1.2, (r() - 0.5) * 3, (r() - 0.5) * 1.0));
      const sh = new THREE.Mesh(new ConvexGeometry(pts), shardMat);
      sh.position.set((r() < 0.5 ? -1 : 1) * (11 + r() * 10), (r() - 0.5) * 8, -405 - r() * 110); sh.rotation.set(r() * 3, r() * 3, r() * 3); sh.scale.setScalar(0.6 + r() * 1.4);
      this.inside.add(sh);
    }
  }

  _halls() {
    const g = this.halls = new THREE.Group(); this.inside.add(g);
    const z0 = -520, len = 120, levels = 5, bay = 4.8, bays = Math.floor(len / bay);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, len + 20), new THREE.MeshStandardMaterial({ color: '#d7dee5', roughness: 0.6, metalness: 0.05 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, z0 - len / 2); g.add(floor);
    // the vault itself: an arch cut through frozen rock
    const rockTex = noiseTexture(256, 12, 7); rockTex.repeat.set(6, 40);
    const tunnel = new THREE.Mesh(tunnelGeometry(len + 30), new THREE.MeshStandardMaterial({ color: '#bcc6d0', roughness: 0.95, bumpMap: rockTex, bumpScale: 3, side: THREE.BackSide }));
    tunnel.position.set(0, 0.9, z0 - len / 2 - 6); g.add(tunnel);
    // the tunnel and its floor fade in as the camera reaches the halls, so neither shows behind the crystals
    this.hallFade = [tunnel, floor]; this.hallFade.forEach((o) => { o.material.transparent = true; });

    // pallet racking: grey uprights, orange beams, steel decks
    const unit = new THREE.BoxGeometry(1, 1, 1); const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    const decks = new THREE.InstancedMesh(unit, new THREE.MeshStandardMaterial({ color: '#b6c0c9', roughness: 0.7, metalness: 0.25 }), 2 * bays * levels);
    const posts = new THREE.InstancedMesh(unit, new THREE.MeshStandardMaterial({ color: '#53606c', roughness: 0.6, metalness: 0.55 }), 2 * (bays + 1) * 2);
    const beams = new THREE.InstancedMesh(unit, new THREE.MeshStandardMaterial({ color: '#c25a2e', roughness: 0.55, metalness: 0.25 }), 2 * bays * levels * 2);
    let di = 0, pi = 0, ki = 0;
    for (const side of [-1, 1]) {
      const x = side * 2.25, front = x - side * 0.62, back = x + side * 0.62;
      for (let b = 0; b < bays; b++) {
        const zc = z0 - b * bay - bay / 2;
        for (let l = 0; l < levels; l++) {
          const y = 0.22 + l * 0.62;
          m.compose(V(x, y, zc), q, V(1.22, 0.025, bay - 0.1)); decks.setMatrixAt(di++, m);
          for (const bx of [front, back]) { m.compose(V(bx, y - 0.03, zc), q, V(0.05, 0.09, bay - 0.08)); beams.setMatrixAt(ki++, m); }
        }
      }
      for (let b = 0; b <= bays; b++) for (const bx of [front, back]) { m.compose(V(bx, 1.55, z0 - b * bay), q, V(0.07, 3.1, 0.07)); posts.setMatrixAt(pi++, m); }
    }
    g.add(decks, posts, beams);

    // sealed boxes, each with its label facing the aisle
    const r = rng(21);
    const per = 2 * Math.floor(len / 1.6) * levels * 3;
    const boxes = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.04), new THREE.MeshStandardMaterial({ color: '#e5ebf0', roughness: 0.8 }), per);
    const labels = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: labelTexture(), roughness: 0.7 }), per);
    const tint = new THREE.Color(), lq = new THREE.Quaternion();
    let bi = 0;
    for (const side of [-1, 1]) {
      const x = side * 2.25; lq.setFromAxisAngle(UP, -side * Math.PI / 2);
      for (let z = z0 - 0.4; z > z0 - len + 0.4; z -= 1.6) {
        for (let l = 0; l < levels; l++) for (let k = 0; k < 3; k++) {
          if (r() < 0.12 || bi >= per) continue;
          const w = 0.48 + r() * 0.1, h = 0.32 + r() * 0.16, d = 0.4 + r() * 0.12;
          const bx = x + (r() - 0.5) * 0.3, by = 0.24 + l * 0.62 + h / 2, bz = z - k * 0.5;
          m.compose(V(bx, by, bz), q, V(d, h, w)); boxes.setMatrixAt(bi, m);
          tint.set('#e5ebf0').offsetHSL(0, 0, (r() - 0.5) * 0.08); if (r() < 0.05) tint.set('#c9a777'); boxes.setColorAt(bi, tint);
          m.compose(V(bx - side * (d / 2 + 0.004), by + (r() - 0.5) * 0.04, bz + (r() - 0.5) * 0.06), lq, V(w * 0.56, h * 0.5, 1)); labels.setMatrixAt(bi, m);
          bi++;
        }
      }
    }
    boxes.count = labels.count = bi; g.add(boxes, labels);
    const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.9, 2.0) });
    const strips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.03, 2.4), strip, Math.floor(len / 6));
    for (let k = 0; k < strips.count; k++) { m.compose(V(0, 3.4, z0 - 2 - k * 6), q, V(1, 1, 1)); strips.setMatrixAt(k, m); }
    g.add(strips);
  }

  _motes() {
    const n = this.phone ? 700 : 1500; const pos = new Float32Array(n * 3); const r = rng(77);
    for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 30; pos[i * 3 + 1] = (r() - 0.5) * 16; pos[i * 3 + 2] = (r() - 0.5) * 30; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: this.phone ? 0.05 : 0.04, map: radialTexture(), color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
    this.motes.frustumCulled = false; this.scene.add(this.motes);
  }

  _sky() {
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(260, 32, 16), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide, depthWrite: false }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.scene.add(this.sky);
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
          col = mix(col, vec3(0.935, 0.95, 0.965), uWhite);
          col += (rnd(vUv * uRes + fract(uTime) * 61.0) - 0.5) * uGrain;
          col *= 1.0 - smoothstep(0.5, 1.05, r) * 0.16;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    c.addPass(this.fx);
  }

  // ---------------------------------------------------------------- the camera's road
  keyframes() {
    const tall = this.aspect < 0.85;
    const k = [
      { room: 'out', pos: tall ? V(4.6, 3.2, 19) : V(8.5, 3.4, 15.5), tgt: tall ? V(0.2, 1.6, 0) : V(-3.3, 3.0, 0), fov: tall ? 46 : 36 },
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
    this.camera.aspect = this.aspect; this.camera.updateProjectionMatrix();
    this.K = this.keyframes();
  }

  setPointer(x, y) { this.pointer.set(x, y); }

  // f: 0 at the first section, 1 at the second, and so on
  update(f, dt, speed, time) {
    const K = this.K; const last = K.length - 1;
    f = clamp(f, 0, last);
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

    const hf = smooth(-492, -508, pos.z); this.hallFade.forEach((o) => { o.material.opacity = hf; o.visible = hf > 0.01; });
    this.crystals.forEach((c, n) => { c.rotation.y += dt * c.userData.spin * (this.reduced ? 0.3 : 1); c.rotation.x = Math.sin(time * 0.3 + n) * 0.08; c.position.y = Math.sin(time * 0.5 + n * 2) * 0.06; });

    // motes drift down and wrap around the camera
    const mp = this.motes.geometry.attributes.position; const fall = dt * (room === 'out' ? 0.55 : 0.08);
    for (let k = 0; k < mp.count; k++) {
      let y = mp.getY(k) - fall; if (y < -8) y += 16; mp.setY(k, y);
      mp.setX(k, mp.getX(k) + Math.sin(time * 0.4 + k) * dt * 0.06);
    }
    mp.needsUpdate = true; this.motes.position.set(Math.round(pos.x / 30) * 30, pos.y, Math.round(pos.z / 30) * 30);

    const targetChroma = this.reduced ? 0 : clamp(Math.abs(speed) * 0.000012, 0, 0.012) + white * 0.03;
    this.chroma += (targetChroma - this.chroma) * (1 - Math.pow(0.0005, dt));
    const u = this.fx.uniforms; u.uChroma.value = this.chroma; u.uWhite.value = white; u.uTime.value = time; u.uBlur.value = this.reduced ? 0 : white * 0.08 + this.chroma * 1.5;
    this.white = white;

    this.composer.render(dt);
  }

  _setRoom(room) {
    this.room = room; this._roomSet = true;
    const out = room === 'out';
    this.outside.visible = out; this.inside.visible = !out;
    const c = out ? MIST : FROST;
    this.scene.background.copy(c); this.scene.fog.color.copy(c); this.scene.fog.density = out ? 0.0145 : 0.034;
    this.scene.environmentIntensity = out ? 0.45 : 0.85; this.hemi.intensity = out ? 0.38 : 0.7;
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
