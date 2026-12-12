// Rime: the procedural models. Everything is built from code at load: no model files.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, t) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const UP = V(0, 1, 0);

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function h3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function vn3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w);
}
function fbm3(x, y, z, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * vn3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; } return s / (1 - Math.pow(0.5, oct)); }
const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

// smooth normals across vertices that share a position (sphere seams, box face borders)
function weldNormals(geo) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, sums = new Map(), keys = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`; keys.push(k);
    const s = sums.get(k) || [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sums.set(k, s);
  }
  const t = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const s = sums.get(keys[i]); t.set(s[0], s[1], s[2]).normalize(); n.setXYZ(i, t.x, t.y, t.z); }
  n.needsUpdate = true; return geo;
}
// box-projected UVs, so faceted hulls can take a texture
function planarUV(geo, scale = 0.5, ou = 0, ov = 0) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v; if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale + 0.5 + ou; uv[i * 2 + 1] = v * scale + 0.5 + ov;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
function canvasTex(size, paint) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); paint(g, size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
export function grainTexture(size = 256, seed = 1, scale = 6) {
  return canvasTex(size, (g, s) => {
    const img = g.createImageData(s, s); const r = rng(seed);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = Math.floor((vn3(x / scale, y / scale, seed) * 0.6 + r() * 0.4) * 255); const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
// roughness for ice: mostly clear, with frosted patches and fine scratches
export function frostTexture(size = 512, seed = 3) {
  return canvasTex(size, (g, s) => {
    const img = g.createImageData(s, s); const r = rng(seed);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const f = fbm3(x / 60, y / 60, seed, 5); const patch = smooth(0.6, 0.82, f);
      const v = 0.05 + patch * 0.42 + r() * 0.03; const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.floor(v * 255); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 90; k++) {
      const x = r() * s, y = r() * s, a = r() * Math.PI, l = 10 + r() * 90;
      g.strokeStyle = `rgba(150,150,150,${0.2 + r() * 0.4})`; g.lineWidth = 0.6 + r();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  });
}

// ---------------------------------------------------------------- seeds
const PAL = {
  wheat: ['#c4863d', '#74461d', '#e3c18a'],
  barley: ['#d6b26a', '#9a7333', '#ecd6a2'],
  sorghum: ['#7a2c14', '#200c06', '#c6a06e'],
};
function kernelGeometry(kind) {
  const geo = new THREE.SphereGeometry(1, 128, 96);
  const p = geo.attributes.position, col = new Float32Array(p.count * 3);
  const [base, darkC, lightC] = PAL[kind].map((h) => new THREE.Color(h)); const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const sx = p.getX(i), sy = clamp(p.getY(i), -1, 1), sz = p.getZ(i);
    const rho = Math.sqrt(Math.max(0, 1 - sy * sy)), ang = Math.atan2(sz, sx);
    const dv = angDiff(ang, Math.PI / 2), dd = angDiff(ang, -Math.PI / 2); // from the belly, from the back
    const grain = fbm3(sx * 7 + 3, sy * 7, sz * 7, 3);
    let r, rx, rz, Y, dark = 0, light = 0;
    if (kind === 'wheat') {
      let prof = Math.pow(rho, 0.78);
      if (sy < -0.55) prof *= 1 - Math.pow((-sy - 0.55) / 0.45, 2) * 0.24; // the germ end narrows
      const crease = Math.exp(-Math.pow(dv / 0.17, 2)) * Math.pow(rho, 0.5);
      const cheek = Math.exp(-Math.pow(dv / 0.75, 2)) * 0.05;
      const germ = Math.exp(-Math.pow(dd / 0.55, 2)) * Math.exp(-Math.pow((sy + 0.78) / 0.17, 2));
      r = prof * (1 + cheek - crease * 0.42 + germ * 0.07 + (grain - 0.5) * 0.025);
      rx = Math.cos(ang) * r * 0.5; rz = Math.sin(ang) * r * 0.46; Y = sy;
      dark = crease * 0.85; light = germ * 0.8 + smooth(0.86, 1, sy) * 0.3;
    } else if (kind === 'barley') {
      const prof = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sy), 1.7)), 0.85);
      const vein = Math.pow(Math.abs(Math.cos(ang * 2.5)), 12); // five lemma veins
      const groove = Math.exp(-Math.pow(dv / 0.22, 2)) * rho;
      r = prof * (1 + vein * 0.05 - groove * 0.22 + (grain - 0.5) * 0.03);
      rx = Math.cos(ang) * r * 0.42 + 0.06 * sy * sy; rz = Math.sin(ang) * r * 0.34; Y = sy * 1.3;
      dark = vein * 0.45 * rho + groove * 0.45 + smooth(0.72, 1, Math.abs(sy)) * 0.55; light = (1 - vein) * 0.12;
    } else {
      const prof = Math.pow(rho, 0.92);
      const emb = Math.exp(-Math.pow(dv / 0.42, 2)) * Math.exp(-Math.pow((sy + 0.22) / 0.3, 2)); // the germ, on one face
      const hilum = Math.exp(-Math.pow((sy + 0.965) / 0.05, 2));
      r = prof * (1 - smooth(0.3, 0.7, emb) * 0.06 + (grain - 0.5) * 0.03);
      rx = Math.cos(ang) * r * 0.6; rz = Math.sin(ang) * r * 0.52; Y = sy * 0.58 * (sy < 0 ? 1.06 : 1);
      const rim = smooth(0.18, 0.32, emb) * (1 - smooth(0.36, 0.5, emb)); // a dark edge round the germ
      dark = hilum + smooth(0.3, 1, sy) * 0.25 + rim * 0.6; light = smooth(0.45, 0.7, emb) * 0.75;
    }
    p.setXYZ(i, rx, Y, rz);
    const streak = kind === 'sorghum' ? 0.5 : vn3(Math.cos(ang) * 4, Math.sin(ang) * 4, sy * 1.4 + 2); // fine lengthwise striations
    c.copy(base).lerp(darkC, clamp(dark + (streak - 0.5) * 0.25, 0, 1)).lerp(lightC, clamp(light, 0, 1)).multiplyScalar(0.8 + grain * 0.4);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return weldNormals(geo);
}
const SEED_LOOK = {
  wheat: { rough: 0.5, clearcoat: 0.25, sheen: 0.5 },
  barley: { rough: 0.68, clearcoat: 0.1, sheen: 0.6 },
  sorghum: { rough: 0.36, clearcoat: 0.45, sheen: 0.15 },
};
export function seedModel(kind) {
  const look = SEED_LOOK[kind]; const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff', vertexColors: true, roughness: look.rough, clearcoat: look.clearcoat, clearcoatRoughness: 0.4,
    sheen: look.sheen, sheenColor: '#fff0d2', sheenRoughness: 0.5, bumpMap: grainTexture(256, 5, 3), bumpScale: 0.35,
  });
  g.add(new THREE.Mesh(kernelGeometry(kind), mat));
  const r = rng(kind.length * 31);
  if (kind === 'wheat') { // the brush: fine hairs at the blunt end
    const hair = new THREE.CylinderGeometry(0.0028, 0.006, 1, 4, 1); hair.translate(0, 0.5, 0);
    const n = 80, hairs = new THREE.InstancedMesh(hair, new THREE.MeshStandardMaterial({ color: '#f1e3c4', roughness: 0.8 }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), d = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2, t = Math.sqrt(r()) * 0.36, rr = Math.pow(Math.sin(t), 0.78);
      const pos = V(Math.cos(a) * rr * 0.49, Math.cos(t) * 0.99, Math.sin(a) * rr * 0.45);
      d.set(pos.x * 1.6 + (r() - 0.5) * 0.3, 1, pos.z * 1.6 + (r() - 0.5) * 0.3).normalize(); q.setFromUnitVectors(UP, d);
      m.compose(pos, q, V(1, 0.06 + r() * 0.11, 1)); hairs.setMatrixAt(k, m);
    }
    g.add(hairs);
  } else if (kind === 'barley') { // the stub of the awn
    const awn = new THREE.ConeGeometry(0.03, 0.55, 8); awn.translate(0, 0.27, 0);
    const a = new THREE.Mesh(awn, new THREE.MeshStandardMaterial({ color: '#a8854a', roughness: 0.7 }));
    a.position.set(0.06, 1.27, 0); a.rotation.z = -0.18; g.add(a);
  }
  return g;
}

// ---------------------------------------------------------------- ice
// a hexagonal ice crystal: a six-sided prism with blunt, uneven points
export function crystalGeometry(r, { radius = 1, half = 1, tip = 1.75, tipR = 0.34, squash = 0.86 } = {}) {
  const pts = []; const a0 = r() * Math.PI;
  for (const s of [-1, 1]) {
    for (let k = 0; k < 6; k++) {
      const a = a0 + k * Math.PI / 3 + (r() - 0.5) * 0.12, rr = radius * (0.92 + r() * 0.14);
      pts.push(V(Math.cos(a) * rr, s * (half + (r() - 0.5) * 0.28), Math.sin(a) * rr * squash));
    }
    const n = 3 + Math.floor(r() * 2), ta = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const a = ta + k * Math.PI * 2 / n + (r() - 0.5) * 0.4, rr = tipR * (0.6 + r() * 0.8);
      pts.push(V(Math.cos(a) * rr + (r() - 0.5) * 0.15 * radius, s * (tip + (r() - 0.5) * 0.3 * radius), Math.sin(a) * rr * squash));
    }
  }
  for (let k = 0; k < 6; k++) { // a slight belly, so the sides are not dead flat
    const a = a0 + k * Math.PI / 3 + (r() - 0.5) * 0.1;
    pts.push(V(Math.cos(a) * radius * 1.03, (r() - 0.5) * half * 0.5, Math.sin(a) * radius * 1.03 * squash));
  }
  return planarUV(new ConvexGeometry(pts), 0.45);
}

// a cut ice block: uneven faces, a chipped corner, snow lying on whatever faces up
export function iceBlockGeometry(seed) {
  const geo = new RoundedBoxGeometry(1, 1, 1, 7, 0.1); const r = rng(seed);
  const p = geo.attributes.position, d = new THREE.Vector3();
  const chip = V(r() < 0.5 ? -0.5 : 0.5, r() < 0.5 ? -0.5 : 0.5, 0.5); const chipR = 0.22 + r() * 0.15;
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i); const len = d.length(); const dir = d.clone().divideScalar(len || 1);
    let off = (fbm3(d.x * 2.2 + seed, d.y * 2.2, d.z * 2.2, 5) - 0.5) * 0.13 + (vn3(d.x * 9, d.y * 9 + seed, d.z * 9) - 0.5) * 0.02;
    const dc = d.distanceTo(chip); if (dc < chipR) off -= (1 - dc / chipR) * 0.09;
    d.addScaledVector(dir, off); p.setXYZ(i, d.x, d.y, d.z);
  }
  weldNormals(geo);
  const n = geo.attributes.normal, col = new Float32Array(p.count * 3);
  const ice = new THREE.Color('#d3dfe9'), deep = new THREE.Color('#bfd2e3'), snow = new THREE.Color('#f6f8fb'), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const tone = fbm3(x * 1.7 - seed, y * 1.7, z * 1.7, 3);
    c.copy(ice).lerp(deep, smooth(0.45, 0.8, tone) * 0.7);
    const lie = smooth(0.45, 0.8, n.getY(i)) * smooth(0.3, 0.55, fbm3(x * 4, y * 4 + seed, z * 4, 3));
    c.lerp(snow, lie); col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return planarUV(geo, 0.85, r(), r());
}
// what is frozen into a block: cloudy depth, white fracture planes, trapped bubbles
export function iceTexture(size = 512, seed = 7) {
  const t = canvasTex(size, (g, s) => {
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const f = fbm3(x / 110, y / 110, seed, 5), v = 0.84 + (f - 0.5) * 0.22; const i = (y * s + x) * 4;
      img.data[i] = Math.floor(v * 232); img.data[i + 1] = Math.floor(v * 242); img.data[i + 2] = Math.floor(v * 252); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const r = rng(seed); g.lineCap = 'round';
    for (let k = 0; k < 16; k++) { // fracture planes seen edge-on
      let x = r() * s, y = r() * s, a = r() * Math.PI * 2; g.strokeStyle = `rgba(255,255,255,${0.35 + r() * 0.4})`; g.lineWidth = 0.8 + r() * 2.2;
      g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 6; j++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 22; y += Math.sin(a) * 22; g.lineTo(x, y); } g.stroke();
    }
    for (let k = 0; k < 10; k++) { // a few darker cracks
      let x = r() * s, y = r() * s, a = r() * Math.PI * 2; g.strokeStyle = 'rgba(120,145,170,0.35)'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 4; j++) { a += (r() - 0.5) * 1.2; x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); } g.stroke();
    }
    for (let k = 0; k < 260; k++) { // bubbles, in loose trails
      const x = r() * s, y = r() * s, rad = 0.6 + Math.pow(r(), 3) * 3.5;
      g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.5})`; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
  });
  t.colorSpace = THREE.SRGBColorSpace; return t;
}

// a soft cushion of snow for a flat top
export function snowPillow(w, d, seed) {
  const geo = new THREE.PlaneGeometry(w, d, 48, 64); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); const e = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z));
    const t = smooth(0, 0.32, e); const n = fbm3(x * 2 + seed, z * 2, seed, 4);
    p.setY(i, t * (0.13 + (n - 0.5) * 0.08) - (1 - t) * 0.05);
  }
  geo.computeVertexNormals(); return geo;
}
// a wind-cut drift: a squashed, lumpy dome
export function driftGeometry(seed) {
  const geo = new THREE.SphereGeometry(1, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2); const p = geo.attributes.position; const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i); const k = 1 + (fbm3(d.x * 1.8 + seed, d.y * 1.8, d.z * 1.8, 4) - 0.5) * 0.5;
    d.multiplyScalar(k); d.y *= 1 - Math.max(0, d.z) * 0.35; // the lee side is steeper
    p.setXYZ(i, d.x, d.y, d.z);
  }
  return weldNormals(geo);
}
// an icicle: base at y 0, point at y -1, with a little wobble
export function icicleGeometry() {
  const geo = new THREE.ConeGeometry(1, 1, 7, 6); geo.rotateX(Math.PI); geo.translate(0, -0.5, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + Math.sin(y * 23) * 0.12; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  geo.computeVertexNormals(); return geo;
}

// ---------------------------------------------------------------- the halls
// the vault: a rough arch cut through rock, its axis along z
export function tunnelGeometry(len, R = 4.9) {
  const geo = new THREE.CylinderGeometry(R, R, len, 72, Math.round(len / 1.2), true, Math.PI / 2 - 0.24, Math.PI + 0.48);
  geo.rotateX(Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (fbm3(x * 0.35, y * 0.35, z * 0.11, 5) - 0.5) * 0.16 + (vn3(x * 2.2, y * 2.2, z * 0.8) - 0.5) * 0.02;
    p.setX(i, x * k); p.setY(i, y * k);
  }
  geo.computeVertexNormals(); return geo;
}
// the label on a seed box: a barcode, a few lines of print, the bank's colour square
export function labelTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d'); const r = rng(9);
  g.fillStyle = '#f3f2ec'; g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#16202a'; let x = 18;
  while (x < 150) { const w = 1 + Math.floor(r() * 4); g.fillRect(x, 92, w, 48); x += w + 1 + Math.floor(r() * 3); }
  g.fillStyle = '#5b6570'; [[18, 22, 150], [18, 40, 110], [18, 58, 130]].forEach(([lx, ly, lw]) => g.fillRect(lx, ly, lw, 8));
  g.fillStyle = '#e2561a'; g.fillRect(196, 22, 40, 40);
  g.fillStyle = '#5b6570'; g.fillRect(176, 100, 60, 8); g.fillRect(176, 118, 44, 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
