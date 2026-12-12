import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { World } from './world.js';
import { loadAssets } from './assets.js';

gsap.registerPlugin(ScrollTrigger);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 760px)').matches || matchMedia('(pointer: coarse)').matches;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------------------------------------------------------------- scroll
let lenis = null;
if (!reduced) {
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, anchors: true, autoRaf: false });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

const sections = $$('main > section');
let tops = [];
function measure() { tops = sections.map((s) => s.getBoundingClientRect().top + scrollY); }
function progress(y) {
  for (let i = 0; i < tops.length - 1; i++) if (y < tops[i + 1]) return i + (y - tops[i]) / (tops[i + 1] - tops[i]);
  const lastTop = tops[tops.length - 1];
  return tops.length - 1 + Math.min(0, (y - lastTop) / innerHeight);
}

// ---------------------------------------------------------------- loader
const loader = $('.loader'); const countEl = $('[data-count]');
const shown = { v: 0 };
const counter = gsap.to(shown, { v: 70, duration: reduced ? 0.01 : 1.1, ease: 'power1.out', onUpdate: () => { countEl.textContent = String(Math.round(shown.v)).padStart(3, '0'); } });

// ---------------------------------------------------------------- world
let world = null;

async function ready() {
  try {
    const assets = await loadAssets();
    world = new World($('#world'), { phone, reduced, assets });
    window.__rime = world;
  } catch (err) {
    console.warn('The 3D scene could not start, showing the page without it.', err);
    document.documentElement.classList.add('no-webgl');
  }
  try { await document.fonts.ready; } catch (e) { /* fonts are optional */ }
  measure();
  if (world) world.update(0, 0.016, 0, 0); // compile shaders before the curtain lifts
  counter.kill();
  gsap.to(shown, { v: 100, duration: reduced ? 0.01 : 0.5, ease: 'power2.inOut', onUpdate: () => { countEl.textContent = String(Math.round(shown.v)).padStart(3, '0'); },
    onComplete: () => {
      loader.classList.add('is-done');
      if (world && !reduced) gsap.to(world, { intro: 0, duration: 3.2, ease: 'power3.out' });
      scramble($('.hero__manifesto .label'));
    } });
}
ready();
setTimeout(() => loader.classList.add('is-done'), 20000); // never hold the page hostage

// ---------------------------------------------------------------- frame loop
let lastY = scrollY, lastT = performance.now(), visible = true;
document.addEventListener('visibilitychange', () => { visible = !document.hidden; });
gsap.ticker.add(() => {
  if (!visible) return;
  const now = performance.now(); const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  const y = lenis ? lenis.scroll : scrollY; const speed = (y - lastY) / Math.max(dt, 0.001); lastY = y;
  const f = progress(y);
  if (world) { world.update(f, dt, speed, now / 1000); drawHud(); }
  setNav(Math.round(f));
});

addEventListener('resize', () => { measure(); if (world) world.resize(); });
addEventListener('pointermove', (e) => { if (world && e.pointerType === 'mouse') world.setPointer((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1)); }, { passive: true });

// ---------------------------------------------------------------- HUD on the crystals
const hud = $('.hud'); const tags = $$('.hud__tag', hud); const paths = $$('.hud__lines path', hud);
const HUD = [
  { a: 'SAMPLE_01 // WHEAT\nBANK_DUP  0412-A', b: 'TEMP  <b>−18.0 °C</b>\nPACK  FOIL ×3', c: 'MC 5.0 %\nLIFE ≈ 1,700 Y' },
  { a: 'SAMPLE_02 // BARLEY\nBANK_DUP  0977-C', b: 'TEMP  <b>−18.0 °C</b>\nPACK  FOIL ×3', c: 'MC 5.0 %\nLIFE ≈ 2,000 Y' },
  { a: 'SAMPLE_03 // SORGHUM\nBANK_DUP  1630-B', b: 'TEMP  <b>−18.0 °C</b>\nPACK  FOIL ×3', c: 'MC 5.0 %\nLIFE ≈ 20,000 Y' },
];
let hudFor = -1;
function drawHud() {
  const a = world.anchors();
  if (!a || a.weight < 0.05) { hud.style.opacity = 0; hudFor = -1; return; }
  if (world.active !== hudFor) {
    hudFor = world.active; const d = HUD[hudFor];
    tags[0].innerHTML = d.a; tags[1].innerHTML = d.b; tags[2].innerHTML = d.c;
    tags.forEach((t) => scramble(t, true));
  }
  hud.style.opacity = Math.min(1, a.weight * 1.6);
  const offs = phone ? [[34, -46], [22, 30], [-150, 40]] : [[46, -64], [56, 44], [-190, 52]];
  a.points.forEach((p, i) => {
    const [ox, oy] = offs[i]; const tw = tags[i].offsetWidth || 120;
    const tx = Math.min(Math.max(p.x + ox, 12), innerWidth - tw - 12), ty = p.y + oy;
    tags[i].style.transform = `translate(${tx.toFixed(1)}px, ${(ty - 8).toFixed(1)}px)`;
    const ex = tx > p.x ? tx - 6 : tx + tw + 6;
    paths[i].setAttribute('d', `M${p.x.toFixed(1)} ${p.y.toFixed(1)} L${(p.x + ox * 0.6).toFixed(1)} ${ty.toFixed(1)} L${ex.toFixed(1)} ${ty.toFixed(1)}`);
  });
}

// ---------------------------------------------------------------- text decode on the labels
const GLYPHS = '/\\_<>#%01=+-ABCDEFGHJKLMNPRSTUVXYZ';
function scramble(el, html = false) {
  if (!el || reduced) return;
  const finalHTML = el.innerHTML; const text = el.textContent; const len = text.length;
  const start = performance.now(); const dur = 520 + len * 9;
  if (el._scr) cancelAnimationFrame(el._scr);
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur); const shown = Math.floor(p * len);
    let out = '';
    for (let i = 0; i < len; i++) { const ch = text[i]; out += (i < shown || ch === ' ' || ch === '\n') ? ch : GLYPHS[(Math.random() * GLYPHS.length) | 0]; }
    el.textContent = out;
    if (p < 1) el._scr = requestAnimationFrame(step); else { if (html) el.innerHTML = finalHTML; else el.textContent = text; el._scr = 0; }
  };
  el._scr = requestAnimationFrame(step);
}
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { scramble(e.target); io.unobserve(e.target); } }), { threshold: 1 });
$$('[data-scramble]').forEach((el) => { if (!el.closest('.hero__manifesto')) io.observe(el); });

// ---------------------------------------------------------------- section index
const navLinks = $$('[data-nav]'); let navAt = -1;
function setNav(i) {
  if (i === navAt) return; navAt = i;
  navLinks.forEach((a) => a.setAttribute('aria-current', String(+a.dataset.nav === i)));
}

// ---------------------------------------------------------------- telemetry
const tempEl = $('[data-temp]'), rhEl = $('[data-rh]');
setInterval(() => {
  const t = -18 + Math.round((Math.random() - 0.5) * 2) / 10; const rh = 4.9 + Math.round((Math.random() - 0.5) * 2) / 10;
  tempEl.textContent = (t < 0 ? '−' : '') + Math.abs(t).toFixed(1); rhEl.textContent = rh.toFixed(1);
}, 2200);

// ---------------------------------------------------------------- sound: wind in the mountain and a low hum from the halls
const soundBtn = $('.sound'); let audio = null;
function buildAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const len = ctx.sampleRate * 4; const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.7;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07; const lfoGain = ctx.createGain(); lfoGain.gain.value = 320;
  lfo.connect(lfoGain).connect(lp.frequency);
  const wind = ctx.createGain(); wind.gain.value = 0.5;
  src.connect(lp).connect(wind);
  const hum = ctx.createGain(); hum.gain.value = 0.0;
  [55, 82.4, 110.3].forEach((fq, i) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fq; const g = ctx.createGain(); g.gain.value = [0.05, 0.025, 0.012][i]; o.connect(g).connect(hum); o.start(); });
  const master = ctx.createGain(); master.gain.value = 0;
  wind.connect(master); hum.connect(master); master.connect(ctx.destination);
  src.start(); lfo.start();
  return { ctx, master, wind, hum };
}
soundBtn.addEventListener('click', () => {
  const on = soundBtn.getAttribute('aria-pressed') !== 'true';
  if (on && !audio) audio = buildAudio();
  if (audio) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
    const t = audio.ctx.currentTime; audio.master.gain.cancelScheduledValues(t); audio.master.gain.setTargetAtTime(on ? 0.7 : 0, t, 0.4);
  }
  soundBtn.setAttribute('aria-pressed', String(on)); soundBtn.querySelector('span').textContent = `Sound: ${on ? 'On' : 'Off'}`;
});
// inside the vault the wind drops and the halls hum
setInterval(() => {
  if (!audio || !world) return; const t = audio.ctx.currentTime; const inside = world.room === 'in';
  audio.wind.gain.setTargetAtTime(inside ? 0.12 : 0.5, t, 0.8); audio.hum.gain.setTargetAtTime(inside ? 1 : 0.15, t, 0.8);
}, 300);
