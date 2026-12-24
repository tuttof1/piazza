// Tutto F1 · La piazza · v1
// three.js 0.170 · tutto costruito in codice (niente modelli esterni, tranne gli alberi EZ-Tree, MIT)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const $ = id => document.getElementById(id);
const pausa = () => new Promise(r => setTimeout(r, 0));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const liscio = k => k * k * (3 - 2 * k);
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
let quota = 0;
const avanz = (p, t) => { quota = Math.max(quota, p); $('barraCarica').style.width = quota + '%'; if (t) $('caricaTesto').textContent = t; };

// numeri casuali ripetibili (la piazza è sempre uguale)
let semeR = 12345;
const rnd = () => { semeR = (semeR * 1664525 + 1013904223) >>> 0; return semeR / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();

// ------------------------------------------------------------------ renderer
const canvas = $('scena');
const mobile = matchMedia('(pointer:coarse)').matches;
const parametri = new URLSearchParams(location.search);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  $('errore').style.display = 'flex';
  $('errore').textContent = 'Questo telefono non riesce a mostrare la piazza in 3D (WebGL non disponibile).';
  throw e;
}
// ---- qualità grafica: 6 livelli, scelta dall'utente e ricordata sul dispositivo; si parte da Ultra
const DPR = devicePixelRatio || 1;
const QUAL = [
  { id: 'ultra', nome: 'Ultra', pr: Math.min(DPR, 3), ombra: 4096, vicino: 120, erba: 5000, ombre: true },
  { id: 'massima', nome: 'Massima', pr: Math.min(DPR, 2), ombra: 2048, vicino: 85, erba: 3000, ombre: true },
  { id: 'ottima', nome: 'Ottima', pr: Math.min(DPR, 1.6), ombra: 2048, vicino: 65, erba: 1800, ombre: true },
  { id: 'buona', nome: 'Buona', pr: Math.min(DPR, 1.25), ombra: 1024, vicino: 50, erba: 900, ombre: true },
  { id: 'sufficiente', nome: 'Sufficiente', pr: 1, ombra: 1024, vicino: 35, erba: 0, ombre: true },
  { id: 'leggera', nome: 'Leggera', pr: Math.min(DPR, 0.85), ombra: 512, vicino: 0, erba: 0, ombre: false },
];
const leggi = k => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const scrivi = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { } };
// v14: di base la qualità è AUTOMATICA (si regola da sola su ogni dispositivo); una scelta a mano dal menu la blocca
let AUTO_Q = !(parametri.get('qualita') || leggi('tuttof1_piazza_qualita2'));
let qualIdx = Math.max(0, QUAL.findIndex(q => q.id === (parametri.get('qualita') || leggi('tuttof1_piazza_qualita2') || leggi('tuttof1_piazza_auto') || 'ultra')));
const QUAL_ATT = () => QUAL[qualIdx];
let pr = QUAL_ATT().pr;
if (parametri.get('pr')) pr = parseFloat(parametri.get('pr'));
renderer.setPixelRatio(pr);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = parseFloat(parametri.get('esp') || '0.62');
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.15, 6000);
camera.rotation.order = 'YXZ';
let sporco = true;

// ------------------------------------------------------------------ trame disegnate (niente foto)
function hash(x, y, s) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi; const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, y, s, o = 4) { let t = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { t += a * vnoise(x * f, y * f, s + i * 7); a *= 0.5; f *= 2; } return t; }
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb = true, rx = 1, ry = 1) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = ANISO; return t; }
// riempie pixel per pixel con una funzione (x,y) -> [r,g,b] (tileabile se la funzione lo è)
function pixel(w, h, f) {
  const c = cnv(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, gg, b] = f(x, y); const i = (y * w + x) * 4; d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
// rumore tileabile su periodo p
function tnoise(x, y, p, s) {
  const f = (xx, yy) => vnoise(((xx % p) + p) % p, ((yy % p) + p) % p, s);
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = f(xi, yi), b = f(xi + 1, yi), c = f(xi, yi + 1), d = f(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tfbm(x, y, p, s, o = 4) { let t = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { t += a * tnoise(x * f, y * f, p * f, s + i * 7); a *= 0.5; f *= 2; } return t; }

const T = {};
// trame fotografiche libere (Poly Haven, CC0): se ci sono, sostituiscono quelle disegnate
const FOTO_TRAME = { prato: 'grass004', prato2: 'grass001', asfalto: 'asphalt_02', pietra: 'concrete_pavers_02', cubetti: 'cobblestone_floor_08', ciottolato: 'cobblestone_color', ghiaia: 'gravel_floor', sentiero: 'forest_ground_04', mattBrabham: 'worn_brick_floor', mattRenault: 'herringbone_brick_02', mattMercedes: 'patterned_brick_floor', mattTyrrell: 'herringbone_brick', mattLotus: 'brick_pavement', marciapiede: 'concrete_pavement' };   // v7: foto scelte da Luca (Poly Haven e ambientCG, CC0)
const FOTO = {};
async function caricaFoto() {
  const tl = new THREE.TextureLoader();
  const prendi = (url, srgb) => tl.loadAsync(url).then(t => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; return t; }).catch(() => null);
  const lista = [];
  for (const [k, n] of Object.entries(FOTO_TRAME)) { lista.push(prendi(`risorse/trame/${n}_diff.webp`, true).then(t => { if (t) FOTO[k] = t; })); lista.push(prendi(`risorse/trame/${n}_nor_gl.webp`, false).then(t => { if (t) FOTO[k + 'N'] = t; })); }
  await Promise.all(lista);
}
function creaTrame() {
  const N = 256;
  // prato: verde vivo con chiazze
  T.prato = tex(pixel(N, N, (x, y) => { const n = tfbm(x / 16, y / 16, N / 16, 3, 4), m = hash(x, y, 9); const k = 0.72 + n * 0.36 + (m - 0.5) * 0.22, fil = hash(x, y >> 1, 10) > 0.8 ? 1.12 : 1; return [64 * k * fil + 10 * n, 112 * k * fil, 42 * k]; }), true, 1, 1);
  // asfalto
  T.asfalto = tex(pixel(N, N, (x, y) => { const n = tfbm(x / 20, y / 20, N / 20, 5, 3), m = hash(x, y, 4); const v = 58 + n * 22 + (m > 0.93 ? 30 : m < 0.05 ? -14 : 0); return [v, v, v + 3]; }));
  // pietra chiara a lastre (vialetti): 512 px, lastre sfalsate con toni diversi, bordi smussati e piccole macchie
  { const NN = 512, bw = 128, bh = 84;
    const alt = pixel(NN, NN, (x, y) => { const riga = Math.floor(y / bh), sx = x + (riga % 2) * 64, ux = sx % bw, uy = y % bh, b = Math.min(ux, bw - ux, uy, bh - uy); return [255 * Math.min(1, b / 4) * (0.96 + tfbm(x / 9, y / 9, NN / 9, 18, 3) * 0.04), 0, 0]; });
    T.pietra = tex(pixel(NN, NN, (x, y) => { const riga = Math.floor(y / bh), sx = x + (riga % 2) * 64, ix = Math.floor(sx / bw) % 4, ux = sx % bw, uy = y % bh, b = Math.min(ux, bw - ux, uy, bh - uy); const tono = 0.9 + hash(ix, riga, 3) * 0.12, n = tfbm(x / 14, y / 14, NN / 14, 8, 4), mac = tfbm(x / 3, y / 3, NN / 3, 9, 2); const v = b < 2 ? 118 : (172 + n * 40 + (mac - 0.5) * 14) * tono * (b < 5 ? 0.93 : 1); return [v * 1.0, v * 0.965, v * 0.9]; }));
    T.pietraN = tex(normaleDaBase(alt, 1.4), false); }
  // cubetti (vialetti delle viste nel contesto)
  T.cubetti = tex(pixel(N, N, (x, y) => {
    const b = 32, riga = Math.floor(y / b), sx = x + (riga % 2) * 16, ux = sx % b, uy = y % b;
    const bordo = Math.min(ux, b - ux, uy, b - uy);
    const tono = 0.86 + hash(Math.floor(sx / b), riga, 5) * 0.18, n = tfbm(x / 8, y / 8, N / 8, 2, 2);
    const v = bordo < 2 ? 104 : (168 + n * 30) * tono * (bordo < 4 ? 0.9 : 1);
    return [v, v * 0.95, v * 0.88];
  }));
  // mattoni rossi
  T.mattoni = tex(pixel(N, N, (x, y) => {
    const bw = 64, bh = 21, riga = Math.floor(y / bh), sx = x + (riga % 2) * 32, ux = sx % bw, uy = y % bh;
    const malta = ux < 3 || uy < 3;
    const h = hash(Math.floor(sx / bw), riga, 11), n = tfbm(x / 6, y / 6, N / 6, 6, 2);
    if (malta) return [196, 188, 172];
    const k = 0.75 + h * 0.4 + n * 0.12; return [150 * k, 62 * k, 44 * k];
  }));
  // mattoni chiari (sala dei pionieri)
  T.mattoniChiari = tex(pixel(N, N, (x, y) => {
    const bw = 64, bh = 21, riga = Math.floor(y / bh), sx = x + (riga % 2) * 32, ux = sx % bw, uy = y % bh;
    if (ux < 3 || uy < 3) return [214, 204, 186];
    const k = 0.82 + hash(Math.floor(sx / bw), riga, 12) * 0.3; return [178 * k, 128 * k, 96 * k];
  }));
  // mattoni bianchi verniciati (Williams)
  T.mattoniBianchi = tex(pixel(N, N, (x, y) => {
    const bw = 64, bh = 21, riga = Math.floor(y / bh), sx = x + (riga % 2) * 32, ux = sx % bw, uy = y % bh;
    if (ux < 2 || uy < 2) return [208, 208, 206];
    const k = 0.94 + hash(Math.floor(sx / bw), riga, 13) * 0.06; return [240 * k, 240 * k, 236 * k];
  }));
  // tavole di legno scuro (Tyrrell)
  T.legno = tex(pixel(N, N, (x, y) => {
    const tw = 32, ix = Math.floor(x / tw), ux = x % tw;
    if (ux < 2) return [40, 28, 18];
    const h = hash(ix, 0, 21), n = tfbm(x / 3, y / 40, N / 3, 22, 3), venatura = Math.sin(y / 6 + n * 8 + h * 20) * 0.08;
    const k = 0.62 + h * 0.35 + venatura + n * 0.2; return [120 * k, 84 * k, 54 * k];
  }));
  // pietra calcarea (Renault, pionieri)
  T.calcare = tex(pixel(N, N, (x, y) => {
    const bh = 64, riga = Math.floor(y / bh), sx = x + (riga % 2) * 64, ux = sx % 128, uy = y % bh;
    if (ux < 2 || uy < 2) return [190, 182, 166];
    const n = tfbm(x / 14, y / 14, N / 14, 31, 4), k = 0.9 + n * 0.14 + hash(Math.floor(sx / 128), riga, 3) * 0.05;
    return [226 * k, 218 * k, 200 * k];
  }));
  // acciaio spazzolato (orizzontale)
  T.acciaio = tex(pixel(N, N, (x, y) => { const n = tnoise(x / 64, y * 3, N / 64, 41) * 0.5 + hash(0, y, 42) * 0.5; const v = 168 + n * 60; return [v, v + 2, v + 6]; }));
  // lamiera verniciata ondulata (Lotus) in toni di grigio: il colore lo dà il materiale
  T.lamiera = tex(pixel(N, N, (x, y) => { const v = 200 + Math.sin(x / N * Math.PI * 16) * 40; return [v, v, v]; }));
  // intonaco bianco
  T.intonaco = tex(pixel(N, N, (x, y) => { const n = tfbm(x / 12, y / 12, N / 12, 51, 4); const v = 236 + n * 16; return [v, v, v - 3]; }));
  // tegole/ardesia del tetto
  T.ardesia = tex(pixel(N, N, (x, y) => { const bh = 16, riga = Math.floor(y / bh), sx = x + (riga % 2) * 12, ux = sx % 24, uy = y % bh; if (uy < 2 || ux < 1) return [40, 42, 48]; const k = 0.8 + hash(Math.floor(sx / 24), riga, 61) * 0.3; return [78 * k, 82 * k, 92 * k]; }));
  // parquet a listelli lunghi color miele (Benetton)
  T.parquet = tex(pixel(N, N, (x, y) => { const lh = 16, r = Math.floor(y / lh), sx = x + hash(r, 0, 71) * N, ix = Math.floor(sx / 128); if (y % lh < 1 || sx % 128 < 1) return [120, 80, 40]; const k = 0.85 + hash(ix, r, 72) * 0.25 + Math.sin(sx / 9 + y) * 0.03; return [214 * k, 158 * k, 92 * k]; }));
  // acqua: mappa delle normali che si muove
  const ac = pixel(N, N, (x, y) => { const e = 1, h = (a, b) => tfbm(a / 24, b / 24, N / 24, 81, 3); const dx = h(x + e, y) - h(x - e, y), dy = h(x, y + e) - h(x, y - e); return [128 + dx * 600, 128 + dy * 600, 255]; });
  T.acquaN = tex(ac, false, 1, 1);
  for (const k of Object.keys(FOTO_TRAME)) { if (FOTO[k]) T[k] = FOTO[k]; if (FOTO[k + 'N']) T[k + 'N'] = FOTO[k + 'N']; }
  if (!T.legnoP) T.legnoP = T.legno; if (!T.ghiaia) T.ghiaia = T.cubetti;
}
function normaleDaBase(c, forza) { const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data; const H = (x, y) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255; return pixel(w, h, (x, y) => { const dx = (H(x + 1, y) - H(x - 1, y)) * forza, dy = (H(x, y + 1) - H(x, y - 1)) * forza, l = Math.hypot(dx, dy, 1); return [(-dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255]; }); }
function ripeti(t, rx, ry) { const c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); return c; }

// testo su tela (insegne, pannelli)
function tela(w, h, disegna) { const c = cnv(w, h), g = c.getContext('2d'); disegna(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t; }
function adatta(g, testo, font, maxW, size) { let s = size; g.font = font.replace('#', s); while (g.measureText(testo).width > maxW && s > 8) { s -= 2; g.font = font.replace('#', s); } return s; }
// lettere staccate (insegna a lettere singole) su sfondo trasparente
function scritta(testo, { font = '700 #px "Barlow Condensed"', colore = '#111', w = 2048, h = 256, size = 200, spaz = 0, ombra = null, contorno = null, corsivo = false } = {}) {
  return tela(w, h, (g) => {
    g.clearRect(0, 0, w, h);
    adatta(g, testo, font, w * 0.96, size);
    if ('letterSpacing' in g) g.letterSpacing = spaz + 'px';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (corsivo) { g.translate(w / 2, h / 2); g.transform(1, 0, -0.18, 1, 0, 0); g.translate(-w / 2, -h / 2); }
    if (ombra) { g.shadowColor = ombra; g.shadowBlur = 18; }
    if (contorno) { g.lineWidth = 10; g.strokeStyle = contorno; g.strokeText(testo, w / 2, h / 2 + 6); }
    g.fillStyle = colore; g.fillText(testo, w / 2, h / 2 + 6);
  });
}

// ------------------------------------------------------------------ materiali
const MAT = {};
const tuttiMat = [];
function M(p) {
  if (p.map && !p.normalMap) { for (const k of Object.keys(FOTO_TRAME)) if (T[k + 'N'] && p.map.source === T[k].source) { p.normalMap = ripeti(T[k + 'N'], p.map.repeat.x, p.map.repeat.y); p.normalScale = new THREE.Vector2(0.8, 0.8); } }
  const m = new THREE.MeshStandardMaterial(p); tuttiMat.push(m); return m;
}
function creaMateriali() {
  MAT.prato = M({ map: ripeti(T.prato, 1, 1), roughness: 0.95 });
  T.macro = tex(pixel(128, 128, (x, y) => { const n = tfbm(x / 12, y / 12, 128 / 12, 91, 5); const v = 255 * n; return [v, v, v]; }), false);
  MAT.prato.onBeforeCompile = (sh) => {
    sh.uniforms.macro = { value: T.macro };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondo = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo; uniform sampler2D macro;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat mm = texture2D(macro, vMondo / 160.0).r * 0.65 + texture2D(macro, vMondo / 37.0).r * 0.35; diffuseColor.rgb *= mix(vec3(0.78, 0.8, 0.72), vec3(1.12, 1.1, 1.0), mm);');
  };
  MAT.asfalto = M({ map: ripeti(T.asfalto, 1, 1), roughness: 0.85 });
  MAT.pietra = M({ map: ripeti(T.pietra, 0.5, 0.5), normalMap: ripeti(T.pietraN, 0.5, 0.5), normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.78 });
  MAT.cubetti = M({ map: ripeti(T.cubetti, 1, 1), roughness: 0.85 });
  MAT.bianco = M({ color: 0xf4f3ef, map: ripeti(T.intonaco, 2, 2), roughness: 0.75 });
  MAT.biancoLiscio = M({ color: 0xf6f6f4, roughness: 0.5 });
  MAT.grigioChiaro = M({ color: 0xd9d7d2, roughness: 0.6 });
  MAT.nero = M({ color: 0x1d1e20, roughness: 0.45, metalness: 0.3 });
  MAT.ghisa = M({ color: 0x1a1b1c, roughness: 0.5, metalness: 0.6 });
  MAT.telaio = M({ color: 0x2b2d30, roughness: 0.4, metalness: 0.7 });
  MAT.acciaio = M({ color: 0xd6dade, map: ripeti(T.acciaio, 1, 1), roughness: 0.28, metalness: 0.9 });
  // vetro quasi invisibile (come la prova finale Ferrari): si vede dentro, riflessi leggeri, niente cielo giallo sulle vetrine
  MAT.vetro = new THREE.MeshPhysicalMaterial({ color: 0xe4ecf0, roughness: 0.03, metalness: 0.0, transparent: true, opacity: 0.1, envMapIntensity: 0.55, depthWrite: false });
  MAT.vetroScuro = new THREE.MeshPhysicalMaterial({ color: 0x55636e, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.3, envMapIntensity: 0.6, depthWrite: false });
  MAT.legnoPanca = M({ color: 0x9a6a3c, roughness: 0.7 });
  MAT.siepe = M({ color: 0x3f6b2e, roughness: 0.95 });
  MAT.cespuglio = M({ color: 0x4a7a35, roughness: 0.95, flatShading: true });
  MAT.ortensia = M({ color: 0xf6f6f2, roughness: 0.85, flatShading: true });
  MAT.fioriRossi = M({ color: 0xd52a2a, roughness: 0.85, flatShading: true });
  MAT.terra = M({ color: 0x5b4632, roughness: 1 });
  MAT.roccia = M(FOTO.roccia ? { map: ripeti(T.roccia, 0.5, 0.5), color: 0xcfcac2, roughness: 0.9, flatShading: true } : { color: 0x8d8a84, roughness: 0.9, flatShading: true });
  MAT.lanterna = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 });
  MAT.pietraPonte = M({ color: 0xd8d0c0, map: ripeti(T.calcare, 1, 1), roughness: 0.8 });
  MAT.legnoPonte = M({ color: FOTO.legnoP ? 0xffffff : 0xb08050, map: ripeti(T.legnoP, 1, 1), roughness: 0.75 });
  MAT.pedana = M({ color: 0xf3f3f1, roughness: 0.35 });
  MAT.cordoloR = M({ color: 0xd8141c, roughness: 0.6 });
  MAT.cordoloB = M({ color: 0xf2f2f0, roughness: 0.6 });
}


// ------------------------------------------------------------------ PIANTA (metri; x = est, z = sud, y = alto)
// L'arco d'ingresso è a sud (z positivo): entrando si guarda verso nord, verso la fontana.
const P = {
  ring: { A: 104, B: 86, W: 9 },          // anello esterno in asfalto (linea di mezzo, larghezza)
  fac: { A: 135, B: 117 },                // linea delle facciate dei musei (arretrati di ~12 m: ognuno ha il suo vialetto)
  anelloInt: { A: 54, B: 46, W: 7 },      // anello interno: asfalto con cordoli
  intFac: { A: 69, B: 61 },               // facciate degli edifici dell'anello interno
  centro: 22,                             // raggio della piazzetta centrale
  limite: { A: 178, B: 160 },             // fin dove si può camminare
};
const OCCHI = 1.65, VCAMMINA = 1.45, VCORSA = 4.45;   // 5,2 km/h a piedi; di corsa 16 km/h (si parte di corsa)

// distanza (circa) di un punto da un'ellisse, in metri
function distEll(A, B, x, z) { const e = Math.hypot(x / A, z / B); if (e < 1e-6) return Math.min(A, B); const r = Math.hypot(x, z) / e; return Math.abs(e - 1) * r; }
// punto sull'ellisse, normale verso il centro
const ell = (A, B, t) => new THREE.Vector2(A * Math.cos(t), B * Math.sin(t));
function normInt(A, B, t) { const x = Math.cos(t) / A, z = Math.sin(t) / B, l = Math.hypot(x, z); return new THREE.Vector2(-x / l, -z / l); }
// angolo sull'ellisse a partire dalla lunghezza d'arco (s in metri, da theta0)
function tabellaArco(A, B, t0) {
  const N = 4000, tt = [], ss = []; let s = 0, p0 = ell(A, B, t0);
  for (let i = 0; i <= N; i++) { const t = t0 + i / N * Math.PI * 2, p = ell(A, B, t); if (i) s += p.distanceTo(p0); tt.push(t); ss.push(s); p0 = p; }
  return { tot: s, t: (x) => { x = ((x % s) + s) % s; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (ss[m] < x) a = m; else b = m; } return lerp(tt[a], tt[b], (x - ss[a]) / Math.max(1e-6, ss[b] - ss[a])); } };
}

// i lotti dell'anello esterno, in senso orario visti dall'alto partendo dall'arco (sud → ovest → nord → est)
// spicchi: C = campioni, P = pionieri, M = mai vincitrici, V = vincitrici senza titolo
// arretra = metri dal bordo del marciapiede della pista alla facciata (decisione v3); sc = facciata ingrandita («bariamo sulle prospettive»)
const LOTTI = [
  { id: 'arco', nome: 'Ingresso «Tutto F1»', w: 30 },
  { id: 'ferrari', nome: 'Museo Ferrari', w: 57, spicchio: 'C', prof: 34, arretra: 30, sc: 1.0 },
  { id: 'mercedes', nome: 'Museo Mercedes', w: 36, spicchio: 'C', prof: 24, arretra: 26, sc: 1.2 },
  { id: 'mclaren', nome: 'Museo McLaren', w: 36, spicchio: 'C', prof: 22, arretra: 27, sc: 1.2 },
  { id: 'williams', nome: 'Museo Williams', w: 30, spicchio: 'C', prof: 24, arretra: 25, sc: 1.2 },
  { id: 'lotus', nome: 'Museo Lotus', w: 30, spicchio: 'C', prof: 28, arretra: 25, sc: 1.2 },
  { id: 'redbull', nome: 'Museo Red Bull', w: 36, spicchio: 'C', prof: 26, arretra: 26, sc: 1.2 },
  { id: 'renault', nome: 'Museo Renault', w: 28, spicchio: 'C', prof: 20, arretra: 22, sc: 1.2 },
  { id: 'brabham', nome: 'Museo Brabham', w: 28, spicchio: 'C', prof: 26, arretra: 20, sc: 1.2 },
  { id: 'tyrrell', nome: 'Museo Tyrrell', w: 20, spicchio: 'C', prof: 20, arretra: 20, sc: 1.15 },
  { id: 'brawn', nome: 'Galleria Brawn GP', w: 20, spicchio: 'C', prof: 14, arretra: 18, sc: 1.15 },
  { id: 'benetton', nome: 'Museo Benetton', w: 30, spicchio: 'C', prof: 20, arretra: 22, sc: 1.2 },
  { id: 'pionieri', nome: 'Sala d\'onore dei pionieri', sotto: 'Vanwall · Cooper · BRM · Matra', w: 30, spicchio: 'P', prof: 20, arretra: 22, sc: 1.2 },
  { id: 'alfaromeo', nome: 'Museo Alfa Romeo', sotto: '1950-1951 · 1979-1985 · 2019-2023', w: 33, spicchio: 'P', prof: 21, arretra: 22, sc: 1.1 },   // v16: museo a parte (facciata della chat dei musei)
  { id: 'caschi', nome: 'Museo dei caschi', w: 24, spicchio: 'A', prof: 24, arretra: 20, sc: 1.0 },
  { id: 'ruota', nome: 'La ruota panoramica', w: 54, spicchio: 'A', prof: 14, arretra: 14, sc: 1.0 },
  { id: 'muro', nome: 'Il muro delle squadre', w: 30, spicchio: 'A', prof: 4, arretra: 10, sc: 1.0 },
  { id: 'vincitori', nome: 'Museo dei vincitori senza titolo', w: 26, spicchio: 'V', prof: 20, arretra: 22, sc: 1.2 },
];
// le squadre del muro (mai vincitrici di un GP; anni dalla Wikipedia inglese, «List of Formula One constructors»)
const SQUADRE_MURO = [['Minardi', '1985–2005', '#1b1b1b', '#f6c90e'], ['Arrows', '1978–2002', '#f28c1a', '#1b1b1b'], ['Jaguar', '2000–2004', '#0f5a3a', '#ffffff'], ['Toyota', '2002–2009', '#ffffff', '#d8141c'], ['Force India', '2008–2018', '#f0f0f0', '#f28c1a'], ['Haas', 'dal 2016', '#e8e8e8', '#c8141a']];
const SPICCHI = { C: 'Le scuderie campioni del mondo', P: 'I pionieri', A: 'Caschi, ruota e squadre', V: 'Le vincitrici senza titolo' };
const MARC = 4;   // marciapiede in pietra della pista, solo dal lato dei musei

function calcolaLotti() {
  const tab = tabellaArco(P.fac.A, P.fac.B, Math.PI / 2);
  for (const l of LOTTI) { l.sc = l.sc || 1; l.wM = l.w * l.sc; }
  const somma = LOTTI.reduce((s, l) => s + l.wM, 0), gap = (tab.tot - somma) / LOTTI.length;
  const bordo = P.ring.W / 2 + 1 + MARC;   // bordo esterno del marciapiede della pista (lì comincia il vialetto)
  let s = -LOTTI[0].wM / 2;            // l'arco è centrato esattamente a sud
  for (const l of LOTTI) {
    const sc = s + l.wM / 2, t = tab.t(sc), p = ell(P.fac.A, P.fac.B, t), n = normInt(P.fac.A, P.fac.B, t);
    l.t = t; l.n = n; l.rot = Math.atan2(n.x, n.y);                           // +z locale = verso il centro
    const misura = (arr) => { const x0 = p.x - n.x * arr, z0 = p.y - n.y * arr; for (let k = 0; k < 120; k += 0.1) if (distEll(P.ring.A, P.ring.B, x0 + n.x * k, z0 + n.y * k) < bordo) return k; return 0; };
    const voluto = l.id === 'arco' ? 0 : l.arretra ?? 12;
    let arr = 0;
    if (l.id !== 'arco') for (let i = 0; i < 4; i++) arr += voluto - misura(arr);
    l.x = p.x - n.x * arr; l.z = p.y - n.y * arr;           // punto di mezzo della facciata
    l.davantiM = misura(arr); l.davanti = l.davantiM / l.sc; // metri veri e metri «del disegno» (dentro il gruppo ingrandito)
    s += l.wM + gap;
  }
}
// controllo automatico: nessun edificio deve entrare nella pista o nel marciapiede (scrive in console e accorcia)
function controllaSovrapposizioni() {
  const avvisi = [];
  for (const e of INTERNI) {
    for (let k = 0; k < 20; k++) {
      let peggio = 1e9;
      for (const lx of [-e.w / 2, 0, e.w / 2]) { const c = Math.cos(e.rot), s = Math.sin(e.rot), lz = -e.prof; const x = e.x + lx * c + lz * s, z = e.z - lx * s + lz * c; peggio = Math.min(peggio, distEll(P.ring.A, P.ring.B, x, z) - (P.ring.W / 2 + 1 + 2)); }
      if (peggio >= 0) break; e.prof -= 1; avvisi.push(e.id);
    }
  }
  if (avvisi.length) console.info('sovrapposizioni corrette (profondità ridotta):', [...new Set(avvisi)].join(', '));
}

// edifici dell'anello interno (angolo in gradi sull'ellisse; la biblioteca è di fronte al cinema)
const INTERNI = [
  { id: 'cinema', nome: 'Cinema', ang: 135, w: 26, prof: 18 },
  { id: 'biblioteca', nome: 'Biblioteca della F1', ang: 315, w: 38, prof: 17 },
  { id: 'giochi', nome: 'Sala giochi', ang: 28, w: 22, prof: 16 },
  { id: 'poster', nome: 'Negozio dei poster', ang: 62, w: 14, prof: 11 },
  { id: 'gomme', nome: 'Museo delle gomme', ang: 242, w: 22, prof: 16 },
];
function calcolaInterni() {
  for (const e of INTERNI) {
    const t = e.ang * Math.PI / 180, p = ell(P.intFac.A, P.intFac.B, t);
    const d = Math.hypot(p.x, p.y);
    e.n = new THREE.Vector2(-p.x / d, -p.y / d);   // guarda il centro
    e.x = p.x; e.z = p.y; e.rot = Math.atan2(e.n.x, e.n.y);
  }
}

// viali radiali (angoli in gradi): sud verso l'arco, nord, est, ovest
const VIALI = [90, 270, 0, 180];
// il ruscello: nasce da una sorgente tra le rocce a nord-est, passa a nord della fontana (ponte di pietra sul viale nord),
// gira a sud-ovest (ponte di legno sul viale ovest), passa sotto l'anello interno e si getta nel lago verso la McLaren.
// ogni punto: [x, z, mezza larghezza]
const RUSCELLO = [[24, -33, 1.3], [14, -36, 1.6], [2, -36.5, 2.2], [-12, -35, 3.2], [-26, -30, 2.6], [-37, -21, 1.6], [-43, -10, 2.0], [-46, 0, 2.4], [-49, 9, 3.4], [-54, 15, 3.0], [-60, 19, 3.6]];
const L_RUSC = 4.6;
// il lago (tra i due anelli, verso la McLaren): unione di cerchi [x, z, r]; il centro e l'asse vengono ricalcolati verso la McLaren
const LAGO = { cerchi: [], livello: -0.42, fondo: -1.5 };
// percorso secondario dalla piazzetta alla biblioteca (secondo ponte)
let VIALETTO_BIB = null;


// ------------------------------------------------------------------ geometrie di base
const statico = new THREE.Group(); statico.name = 'statico';   // tutto ciò che non si muove: alla fine si fonde per materiale
const vivo = new THREE.Group(); vivo.name = 'vivo';             // cose che cambiano (acqua, lanterne, nuvole)
const OST = [];     // ostacoli: { tipo:'box', x, z, hw, hd, rot } oppure { tipo:'cer', x, z, r }
const PORTE = [];   // { nome, sotto, x, z, y }  (punto davanti alla porta)
const PONTI = [];   // { x, z, rot, L, W, H, gobba }  piani su cui si cammina sopra l'acqua
const ANATRE = [];

function mesh(geo, mat, padre, x = 0, y = 0, z = 0, ry = 0, ombra = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = ombra; m.receiveShadow = true; (padre || statico).add(m); return m;
}
function box(w, h, d, mat, padre, x, y, z, ry = 0, ombra = true) { return mesh(new THREE.BoxGeometry(w, h, d), mat, padre, x, y, z, ry, ombra); }
function piano(w, h, mat, padre, x, y, z, rx = 0, ry = 0) { const m = mesh(new THREE.PlaneGeometry(w, h), mat, padre, x, y, z, 0, false); m.rotation.set(rx, ry, 0, 'YXZ'); return m; }
function cil(rt, rb, h, mat, padre, x, y, z, seg = 16) { return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, padre, x, y, z); }
function edificio(x, z, rot) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; g.userData.radice = true; statico.add(g); return g; }
// gli edifici possono essere ingranditi (g.scale uniforme): le misure «locali» vanno moltiplicate
function ostBox(g, lx, lz, hw, hd) {
  const [x, z] = aMondo(g, lx, lz), k = g.scale.x;
  OST.push({ tipo: 'box', x, z, hw: hw * k, hd: hd * k, rot: g.rotation.y });
}
function aMondo(g, lx, lz) { const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), k = g.scale.x; return [g.position.x + (lx * c + lz * s) * k, g.position.z + (-lx * s + lz * c) * k]; }

// nastro lungo una linea (punti 2D), con uv in metri; «salta(x,z)» toglie i pezzi (es. sotto un ponte a schiena d'asino)
function nastro(punti, larg, y, mat, tile = 4, chiuso = false, ombra = false, off = 0, salta = null) {
  const pos = [], uv = [], idx = []; let s = 0;
  const n = punti.length;
  for (let i = 0; i < n; i++) {
    const a = punti[(i - 1 + n) % n], b = punti[(i + 1) % n], p = punti[i];
    let dx, dz;
    if (!chiuso && i === 0) { dx = punti[1][0] - p[0]; dz = punti[1][1] - p[1]; }
    else if (!chiuso && i === n - 1) { dx = p[0] - punti[n - 2][0]; dz = p[1] - punti[n - 2][1]; }
    else { dx = b[0] - a[0]; dz = b[1] - a[1]; }
    const l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
    if (i) s += Math.hypot(p[0] - punti[i - 1][0], p[1] - punti[i - 1][1]);
    const yy = typeof y === 'function' ? y(i) : y, lw = typeof larg === 'function' ? larg(i) : larg;
    pos.push(p[0] + nx * (off - lw / 2), yy, p[1] + nz * (off - lw / 2), p[0] + nx * (off + lw / 2), yy, p[1] + nz * (off + lw / 2));
    uv.push(s / tile, 0, s / tile, lw / tile);
  }
  const m = chiuso ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % n;
    if (salta) { const cx = (punti[i][0] + punti[j][0]) / 2 + 0, cz = (punti[i][1] + punti[j][1]) / 2; if (salta(cx, cz)) continue; }
    const a = i * 2, b = j * 2; idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nn = g.attributes.normal; let su = 0; for (let i = 0; i < nn.count; i++) su += nn.getY(i);
  if (su < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return mesh(g, mat, null, 0, 0, 0, 0, ombra);
}
function puntiEllisse(A, B, n = 360) { const r = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; r.push([A * Math.cos(t), B * Math.sin(t)]); } return r; }
// tratti di ellisse tra un'interruzione e l'altra (interruzioni: [{t, mezzo (metri)}])
function trattiEllisse(A, B, interr, passo = 1.2) {
  const tab = tabellaArco(A, B, 0), tot = tab.tot;
  // posizione d'arco di ogni interruzione
  const sArco = t => { let best = 0, bd = 1e9; for (let s = 0; s < tot; s += 0.5) { const tt = tab.t(s), d = Math.abs(angDiff(tt, t)); if (d < bd) { bd = d; best = s; } } return best; };
  const buchi = interr.map(b => { const s = sArco(b.t); return [s - b.mezzo, s + b.mezzo]; });
  const dentro = s => buchi.some(([a, b]) => { const ss = ((s - a) % tot + tot) % tot; return ss <= b - a; });
  const tratti = []; let cur = [];
  for (let s = 0; s < tot + passo; s += passo) {
    const ss = s % tot;
    if (dentro(ss)) { if (cur.length > 1) tratti.push(cur); cur = []; continue; }
    const t = tab.t(ss); cur.push([A * Math.cos(t), B * Math.sin(t)]);
  }
  if (cur.length > 1) tratti.push(cur);
  // se il primo e l'ultimo si toccano (giro chiuso) li unisco
  if (tratti.length > 1 && !dentro(0) && !dentro(tot - passo)) { const u = tratti.pop(); tratti[0] = u.concat(tratti[0]); }
  return { tratti, buchi, tab };
}
// angolo-parametro dell'ellisse nel punto incrociato dalla direzione «a» (radiale dal centro)
const tDaDirezione = (A, B, a) => Math.atan2(Math.sin(a) / B, Math.cos(a) / A);
function disco(r, y, mat, tile = 4, x = 0, z = 0, seg = 64) {
  const g = new THREE.CircleGeometry(r, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / tile, (p.getZ(i) + z) / tile);
  return mesh(g, mat, null, x, y, z, 0, false);
}
function rett(w, d, y, mat, tile, padre, lx, lz) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
  return mesh(g, mat, padre, lx, y, lz, 0, false);
}

// ------------------------------------------------------------------ ACQUA: ruscello (larghezza variabile) e lago verso la McLaren
let curvaR = null, puntiR = [];   // punti fitti del ruscello: [x, z, mezza larghezza, s]
function preparaAcqua() {
  const c = new THREE.CatmullRomCurve3(RUSCELLO.map(([x, z, w]) => new THREE.Vector3(x, w, z)), false, 'catmullrom', 0.5);
  curvaR = c; puntiR = [];
  const N = 160; let s = 0, prev = null;
  for (let i = 0; i <= N; i++) { const p = c.getPointAt(i / N); if (prev) s += Math.hypot(p.x - prev.x, p.z - prev.z); puntiR.push([p.x, p.z, p.y, s]); prev = p; }
  // il lago: tra i due anelli, nella direzione della McLaren
  const mc = LOTTI.find(l => l.id === 'mclaren');
  const a = Math.atan2(mc.z, mc.x), dx = Math.cos(a), dz = Math.sin(a), tx = -dz, tz = dx;
  const rIn = 1 / Math.hypot(dx / (P.anelloInt.A + P.anelloInt.W / 2 + 4), dz / (P.anelloInt.B + P.anelloInt.W / 2 + 4));
  const rOut = 1 / Math.hypot(dx / (P.ring.A - P.ring.W / 2 - 5), dz / (P.ring.B - P.ring.W / 2 - 5));
  const rm = (rIn + rOut) / 2, rad = (rOut - rIn) / 2;
  const C = (r, lat, rr) => LAGO.cerchi.push([dx * r + tx * lat, dz * r + tz * lat, rr]);
  C(rm, 0, rad * 0.95); C(rm + 2, 11, rad * 0.72); C(rm - 2, -12, rad * 0.7); C(rm - 4, 20, rad * 0.45);
  // canale sotto la pista esterna fino al lago della McLaren
  const rRing = 1 / Math.hypot(dx / P.ring.A, dz / P.ring.B);
  for (let r = rm; r < rRing + 12; r += 4) C(r, 0, 6.5);
  // v4: laghetto ai piedi della collinetta della McLaren (fuori dalla pista)
  for (const lat of [-11, 0, 11]) C(rRing + 15, lat, 7.5);
  LAGO.centro = [dx * rm, dz * rm]; LAGO.dir = [dx, dz]; LAGO.rIn = rIn; LAGO.rOut = rOut; LAGO.rm = rm; LAGO.rad = rad;
  // il ruscello finisce nel lago: ultimo punto già dentro
}
function distRuscello(x, z) {   // distanza dal bordo (negativa dentro l'acqua) e posizione lungo il ruscello
  let best = 1e9, bs = 0, bw = 1;
  for (let i = 0; i < puntiR.length - 1; i++) {
    const [ax, az, aw, as] = puntiR[i], [bx, bz, bw2, bs2] = puntiR[i + 1], vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
    const t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1), d = Math.hypot(x - ax - vx * t, z - az - vz * t), w = lerp(aw, bw2, t);
    if (d - w < best) { best = d - w; bs = lerp(as, bs2, t); bw = w; }
  }
  return { d: best, s: bs, w: bw };
}
function distLago(x, z) { let d = 1e9; for (const [cx, cz, r] of LAGO.cerchi) d = Math.min(d, Math.hypot(x - cx, z - cz) - r); return d; }
function distAcqua(x, z) { return Math.min(distRuscello(x, z).d, distLago(x, z)); }
// collinette leggere nei prati (lontano da strade ed edifici)
const COLLINE = [], PIANORI = [], TERRAZZE_R = [];
const TERRAZZE = { ferrari: { h: 2.0 }, pionieri: { h: 2.6 }, caschi: { h: 2.2 } };   // v10: musei rialzati su terrazza   // PIANORI: collinette piatte sotto un edificio (McLaren)
function preparaColline() {
  semeR = 777;
  // v4: terreno più mosso (su e giù nei prati; strade, vialetti e fronti dei musei restano in piano)
  for (let i = 0; i < 110; i++) { const t = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), x = Math.cos(t) * r * 175, z = Math.sin(t) * r * 158, fuori = distEll(P.ring.A, P.ring.B, x, z) > 20 && Math.hypot(x / P.ring.A, z / P.ring.B) > 1; COLLINE.push([x, z, rr(10, fuori ? 30 : 22), fuori ? rr(1.2, 3.4) : rr(0.6, 2.0)]); }
  for (let i = 0; i < 40; i++) { const t = rnd() * Math.PI * 2, r = rr(0.25, 0.9), x = Math.cos(t) * r * 170, z = Math.sin(t) * r * 150; COLLINE.push([x, z, rr(6, 12), -rr(0.4, 0.9)]); }   // qualche avvallamento
}
let MASCHERA = null;   // griglia 1 m: 1 dove il terreno può salire (prato libero), 0 su strade ed edifici
function zonaPiatta(x, z) {
  const R = P.ring, I = P.anelloInt;
  if (distEll(R.A, R.B, x, z) < R.W / 2 + 1 + 5) return true;
  if (distEll(I.A, I.B, x, z) < I.W / 2 + 1 + 3) return true;
  if (Math.hypot(x, z) < P.centro + 4) return true;
  for (const a of VIALI) { const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), pr = x * dx + z * dz, pe = Math.abs(-x * dz + z * dx); if (pr > 0 && pe < 7) return true; }
  if (Math.abs(x) < 9 && z > 0) return true;
  for (const o of OST) if (o.tipo === 'box') { const mg = o.hw * o.hd > 60 ? 5 : 1, c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hw + mg && Math.abs(dx * s + dz * c) < o.hd + mg) return true; }   // v10: margine largo solo per gli edifici
  for (const v of VISTE) { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; if (Math.abs(dx * c - dz * s) < v.hw && Math.abs(dx * s + dz * c) < v.hd) return true; }   // davanti alle facciate: in piano
  for (const v of VIALETTI) { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; if (Math.abs(dx * c - dz * s) < v.hw + 3 && Math.abs(dx * s + dz * c) < v.hd + 3) return true; }
  for (const v of ZONE_V17) { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; if (Math.abs(dx * c - dz * s) < v.hw + 3 && Math.abs(dx * s + dz * c) < v.hd + 3) return true; }
  if (VIALETTO_BIB) { const [a0, a1] = VIALETTO_BIB, vx = a1[0] - a0[0], vz = a1[1] - a0[1], L = Math.hypot(vx, vz), t = ((x - a0[0]) * vx + (z - a0[1]) * vz) / (L * L); if (t > -0.05 && t < 1.05 && Math.abs(((x - a0[0]) * vz - (z - a0[1]) * vx) / L) < 4.5) return true; }
  return false;
}
const VIALETTI = [];   // piazzali/vialetti dei musei (rettangoli piatti)
// v17: zone in piano per edifici costruiti dopo il prato (il bar) e controllo «dentro un edificio»
const ZONE_V17 = [];
function zoneV17() {
  const t = 208 * Math.PI / 180, pp = ell(P.intFac.A, P.intFac.B, t), d = Math.hypot(pp.x, pp.y), rot = Math.atan2(-pp.x / d, -pp.y / d);
  const c = Math.cos(rot), s = Math.sin(rot), lx = 0, lz = -2;   // piazzale del bar: 30 × 16 m, centro (0, -2) nel sistema dell'edificio
  ZONE_V17.push({ x: pp.x + lx * c + lz * s, z: pp.y - lx * s + lz * c, rot, hw: 17, hd: 10 });
}
let ED_BOX = null;
function dentroEdificio(x, z, lontanoDa = null) {
  if (!ED_BOX) ED_BOX = OST.filter(o => o.tipo === 'box' && o.hw * o.hd > 20).map(o => ({ o, r: Math.hypot(o.hw, o.hd) + 1.5 })).concat(ZONE_V17.map(o => ({ o, r: Math.hypot(o.hw, o.hd) + 1.5 })));
  for (const { o, r } of ED_BOX) {
    if (Math.abs(x - o.x) > r || Math.abs(z - o.z) > r) continue;
    if (lontanoDa && Math.hypot(o.x - lontanoDa[0], o.z - lontanoDa[1]) < 10) continue;
    const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z;
    if (Math.abs(dx * c - dz * s) < o.hw + 1.5 && Math.abs(dx * s + dz * c) < o.hd + 1.5) return true;
  }
  return false;
}
function preparaMaschera() {
  const X0 = -200, Z0 = -180, NX = 401, NZ = 361; MASCHERA = { X0, Z0, NX, NZ, v: new Float32Array(NX * NZ) };
  const raw = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j += 2) for (let i = 0; i < NX; i += 2) raw[j * NX + i] = zonaPiatta(X0 + i, Z0 + j) ? 0 : 1;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (i % 2 || j % 2) raw[j * NX + i] = raw[(j - j % 2) * NX + (i - i % 2)];
  // v10: distanza (in metri) dalla zona piatta più vicina, poi rampa dolce: 0 sul bordo, 1 a 22 m. Così le colline alte non fanno «muri» vicino alle strade.
  const v = MASCHERA.v, INF = 1e6; for (let k = 0; k < raw.length; k++) v[k] = raw[k] ? INF : 0;
  const D1 = 1, D2 = 1.4142;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (!v[k]) continue; let m = v[k]; if (i > 0) m = Math.min(m, v[k - 1] + D1); if (j > 0) { m = Math.min(m, v[k - NX] + D1); if (i > 0) m = Math.min(m, v[k - NX - 1] + D2); if (i < NX - 1) m = Math.min(m, v[k - NX + 1] + D2); } v[k] = m; }
  for (let j = NZ - 1; j >= 0; j--) for (let i = NX - 1; i >= 0; i--) { const k = j * NX + i; if (!v[k]) continue; let m = v[k]; if (i < NX - 1) m = Math.min(m, v[k + 1] + D1); if (j < NZ - 1) { m = Math.min(m, v[k + NX] + D1); if (i < NX - 1) m = Math.min(m, v[k + NX + 1] + D2); if (i > 0) m = Math.min(m, v[k + NX - 1] + D2); } v[k] = m; }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i, x = X0 + i, z = Z0 + j, dentro = Math.hypot(x / P.ring.A, z / P.ring.B) < 1, L = dentro ? 9 : 18, t = clamp((v[k] - 1.5) / L, 0, 1); v[k] = t * t * (3 - 2 * t); }
}
// v10: colline vere dove il prato è davvero libero (fuori dall'anello esterno 4-8 m, tra gli anelli 2,5-4,5 m)
function collineV10() {
  semeR = 1010; const scelte = []; let nd = 0, nf = 0;
  for (let t = 0; t < 12000 && (nd < 26 || nf < 30); t++) {
    const x = rr(-195, 195), z = rr(-175, 175), dentro0 = Math.hypot(x / P.ring.A, z / P.ring.B) < 1;
    if (dentro0 ? nd >= 26 : nf >= 30) continue;
    if (maschera(x, z) < (dentro0 ? 0.5 : 0.92)) continue;
    if (distAcqua(x, z) < 8 || scelte.some(([a, b]) => Math.hypot(a - x, b - z) < (dentro0 ? 13 : 26))) continue;
    const rc = dentro0 ? rr(7, 10) : rr(16, 26), I = P.anelloInt; if (Math.hypot(x / I.A, z / I.B) < 1 + (rc + 4) / I.B) continue;   // v13: niente colline dentro l'anello interno (bossi e piazzetta restano in piano)
    scelte.push([x, z]); if (dentro0) nd++; else nf++;
    COLLINE.push([x, z, rc, dentro0 ? rr(3, 4.5) : rr(4, 8)]);
  }
}
function maschera(x, z) { const M = MASCHERA; if (!M) return 0; const i = Math.round(x - M.X0), j = Math.round(z - M.Z0); if (i < 0 || j < 0 || i >= M.NX || j >= M.NZ) return 1; return M.v[j * M.NX + i]; }
// altezza del prato (senza ponti)
function altTerreno(x, z) {
  let h = 0;
  const m = maschera(x, z);
  for (const p of PIANORI) { const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c, e = Math.hypot(lx / p.a, lz / p.b); if (e < 1.9) h = Math.max(h, p.h * liscio(clamp((1.9 - e) / 0.9, 0, 1))); }
  if (m > 0.01) { let c = 0; for (const [cx, cz, r, a] of COLLINE) { const d2 = ((x - cx) ** 2 + (z - cz) ** 2) / (r * r); if (d2 < 4) c += a * Math.exp(-d2 * 1.6); } h += c * m; }
  // v10: argini rialzati attorno al lago e un anello di prato rialzato attorno alla piazzetta
  if (m > 0.01) {
    const dl0 = distLago(x, z); if (dl0 > 3.5 && dl0 < 24) h += 1.8 * Math.sin((dl0 - 3.5) / 20.5 * Math.PI) * m;
    if (false) { const rr0 = Math.hypot(x, z); if (rr0 > P.centro + 3 && rr0 < P.anelloInt.B) h += 1.3 * Math.sin(clamp((rr0 - P.centro - 3) / (P.anelloInt.B - P.centro - 6), 0, 1) * Math.PI) * Math.min(1, m * 2.5); }   // v13: tolta la gobba intorno alla piazzetta (le aiuole di bossi restano in piano)
  }
  // v10: terrazze rettangolari dei musei rialzati (in piano sopra, prato in pendenza ai lati e dietro)
  for (const p of TERRAZZE_R) {
    const dx = x - p.x, dz = z - p.z, lx = (dx * p.c - dz * p.s) / p.k, lz = (dx * p.s + dz * p.c) / p.k;
    const ex = Math.max(0, Math.abs(lx) - p.hx) * p.k, ez = lz > p.z1 ? (lz - p.z1) * p.k * 6 : Math.max(0, p.z0 - lz) * p.k, d = Math.hypot(ex, ez);
    if (d < 7 && (d < 0.01 || !dentroEdificio(x, z, [p.x, p.z]))) h = Math.max(h, p.h * liscio(1 - d / 7));   // v17: la rampa della terrazza non entra sotto gli edifici vicini
  }
  // letto del ruscello e del lago
  const dr = distRuscello(x, z), dl = distLago(x, z);
  if ((dr.d < 3.0 || dl < 3.5) && dentroEdificio(x, z)) return h;   // v17: il letto dell'acqua non scava sotto gli edifici
  if (dr.d < 3.0) { const k = liscio(clamp((3.0 - dr.d) / (3.0 + Math.min(dr.w, 2.5) * 0.6), 0, 1)); h = lerp(h, LAGO.fondo + 0.3 * (1 - clamp(dr.w / 3, 0, 1)), k); }
  if (dl < 3.5) { const k = liscio(clamp((3.5 - dl) / 7.5, 0, 1)); h = Math.min(h, lerp(h, LAGO.fondo - 0.3, k)); }
  return h;
}
// altezza dove si cammina: ponti, pontile e piste stanno sopra l'acqua
function suolo(x, z) {
  for (const p of PONTI) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (p.dentro) { const h = p.dentro(x, z); if (h !== null) return h; continue; }
    if (Math.abs(lx) < p.W / 2 && Math.abs(lz) < p.L / 2) return p.rampa ? lerp(p.rampa[0], p.rampa[1], lz / p.L + 0.5) : p.gobba ? Math.sin((lz / p.L + 0.5) * Math.PI) * p.H + 0.15 : p.H;
  }
  if (suStrada(x, z)) return 0;
  return Math.max(altTerreno(x, z), LAGO.livello);
}
function suPonte(x, z) { for (const p of PONTI) { if (p.dentro) { if (p.dentro(x, z) !== null) return true; continue; } const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z; if (Math.abs(dx * c - dz * s) < p.W / 2 - 0.35 && Math.abs(dx * s + dz * c) < p.L / 2 + 0.3) return true; } return false; }
function suStrada(x, z) {
  const R = P.ring, I = P.anelloInt;
  if (distEll(R.A, R.B, x, z) < R.W / 2 + 1 + MARC) return true;
  if (distEll(I.A, I.B, x, z) < I.W / 2 + 1 + 3) return true;
  if ((x / (R.A + 8)) ** 2 + (z / (R.B + 8)) ** 2 < 1 || (Math.abs(x) < 4.4 && z > 0)) for (const a of VIALI) { const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), pr = x * dx + z * dz, pe = Math.abs(-x * dz + z * dx); if (pr > 0 && pe < 3.5) return true; }   // v11: i viali finiscono all'anello esterno, oltre ci sono le colline
  return false;
}
function inAcqua(x, z) { return distAcqua(x, z) < 0.4 && !suPonte(x, z) && !suStrada(x, z); }

// ------------------------------------------------------------------ terreno, anelli, viali
let matPratoT;
function costruisciTerreno() {
  // griglia del prato: collinette, rive e letto dell'acqua
  const X0 = -200, X1 = 200, Z0 = -180, Z1 = 180, PASSO = mobile ? 2 : 1.6;
  const nx = Math.round((X1 - X0) / PASSO), nz = Math.round((Z1 - Z0) / PASSO);
  const g = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0, nx, nz); g.rotateX(-Math.PI / 2); g.translate((X0 + X1) / 2, 0, (Z0 + Z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = altTerreno(x, z); p.setY(i, h);
    uv.setXY(i, x / 6, -z / 6);
    // colore: sponde fangose e letto più scuro, prato normale altrove
    const dA = distAcqua(x, z);
    let r = 1, gg = 1, b = 1;
    if (dA < 2.5) { const k = liscio(clamp((2.5 - dA) / 3.5, 0, 1)); r = lerp(1, 0.78, k); gg = lerp(1, 0.66, k); b = lerp(1, 0.5, k); }
    if (h < LAGO.livello) { r = 0.5; gg = 0.48; b = 0.4; }
    col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  matPratoT = MAT.prato.clone(); matPratoT.vertexColors = true; matPratoT.onBeforeCompile = MAT.prato.onBeforeCompile;
  const terreno = new THREE.Mesh(g, matPratoT); terreno.receiveShadow = true; scene.add(terreno);
  // prato lontano (cornice con il buco al centro)
  const sh = new THREE.Shape(); sh.moveTo(-2500, -2500); sh.lineTo(2500, -2500); sh.lineTo(2500, 2500); sh.lineTo(-2500, 2500); sh.closePath();
  const hole = new THREE.Path(); hole.moveTo(X0 + 0.5, Z0 + 0.5); hole.lineTo(X0 + 0.5, Z1 - 0.5); hole.lineTo(X1 - 0.5, Z1 - 0.5); hole.lineTo(X1 - 0.5, Z0 + 0.5); hole.closePath(); sh.holes.push(hole);
  const gf = new THREE.ShapeGeometry(sh); gf.rotateX(Math.PI / 2); const pf = gf.attributes.position, uvf = gf.attributes.uv; for (let i = 0; i < pf.count; i++) uvf.setXY(i, pf.getX(i) / 6, -pf.getZ(i) / 6);
  const fuori = new THREE.Mesh(gf, MAT.prato); fuori.position.y = -0.02; fuori.receiveShadow = true; scene.add(fuori);
  // la cornice va girata: ShapeGeometry ruotata di +90° ha la faccia verso il basso
  fuori.geometry.index && fuori.geometry.index.array.reverse(); fuori.geometry.computeVertexNormals();

  const R = P.ring, I = P.anelloInt;
  // cordoli interrotti SOLO dove arriva un viale vero (i 4 viali, quello sud porta all'arco); niente attraversamenti in pietra:
  // gli anelli restano asfalto pulito (decisione v3). I vialetti dei musei arrivano al marciapiede.
  const intEst = VIALI.map(a => ({ t: tDaDirezione(R.A, R.B, a * Math.PI / 180), mezzo: a === 90 ? 6 : 4.5 }));
  const intInt = VIALI.map(a => ({ t: tDaDirezione(I.A, I.B, a * Math.PI / 180), mezzo: 4.5 }));
  ANELLI.est = intEst; ANELLI.int = intInt;
  const strisce = tex(pixel(64, 8, (x) => (Math.floor(x / 32) % 2 ? [242, 242, 240] : [210, 22, 28])), true);
  const matCord = M({ map: strisce, roughness: 0.55 });
  const matLinea = M({ color: 0xeeeeea, roughness: 0.6 });
  const sullAcqua = (x, z) => PONTE_ANELLO.pts.some(p => (x - p[0]) ** 2 + (z - p[1]) ** 2 < 1.6);   // sul lago la pista è il ponte vero (ponteAnello)
  for (const [E, interr, marc] of [[R, intEst, MARC], [I, intInt, 3]]) {
    // marciapiede in pietra solo dal lato degli edifici (fuori); dentro il prato arriva al cordolo
    nastro(puntiEllisse(E.A, E.B), marc, 0.02, E === R ? MAT.porfido : MAT.pietra, E === R ? 3 : 4, true, false, -(E.W / 2 + 1 + marc / 2), E === R ? sullAcqua : null);
    nastro(puntiEllisse(E.A, E.B), 0.28, 0.055, MAT.grigioChiaro, 2, true, false, -(E.W / 2 + 1 + marc + 0.14), E === R ? sullAcqua : null);   // cordolo in pietra verso il prato
    nastro(puntiEllisse(E.A, E.B), E.W + 0.02, 0.03, MAT.asfalto, 8, true, false, 0, E === R ? sullAcqua : null);
    for (const lato of [-1, 1]) nastro(puntiEllisse(E.A, E.B), 0.18, 0.045, matLinea, 3, true, false, lato * (E.W / 2 - 0.25), E === R ? sullAcqua : null);
    for (const lato of [-1, 1]) {
      const { tratti } = trattiEllisse(E.A, E.B, interr);
      for (const tr of tratti) nastro(tr, 1.0, 0.07, matCord, 3, false, false, lato * (E.W / 2 + 0.5), E === R ? sullAcqua : null);
    }
  }
  // v17: strisce pedonali dove i viali attraversano l'anello interno (come una pista vera con i passaggi)
  { const gz = new THREE.PlaneGeometry(3.6, 0.5).rotateX(-Math.PI / 2), gr = new THREE.Group();
    for (const a of VIALI) { const t = tDaDirezione(I.A, I.B, a * Math.PI / 180), p = ell(I.A, I.B, t), n = normInt(I.A, I.B, t), tx = -n.y, tz = n.x, rot = Math.atan2(-tz, tx);
      for (let o = -I.W / 2 + 0.7; o <= I.W / 2 - 0.6; o += 1.0) { const m = new THREE.Mesh(gz, matLinea); m.position.set(p.x + n.x * o, 0.05, p.y + n.y * o); m.rotation.y = rot; m.receiveShadow = true; gr.add(m); } }
    scene.add(gr); }
  // piazzetta centrale
  disco(P.centro, 0.035, MAT.ciottolato || MAT.cubetti, 2.5);   // v4: sampietrini in piazzetta
  nastro(puntiEllisse(P.centro + 0.2, P.centro + 0.2, 96), 0.4, 0.06, MAT.grigioChiaro, 3, true);
  // viali radiali: dalla piazzetta al marciapiede della pista (le parti sul ponte di legno restano fuori)
  for (const a of VIALI) {
    const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t);
    const re = 1 / Math.hypot(dx / (R.A - R.W / 2 - 1.2), dz / (R.B - R.W / 2 - 1.2));
    const pts = []; for (let r = P.centro - 1; r <= re; r += 1) pts.push([dx * r, dz * r]);
    const salta = (x, z) => PONTI.some(p => p.gobba && suPonteRett(p, x, z, 0.5)) || distEll(I.A, I.B, x, z) < I.W / 2 + 1;   // v17: il viale si ferma al cordolo, l'asfalto dell'anello interno resta intero
    nastro(pts, 7, 0.028, MAT.pietra, 4, false, false, 0, salta);
    for (const lato of [-1, 1]) nastro(pts, 0.25, 0.06, MAT.grigioChiaro, 3, false, false, lato * 3.62, salta);
  }
  { const pts = []; for (let z = P.ring.B + R.W / 2 + 1; z <= 205; z += 2) pts.push([0, z]); nastro(pts, 9, 0.028, MAT.pietra, 4); for (const lato of [-1, 1]) nastro(pts, 0.25, 0.06, MAT.grigioChiaro, 3, false, false, lato * 4.62); }
  // vialetto verso la biblioteca
  const pts = []; const [a0, a1] = VIALETTO_BIB; for (let k = 0; k <= 1.0001; k += 0.05) pts.push([lerp(a0[0], a1[0], k), lerp(a0[1], a1[1], k)]);
  nastro(pts, 3.4, 0.027, MAT.sentiero || MAT.cubetti, 3);
}
const ANELLI = {};
function suPonteRett(p, x, z, m = 0) { const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z; return Math.abs(dx * c - dz * s) < p.W / 2 + m && Math.abs(dx * s + dz * c) < p.L / 2 + m; }
function preparaVialettoBib() {
  const bib = INTERNI.find(e => e.id === 'biblioteca');
  VIALETTO_BIB = [[P.centro * 0.7, -P.centro * 0.7], [bib.x + bib.n.x * 2, bib.z + bib.n.y * 2]];
}

// ------------------------------------------------------------------ ACQUA visibile, ponti, pontile, paperelle
let matAcqua, matAcquaR, matSchiuma;
function costruisciAcqua() {
  const N = T.acquaN;
  matAcqua = new THREE.MeshStandardMaterial({ color: 0x2c5f69, roughness: 0.08, metalness: 0.25, normalMap: N, normalScale: new THREE.Vector2(0.85, 0.85), transparent: true, opacity: 0.9 });   // v17: increspature più visibili
  const NR = N.clone(); NR.needsUpdate = true; NR.repeat.set(0.35, 0.6);
  matAcquaR = new THREE.MeshStandardMaterial({ color: 0x356d74, roughness: 0.07, metalness: 0.25, normalMap: NR, normalScale: new THREE.Vector2(1.1, 1.1), transparent: true, opacity: 0.88 });
  // schiuma: strisce bianche che scorrono, più fitte dove il ruscello è stretto
  const sc = tela(256, 256, (g, W, H) => { g.clearRect(0, 0, W, H); for (let i = 0; i < 220; i++) { const x = Math.random() * W, y = Math.random() * H, l = 8 + Math.random() * 40; g.strokeStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.5})`; g.lineWidth = 1 + Math.random() * 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (Math.random() - 0.5) * 4); g.stroke(); } });
  sc.wrapS = sc.wrapT = THREE.RepeatWrapping; sc.repeat.set(1, 1);
  matSchiuma = new THREE.MeshStandardMaterial({ map: sc, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.9 });   // v17: illuminata come il resto (di notte non diventa più una riga bianca)
  // lago: un piano a livello dell'acqua che copre il lago (il prato più alto lo nasconde fuori dalle rive)
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z, r] of LAGO.cerchi) { x0 = Math.min(x0, x - r - 4); x1 = Math.max(x1, x + r + 4); z0 = Math.min(z0, z - r - 4); z1 = Math.max(z1, z + r + 4); }
  const gl = new THREE.PlaneGeometry(x1 - x0, z1 - z0); gl.rotateX(-Math.PI / 2); const ul = gl.attributes.uv, pl = gl.attributes.position; for (let i = 0; i < pl.count; i++) ul.setXY(i, (pl.getX(i) + (x0 + x1) / 2) / 10, (pl.getZ(i) + (z0 + z1) / 2) / 10);
  const lago = new THREE.Mesh(gl, matAcqua); lago.position.set((x0 + x1) / 2, LAGO.livello, (z0 + z1) / 2); lago.receiveShadow = true; scene.add(lago);
  // ruscello: nastro che segue la corrente (uv lungo la direzione dell'acqua)
  const pts = puntiR.map(p => [p[0], p[1]]);
  const rus = nastro(pts, i => puntiR[i][2] * 2 + 2.5, LAGO.livello + 0.005, matAcquaR, 6);
  statico.remove(rus); scene.add(rus); rus.castShadow = false;
  const sch = nastro(pts, i => puntiR[i][2] * 2 + 0.5, LAGO.livello + 0.02, matSchiuma, 5);
  statico.remove(sch); scene.add(sch); sch.castShadow = false; sch.receiveShadow = false; sch.renderOrder = 3;
  // sassi nell'acqua e sulle rive (la schiuma ci gira intorno)
  for (let i = 0; i < 90; i++) {
    const k = rnd(), p = curvaR.getPointAt(k), tg = curvaR.getTangentAt(k), lato = rnd() < 0.5 ? -1 : 1, w = p.y;
    const d = rnd() < 0.35 ? rr(0, w * 0.7) : w + rr(0.2, 1.4), s = rr(0.2, 0.65);
    const x = p.x - tg.z * d * lato, z = p.z + tg.x * d * lato;
    if (suStrada(x, z) || PONTI.some(pp => suPonteRett(pp, x, z, 1))) continue;
    const y = Math.max(altTerreno(x, z), LAGO.livello - 0.2);
    const m = mesh(new THREE.DodecahedronGeometry(s, 0), MAT.roccia, null, x, y + s * 0.25, z); m.scale.y = 0.6; m.rotation.set(rnd() * 3, rnd() * 3, 0);
  }
  // sorgente: cumulo di rocce con una piccola cascata
  const [sx, sz] = RUSCELLO[0];
  for (let i = 0; i < 16; i++) { const a = rnd() * Math.PI * 2, r = rr(1.2, 4.2), s = rr(0.6, 1.5); const m = mesh(new THREE.DodecahedronGeometry(s, 0), MAT.roccia, null, sx + Math.cos(a) * r + 2.2, altTerreno(sx, sz) + s * (r < 2.5 ? 1.2 : 0.5), sz + Math.sin(a) * r * 0.7); m.rotation.set(rnd() * 3, rnd() * 3, 0); m.scale.y = 0.8; }
  const casc = mesh(new THREE.PlaneGeometry(1.3, 1.8), matSchiuma, null, sx + 0.8, LAGO.livello + 0.9, sz, Math.PI / 2, false); statico.remove(casc); vivo.add(casc);
  OST.push({ tipo: 'cer', x: sx + 2.2, z: sz, r: 3.5 });
}
// i ponti: pietra ad arco (viale nord), legno a schiena d'asino (viale ovest), passerella in ferro sul lago; ponti bassi delle piste
function costruisciPonti() {
  const incroci = (dirAng) => {   // dove il ruscello incrocia un viale radiale
    const dx = Math.cos(dirAng), dz = Math.sin(dirAng); const out = [];
    for (let i = 0; i < puntiR.length - 1; i++) { const a = puntiR[i], b = puntiR[i + 1], sa = a[0] * dz - a[1] * dx, sb = b[0] * dz - b[1] * dx; if ((sa <= 0) !== (sb <= 0)) { const t = sa / (sa - sb); const x = lerp(a[0], b[0], t), z = lerp(a[1], b[1], t); if (x * dx + z * dz > 0) out.push({ x, z, w: lerp(a[2], b[2], t) }); } }
    return out;
  };
  // 1 · pietra ad arco sul viale nord (piano, l'arco è sotto)
  for (const c of incroci(Math.PI * 1.5)) ponteArcoV17(c.x, c.z, 0, 8.4, Math.max(9, c.w * 2 + 6));   // v17: ponte di pietra ad arco vero, a schiena d'asino
  // 2 · legno a schiena d'asino sul viale ovest
  for (const c of incroci(Math.PI)) ponteLegno(c.x, c.z, Math.PI / 2, 7.0, c.w * 2 + 5);
  { const [dx, dz] = LAGO.dir; PONTILE_ASSE = [dx * (LAGO.rIn - 2.5), dz * (LAGO.rIn - 2.5), dx, dz]; }   // v17: varco nel parapetto della pista per salire sul pontile
  // 3 · ponti bassi delle piste sull'acqua (anello interno sul ruscello, anello esterno sul canale del lago)
  for (const E of [P.anelloInt, P.ring]) {
    const tab = tabellaArco(E.A, E.B, 0); let dentro = false, s0 = 0;
    for (let s = 0; s <= tab.tot; s += 0.5) { const t = tab.t(s), x = E.A * Math.cos(t), z = E.B * Math.sin(t), w = distAcqua(x, z) < 1.5; if (w && !dentro) { dentro = true; s0 = s; } if (!w && dentro) { dentro = false; if (E === P.ring) ponteAnello(E, tab, s0 - 3, s + 3); else ponteStrada(E, tab, s0 - 3, s + 3); } }
  }
  // 4 · passerella in ferro battuto sulla «gola» del lago, sul sentiero di ghiaia lungo la riva
  const [lx, lz] = LAGO.centro, [dx, dz] = LAGO.dir, tx = -dz, tz = dx;
  const px = lx + tx * (LAGO.rad * 0.95 + 1.5) * -1 + dx * 2, pz = lz + tz * (LAGO.rad * 0.95 + 1.5) * -1 + dz * 2;
  // il sentiero di ghiaia: dall'anello interno, lungo la riva sud, fino al marciapiede della pista
  const sent = []; for (let k = 0; k <= 1.0001; k += 0.05) { const r = lerp(LAGO.rIn - 2, LAGO.rOut + 2, k), lat = -(LAGO.rad * 0.95 + 3.5) + Math.sin(k * Math.PI) * 2.5; sent.push([dx * r + tx * lat, dz * r + tz * lat]); }
  SENTIERI.push(sent);
  const mid = sent[10], rotS = Math.atan2(dx, dz);
  passerellaFerro(mid[0], mid[1], rotS, 2.6, 11);
  // il pontile di legno nel lago, dall'anello interno (affacciandosi si vede la McLaren)
  pontile(dx * (LAGO.rIn - 2.5), dz * (LAGO.rIn - 2.5), Math.atan2(dx, dz), LAGO.rad * 1.15);
}
const SENTIERI = [];
function ponteArco(x, z, rot, W, L) {
  const g = edificio(x, 0, rot); g.position.z = z;
  const pietra = MAT.pietraPonte;
  // l'arco di pietra sotto il piano, due fronti
  for (const lato of [-1, 1]) {
    const s = new THREE.Shape(); s.moveTo(-L / 2 - 1, LAGO.fondo - 0.2); s.lineTo(L / 2 + 1, LAGO.fondo - 0.2); s.lineTo(L / 2 + 1, 0.05); s.lineTo(-L / 2 - 1, 0.05); s.closePath();
    const h = new THREE.Path(); const r = L / 2 - 0.3; h.moveTo(-r, LAGO.fondo - 0.5); h.lineTo(r, LAGO.fondo - 0.5); h.absarc(0, LAGO.fondo - 0.5, r, 0, Math.PI, false); s.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.5, bevelEnabled: false, curveSegments: 16 }); geo.translate(0, 0, -0.25); geo.rotateY(Math.PI / 2);
    mesh(geo, pietra, g, lato * (W / 2 - 0.25), 0, 0);
  }
  box(W, 0.3, L + 2, pietra, g, 0, -0.12, 0);    // volta/piano
  // parapetti alti in pietra con copertina
  for (const lato of [-1, 1]) { box(0.45, 1.0, L + 3, pietra, g, lato * (W / 2 + 0.05), 0.5, 0); box(0.6, 0.12, L + 3.2, MAT.grigioChiaro, g, lato * (W / 2 + 0.05), 1.06, 0); for (const k of [-1, 1]) { box(0.7, 1.3, 0.7, pietra, g, lato * (W / 2 + 0.05), 0.65, k * (L / 2 + 1.5)); } }
  PONTI.push({ x, z, rot, L: L + 2, W, H: 0, gobba: false });
  // parapetti = ostacoli
  for (const lato of [-1, 1]) ostBox(g, lato * (W / 2 + 0.05), 0, 0.25, (L + 3) / 2);
}
function ponteLegno(x, z, rot, W, L) {
  if (v9PonteModello('ponte_veneziano', x, z, rot, L, { extra: 2 })) return;   // v9: il ponte veneziano vero
  const g = edificio(x, 0, rot); g.position.z = z;
  const H = 1.05, N = 16, legno = MAT.legnoPonte;
  for (let i = 0; i < N; i++) {
    const k0 = i / N, k1 = (i + 1) / N, z0 = -L / 2 + k0 * L, z1 = -L / 2 + k1 * L;
    const y0 = Math.sin(k0 * Math.PI) * H, y1 = Math.sin(k1 * Math.PI) * H, l = Math.hypot(z1 - z0, y1 - y0);
    const m = box(W, 0.2, l + 0.05, legno, g, 0, (y0 + y1) / 2 + 0.1, (z0 + z1) / 2); m.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
    for (const lato of [-1, 1]) {
      const cor = box(0.14, 0.12, l + 0.05, legno, g, lato * (W / 2 - 0.1), (y0 + y1) / 2 + 1.25, (z0 + z1) / 2); cor.rotation.x = m.rotation.x;
      const cor2 = box(0.08, 0.08, l + 0.05, legno, g, lato * (W / 2 - 0.1), (y0 + y1) / 2 + 0.7, (z0 + z1) / 2); cor2.rotation.x = m.rotation.x;
      box(0.16, 1.3, 0.16, legno, g, lato * (W / 2 - 0.1), y0 + 0.7, z0);
    }
  }
  for (const lato of [-1, 1]) for (const k of [-1, 1]) { box(0.3, 1.6, 0.3, legno, g, lato * (W / 2 - 0.1), 0.8, k * L / 2); const lu = mesh(new THREE.SphereGeometry(0.16, 8, 6), MAT.lanterna, g, lato * (W / 2 - 0.1), 1.75, k * L / 2, 0, false); lu.castShadow = false; }
  // travi sotto
  for (const lato of [-1, 1]) { const t = mesh(new THREE.TorusGeometry(1, 0.14, 6, 24, Math.PI), legno, g, lato * (W / 2 - 0.6), -0.05, 0); t.rotation.y = Math.PI / 2; t.scale.set(1, H / 1 + 0.3, L / 2); }
  PONTI.push({ x, z, rot, L: L + 0.2, W, H, gobba: true });
  for (const lato of [-1, 1]) ostBox(g, lato * (W / 2 - 0.1), 0, 0.12, L / 2);
}
function passerellaFerro(x, z, rot, W, L) {
  // v9: il ponte di pietra vero qui non sta bene (riva troppo bassa): lo rimettiamo con i dislivelli della v10
  const g = edificio(x, 0, rot); g.position.z = z;
  const H = 0.6, N = 14, ferro = MAT.ghisa, piano = M({ color: 0x8a7a66, map: ripeti(T.legno, 1, 1), roughness: 0.7 });
  for (let i = 0; i < N; i++) {
    const k0 = i / N, k1 = (i + 1) / N, z0 = -L / 2 + k0 * L, z1 = -L / 2 + k1 * L, y0 = Math.sin(k0 * Math.PI) * H, y1 = Math.sin(k1 * Math.PI) * H, l = Math.hypot(z1 - z0, y1 - y0), r = -Math.atan2(y1 - y0, z1 - z0);
    box(W, 0.1, l + 0.04, piano, g, 0, (y0 + y1) / 2 + 0.12, (z0 + z1) / 2).rotation.x = r;
    for (const lato of [-1, 1]) { box(0.06, 0.06, l + 0.04, ferro, g, lato * W / 2, (y0 + y1) / 2 + 1.15, (z0 + z1) / 2).rotation.x = r; box(0.04, 0.04, l + 0.04, ferro, g, lato * W / 2, (y0 + y1) / 2 + 0.35, (z0 + z1) / 2).rotation.x = r; for (let j = 0; j < 3; j++) box(0.025, 0.8, 0.025, ferro, g, lato * W / 2, y0 + 0.75, z0 + j * l / 3); const ric = mesh(new THREE.TorusGeometry(0.22, 0.02, 4, 12), ferro, g, lato * W / 2, y0 + 0.75, z0 + l / 2, Math.PI / 2, false); }
  }
  // arco di ferro sotto
  for (const lato of [-1, 1]) { const t = mesh(new THREE.TorusGeometry(1, 0.05, 5, 24, Math.PI), ferro, g, lato * W / 2, LAGO.livello - 0.2, 0); t.rotation.y = Math.PI / 2; t.scale.set(1, H + 0.6, L / 2); }
  PONTI.push({ x, z, rot, L: L + 0.2, W, H, gobba: true });
  for (const lato of [-1, 1]) ostBox(g, lato * W / 2, 0, 0.08, L / 2);
}
let PONTILE_ASSE = null;
function ponteStrada(E, tab, s0, s1) {   // la pista passa sopra l'acqua su un ponte basso con arcate: si vede l'acqua di là
  const pts = []; for (let s = s0; s <= s1; s += 0.8) { const t = tab.t(s); pts.push([E.A * Math.cos(t), E.B * Math.sin(t)]); }
  const est = E === P.ring, fuori = est ? MARC : 3, dentro = 0, pietra = MAT.pietraPonte;
  for (const lato of [-1, 1]) {
    const o = lato < 0 ? -(E.W / 2 + 1 + fuori + 0.25) : (E.W / 2 + 1 + dentro + 0.25);
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
      const cx = (ax + bx) / 2 + nx * o, cz = (az + bz) / 2 + nz * o, r = Math.atan2(dx, dz);
      if (PONTILE_ASSE) { const [px, pz, ux, uz] = PONTILE_ASSE, rx = cx - px, rz = cz - pz, lon = rx * ux + rz * uz, lat = Math.abs(-rx * uz + rz * ux); if (lat < 2.3 && lon > -14 && lon < 3) continue; }   // v17: varco del pontile
      box(0.55, 0.55, L + 0.05, pietra, null, cx, -0.2, cz, r);                       // bordo del piano
      box(0.08, 0.07, L + 0.05, MAT.ghisa, null, cx, 1.02, cz, r, false);               // corrimano in ferro
      box(0.05, 0.05, L + 0.05, MAT.ghisa, null, cx, 0.55, cz, r, false);
      acc += L;
      if (acc > 2.4) { acc = 0; box(0.35, 1.1, 0.35, pietra, null, cx, 0.5, cz, r); }   // pilastrini
      if (i % 7 === 3) box(1.0, -LAGO.fondo, 1.6, pietra, null, cx - nx * o * 0, (LAGO.fondo - 0.45) / 2, cz, r);   // piloni nell'acqua
      OST.push({ tipo: 'cer', x: cx, z: cz, r: 0.3 });
    }
  }
}
// --- il ponte vero dell'anello esterno sul lago (v3): leggera schiena d'asino, piano spesso in pietra, arcate, parapetti pieni, lampioni
const PONTE_ANELLO = { H: 1.5, pts: [] };
function ponteAnello(E, tab, s0, s1) {
  const H = PONTE_ANELLO.H, sA = s0 - 16, sB = s1 + 16, Lp = sB - sA, pts = [], ys = [];
  for (let s = sA; s <= sB + 0.01; s += 0.5) { const t = tab.t((s + tab.tot) % tab.tot); pts.push([E.A * Math.cos(t), E.B * Math.sin(t)]); const u = (s - sA) / Lp; ys.push(H * (1 - Math.cos(u * Math.PI * 2)) / 2); }
  PONTE_ANELLO.pts = pts; PONTE_ANELLO.ys = ys;
  const W = E.W, oFuori = -(W / 2 + 1 + MARC + 0.25), oDentro = W / 2 + 1 + 0.25;
  const yf = (i) => ys[Math.min(ys.length - 1, Math.max(0, i))];
  // piano: asfalto, linee, cordoli, marciapiede (solo fuori), tutto sulla schiena d'asino
  const strisce = tex(pixel(64, 8, (x) => (Math.floor(x / 32) % 2 ? [242, 242, 240] : [210, 22, 28])), true);
  nastro(pts, W + 0.04, i => yf(i) + 0.05, MAT.asfalto, 8);
  for (const lato of [-1, 1]) nastro(pts, 0.18, i => yf(i) + 0.065, M({ color: 0xeeeeea, roughness: 0.6 }), 3, false, false, lato * (W / 2 - 0.25));
  for (const lato of [-1, 1]) nastro(pts, 1.0, i => yf(i) + 0.09, M({ map: strisce, roughness: 0.55 }), 3, false, false, lato * (W / 2 + 0.5));
  nastro(pts, MARC, i => yf(i) + 0.14, MAT.pietra, 4, false, false, -(W / 2 + 1 + MARC / 2));
  // pareti di pietra con le arcate (tre arcate nel tratto centrale), viste da tutti e due i lati
  const pietra = MAT.pietraPonte.clone(); pietra.side = THREE.DoubleSide;
  const n = pts.length, fondo = LAGO.fondo - 0.3;
  const sotto = (i) => {   // intradosso: dove finisce la pietra sotto (arcata) o fondo (pilone/spalla)
    const u = i / (n - 1); if (u < 0.2 || u > 0.8) return fondo;
    const k = (u - 0.2) / 0.6 * 3, j = Math.floor(Math.min(2.999, k)), v = k - j, pil = 0.07;
    if (v < pil || v > 1 - pil) return fondo;
    const vv = (v - pil) / (1 - 2 * pil), chiave = yf(i) - 0.6;
    return fondo + (chiave - fondo) * Math.sin(vv * Math.PI) ** 0.55;
  };
  const varco = (x, z) => VARCO_MCLAREN && Math.abs((x - VARCO_MCLAREN.x) * VARCO_MCLAREN.nz - (z - VARCO_MCLAREN.z) * VARCO_MCLAREN.nx) < 2.9;
  const parete = (off, yBasso, yAlto, mat, tile = 2.5, buco = false) => {
    const pos = [], uv = [], idx = []; let s = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const x = pts[i][0] + nx * off, z = pts[i][1] + nz * off, y0 = yBasso(i), y1 = yAlto(i);
      pos.push(x, y0, z, x, y1, z); uv.push(s / tile, y0 / tile, s / tile, y1 / tile);
      if (i && !(buco && varco(x, z))) { const p = (i - 1) * 2; idx.push(p, p + 2, p + 1, p + 2, p + 3, p + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; statico.add(m); return m;
  };
  for (const off of [oFuori - 0.25, oDentro + 0.25]) parete(off, sotto, i => yf(i) + 0.14, pietra);
  // sottarco: la volta sotto il piano (si vede dentro le arcate)
  { const pos = [], uv = [], idx = []; const w0 = oFuori - 0.25, w1 = oDentro + 0.25;
    for (let i = 0; i < n; i++) { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, y = sotto(i);
      pos.push(pts[i][0] + nx * w0, y, pts[i][1] + nz * w0, pts[i][0] + nx * w1, y, pts[i][1] + nz * w1); uv.push(i * 0.2, 0, i * 0.2, (w1 - w0) / 2.5); if (i) { const p = (i - 1) * 2; idx.push(p, p + 1, p + 2, p + 2, p + 1, p + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, pietra); m.receiveShadow = true; statico.add(m); }
  // cornice sporgente sotto il piano e parapetti pieni con la copertina
  const chiara = M({ color: 0xf0ebe0, map: ripeti(T.calcare, 1, 1), roughness: 0.7 }); chiara.side = THREE.DoubleSide;
  for (const [off, s] of [[oFuori - 0.25, -1], [oDentro + 0.25, 1]]) {
    parete(off + s * 0.12, i => yf(i) - 0.25, i => yf(i) + 0.14, chiara, 1.5);
    nastro(pts, 0.14, i => yf(i) + 0.14, chiara, 1.5, false, false, off + s * 0.06);
    const bv = s < 0;   // il varco per la passerella McLaren è sul lato fuori
    parete(off - s * 0.0, i => yf(i) + 0.14, i => yf(i) + 1.15, pietra, 2.5, bv);
    parete(off - s * 0.45, i => yf(i) + 0.14, i => yf(i) + 1.15, pietra, 2.5, bv);
    nastro(pts, 0.62, i => yf(i) + 1.17, chiara, 1.5, false, false, off - s * 0.22, bv ? varco : null);
    for (let i = 0; i < n; i += 3) { if (bv && varco(pts[i][0], pts[i][1])) continue; const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); OST.push({ tipo: 'cer', x: pts[i][0] - dz / l * (off - s * 0.22), z: pts[i][1] + dx / l * (off - s * 0.22), r: 0.35 }); }
    // lampioni sul parapetto
    for (let i = 8; i < n - 4; i += 24) { const a = pts[i - 1], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), x = pts[i][0] - dz / l * (off - s * 0.22), z = pts[i][1] + dx / l * (off - s * 0.22), y = yf(i) + 1.17;
      box(0.5, 0.5, 0.5, chiara, null, x, y + 0.25, z); cil(0.07, 0.09, 2.4, MAT.ghisa, null, x, y + 1.7, z, 8);
      const lu = mesh(new THREE.SphereGeometry(0.22, 10, 8), MAT.lanterna, null, x, y + 3.0, z, 0, false); lu.castShadow = false; }
  }
  PONTI.push({ dentro: (x, z) => {
    let best = 1e9, bi = -1; for (let i = 0; i < n; i += 2) { const d = (x - pts[i][0]) ** 2 + (z - pts[i][1]) ** 2; if (d < best) { best = d; bi = i; } }
    if (best > 400) return null;
    for (let i = Math.max(0, bi - 2); i <= Math.min(n - 1, bi + 2); i++) { const d = (x - pts[i][0]) ** 2 + (z - pts[i][1]) ** 2; if (d < best) { best = d; bi = i; } }
    if (bi <= 0 || bi >= n - 1) return null;
    const a = pts[bi - 1], b = pts[bi + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), lat = ((x - pts[bi][0]) * -dz + (z - pts[bi][1]) * dx) / l;
    if (lat < oFuori - 0.6 || lat > oDentro + 0.6) return null;
    return yf(bi) + (lat < -(W / 2 + 1) ? 0.14 : 0.05);
  }, x: pts[n >> 1][0], z: pts[n >> 1][1], rot: 0, L: 0, W: 0, H: 0 });
}
// altezza del piano del ponte dell'anello vicino a un punto (per la passerella McLaren); 0 se lontano
function altPonteAnello(x, z) { for (const p of PONTI) if (p.dentro) { const h = p.dentro(x, z); if (h !== null) return h; } return 0; }
function pontile(x, z, rot, L) {
  const g = edificio(x, 0, rot); g.position.z = z;
  const legno = MAT.legnoPonte, W = 3.2;
  // v17: il pontile parte dalla riva vera (prima cominciava 5-6 m dentro l'acqua e non ci si poteva salire)
  let ext = 0; for (let e = 0; e <= 12; e += 0.5) { const px = x - Math.sin(rot) * e, pz = z - Math.cos(rot) * e; if (distAcqua(px, pz) > 0.8 || suStrada(px, pz)) { ext = e + 1; break; } }
  if (ext > 0.5) { box(W, 0.18, ext, legno, g, 0, 0.12, -ext / 2); for (let k = -ext; k < 0; k += 2.5) for (const lato of [-1, 1]) cil(0.12, 0.12, 2.2, legno, g, lato * (W / 2 - 0.1), -0.9, k, 8);
    PONTI.push({ x: x - Math.sin(rot) * ext / 2, z: z - Math.cos(rot) * ext / 2, rot, L: ext + 0.6, W: W + 0.1, H: 0.22, gobba: false }); }
  box(W, 0.18, L, legno, g, 0, 0.12, L / 2);
  box(W + 3, 0.18, 3.5, legno, g, 0, 0.12, L - 1.6);   // terrazzino in fondo
  for (let k = 0; k <= L; k += 2.5) for (const lato of [-1, 1]) { cil(0.12, 0.12, 2.2, legno, g, lato * (W / 2 - 0.1), -0.9, k, 8); }
  for (const lato of [-1, 1]) { box(0.1, 0.1, L - 3.4, legno, g, lato * (W / 2 - 0.05), 1.1, (L - 3.4) / 2); for (let k = 0; k < L - 3; k += 1.6) box(0.08, 1.0, 0.08, legno, g, lato * (W / 2 - 0.05), 0.6, k); }
  for (const lato of [-1, 1]) { box(0.1, 0.1, 3.5, legno, g, lato * (W / 2 + 1.45), 1.1, L - 1.6); }
  box(W + 3, 0.1, 0.1, legno, g, 0, 1.1, L + 0.1);
  for (const k of [-1, 1]) { const lu = mesh(new THREE.SphereGeometry(0.15, 8, 6), MAT.lanterna, g, k * (W / 2 + 1.4), 1.3, L - 0.1, 0, false); lu.castShadow = false; }
  PONTI.push({ x: x + Math.sin(rot) * L / 2, z: z + Math.cos(rot) * L / 2, rot, L, W: W + 0.1, H: 0.22, gobba: false });
  const [ex, ez] = aMondo(g, 0, L - 1.6); PONTI.push({ x: ex, z: ez, rot, L: 3.5, W: W + 3, H: 0.22, gobba: false });
  for (const lato of [-1, 1]) ostBox(g, lato * (W / 2 - 0.05), (L - 3.4) / 2, 0.08, (L - 3.4) / 2);
  ostBox(g, 0, L + 0.1, (W + 3) / 2, 0.08); for (const lato of [-1, 1]) ostBox(g, lato * (W / 2 + 1.45), L - 1.6, 0.08, 1.75);
  PORTE.push({ nome: 'Pontile sul lago', sotto: 'Di fronte: lo stabilimento McLaren', x: x + Math.sin(rot) * (L - 2), z: z + Math.cos(rot) * (L - 2), y: 2.6, id: 'pontile', rot: rot + Math.PI });
}
// ninfee, canne e paperelle
function costruisciVitaLago() {
  const foglia = new THREE.CircleGeometry(0.5, 12, 0.3, Math.PI * 2 - 0.3); foglia.rotateX(-Math.PI / 2);
  const mF = M({ color: 0x3e6e2a, roughness: 0.7, side: THREE.DoubleSide }), mFi = M({ color: 0xf4b8c8, roughness: 0.6 });
  const [cx, cz] = LAGO.centro;
  for (let i = 0; i < 60; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * LAGO.rad * 1.1, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (distLago(x, z) > -1.5 || suStrada(x, z)) continue;
    const s = rr(0.6, 1.3); const m = mesh(foglia, mF, null, x, LAGO.livello + 0.02, z, rnd() * 6, false); m.scale.setScalar(s);
    if (rnd() < 0.3) mesh(new THREE.IcosahedronGeometry(0.16, 0), mFi, null, x + 0.1, LAGO.livello + 0.12, z, 0, false);
  }
  // canne lungo le rive
  const mC = M({ color: 0x7a8a3a, roughness: 0.8 }), mCt = M({ color: 0x5a3a22, roughness: 0.8 });
  for (let i = 0; i < 400; i++) {
    const a = rnd() * Math.PI * 2, c = LAGO.cerchi[Math.floor(rnd() * 4)], r = c[2] + rr(-1.5, 0.3), x = c[0] + Math.cos(a) * r, z = c[1] + Math.sin(a) * r;
    const dl = distLago(x, z); if (dl > 0.8 || dl < -1.2 || suStrada(x, z) || PONTI.some(p => suPonteRett(p, x, z, 2)) || Math.sin(Math.atan2(z - c[1], x - c[0]) * 5) < 0.2) continue;
    const h = rr(1.2, 2.2), y = Math.max(altTerreno(x, z), LAGO.livello);
    const m = mesh(new THREE.CylinderGeometry(0.015, 0.025, h, 4), mC, null, x, y + h / 2, z, 0, false); m.rotation.set(rr(-0.15, 0.15), 0, rr(-0.15, 0.15));
    if (rnd() < 0.25) mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 6), mCt, null, x, y + h - 0.1, z, 0, false);
  }
  // paperelle (si muovono nel ciclo)
  const bianco = M({ color: 0xf6f4ee, roughness: 0.6 }), marrone = M({ color: 0x6b4a2e, roughness: 0.7 }), verde = M({ color: 0x1f5a3a, roughness: 0.4 }), arancio = M({ color: 0xf08a1a, roughness: 0.5 });
  for (let i = 0; i < 7; i++) {
    const d = new THREE.Group(), maschio = i % 3 === 0, piccolo = i > 4;
    const corpo = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), i % 2 ? bianco : marrone); corpo.scale.set(1, 0.7, 1.5); d.add(corpo);
    const coda = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 6), i % 2 ? bianco : marrone); coda.rotation.x = -1.9; coda.position.set(0, 0.08, -0.32); d.add(coda);
    const testa = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), maschio ? verde : (i % 2 ? bianco : marrone)); testa.position.set(0, 0.24, 0.24); d.add(testa);
    const becco = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 6), arancio); becco.rotation.x = Math.PI / 2; becco.position.set(0, 0.22, 0.38); d.add(becco);
    d.scale.setScalar(piccolo ? 0.6 : 1);
    d.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    vivo.add(d);
    ANATRE.push({ g: d, r: rr(3, LAGO.rad * 0.7), v: rr(0.08, 0.16) * (i % 2 ? 1 : -1), f: rnd() * 6, c: LAGO.cerchi[i % 2] });
  }
}


// ------------------------------------------------------------------ aiuti per gli edifici
const VIVI = { insegne: [], interni: [], lanterne: [], giranti: [] };
function matInterno(p) {   // gli interni delle vetrine: sempre illuminati, di sera ancora di più
  const { ei, emissiveColor, ...resto } = p;
  const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.6 }, resto));
  if (!m.emissiveMap && m.map) m.emissiveMap = m.map;
  m.emissive = new THREE.Color(emissiveColor || 0xfff3e4); m.emissiveIntensity = (ei ?? 0.42) * 1.35; m.userData.eiGiorno = m.emissiveIntensity;   // vetrine accese anche di giorno
  VIVI.interni.push(m); return m;
}
function interno(m) { m.castShadow = false; m.receiveShadow = false; return m; }
// lettere di un'insegna (piano trasparente)
const INSEGNE3D = [];   // insegne da rifare con lettere in rilievo (come FERRARI), quando il font è pronto
function insegna(g, testo, w, h, x, y, z, o = {}) {
  const t = scritta(testo, Object.assign({ w: 2048, h: Math.round(2048 * h / w) || 256, size: Math.round(2048 * h / w * 0.78) }, o));
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.4, metalness: o.metallo || 0 });
  if (o.luce) { m.emissiveMap = t; m.emissive = new THREE.Color(o.luce); m.emissiveIntensity = o.eiGiorno ?? 0.6; m.userData.eiGiorno = m.emissiveIntensity; VIVI.insegne.push(m); }
  else if (!o.spenta) { m.emissiveMap = t; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0; m.userData.eiGiorno = 0.16; m.userData.eiNotte = 1.1; VIVI.insegne.push(m); }   // di sera tutte le insegne si accendono
  const p = mesh(new THREE.PlaneGeometry(w, h), m, g, x, y, z, o.ry || 0, false);
  if (g && !o.spenta && !o.piatta && testo.length <= 24) INSEGNE3D.push({ g, testo, w, h, x, y, z, ry: o.ry || 0, colore: o.colore || '#111', corsivo: /italic/.test(o.font || ''), luce: o.luce, eiGiorno: o.eiGiorno, piano: p });
  if (g && !o.spenta && !o.senzaAlone) { const al = pozza(g, w * 1.1, h * 1.7, x, y, z - 0.03, 0xfff4e6, 0.35, [0, o.ry || 0, 0], 'tonda'); }   // alone (retroilluminazione)
  p.castShadow = false; return p;
}
// pannello rettangolare disegnato (canvas)
function quadro(g, w, h, x, y, z, disegna, o = {}) {
  const px = o.px || 512, t = tela(Math.round(px * Math.min(4, w / h)), px, disegna);
  const m = o.interno ? matInterno({ map: t, ei: o.ei }) : new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 });
  const p = mesh(new THREE.PlaneGeometry(w, h), m, g, x, y, z, o.ry || 0, false);
  if (o.interno) interno(p); return p;
}
// vetrata con montanti (piano di vetro + telaio)
function vetrata(g, w, h, x, y0, z, passo = 1.6, mat = MAT.vetro, matTel = MAT.telaio, traverso = null) {
  const v = mesh(new THREE.PlaneGeometry(w, h), mat, g, x, y0 + h / 2, z, 0, false); v.castShadow = false; v.renderOrder = 2;
  const n = Math.max(1, Math.round(w / passo));
  for (let i = 0; i <= n; i++) box(0.09, h, 0.14, matTel, g, x - w / 2 + i * w / n, y0 + h / 2, z + 0.02, 0, false);
  box(w, 0.12, 0.16, matTel, g, x, y0 + 0.06, z + 0.02, 0, false); box(w, 0.12, 0.16, matTel, g, x, y0 + h - 0.06, z + 0.02, 0, false);
  if (traverso) box(w, 0.08, 0.14, matTel, g, x, y0 + traverso, z + 0.02, 0, false);
  return v;
}
// stanza visibile dietro una vetrina: pavimento, parete di fondo dipinta, soffitto luminoso, vetture
function stanza(g, { x = 0, y0 = 0, w, h, z, prof = 5, pav, fondo, soffitto = 0xffffff, auto = [], lati = 0xf2f2f0 }) {
  const zc = z - prof / 2;
  interno(mesh(new THREE.PlaneGeometry(w, prof).rotateX(-Math.PI / 2), pav, g, x, y0 + 0.02, zc, 0, false));
  const cat = !GIA_ALLESTITO.has(MUSEO_CORRENTE) && CATALOGO[MUSEO_CORRENTE] && w >= 5.5 ? CATALOGO[MUSEO_CORRENTE] : null;
  if (cat) GIA_ALLESTITO.add(MUSEO_CORRENTE);
  let mf;
  if (cat && cat.foto.length) { const ff = fondoConFoto(fondo, cat); const tx = tela(2048, Math.round(2048 * h / w) || 512, (gg, W, H) => ff.disegna(gg, W, H, null)); mf = matInterno({ map: tx, ei: 0.6 }); ff.carica(tx); }
  else mf = matInterno({ map: tela(1024, Math.round(1024 * h / w) || 256, (gg, W, H) => fondo(gg, W, H)) });
  interno(mesh(new THREE.PlaneGeometry(w, h), mf, g, x, y0 + h / 2, z - prof, 0, false));
  const ms = matInterno({ color: soffitto, ei: 0.85 });
  interno(mesh(new THREE.PlaneGeometry(w, prof).rotateX(Math.PI / 2), ms, g, x, y0 + h, zc, 0, false));
  const ml = matInterno({ color: lati, ei: 0.4 });
  for (const lato of [-1, 1]) interno(mesh(new THREE.PlaneGeometry(prof, h), ml, g, x + lato * w / 2, y0 + h / 2, zc, -lato * Math.PI / 2, false));
  // file di luci sul soffitto
  const ml2 = matInterno({ color: 0xffffff, ei: 1.4 });
  for (let i = 0; i < Math.floor(w / 3); i++) interno(mesh(new THREE.PlaneGeometry(1.4, 0.25).rotateX(Math.PI / 2), ml2, g, x - w / 2 + 1.5 + i * 3, y0 + h - 0.02, zc, 0, false));
  binariFaretti(g, x, y0 + h, z - 0.9, w, prof > 5 ? 2 : 1);
  // monoposto vere (dal museo) oppure disegnate, su pedane
  if (cat && cat.auto.length) {
    const nv = cat.auto.length;
    cat.auto.forEach((a, i) => { const ax = x - w / 2 + (i + 0.5) * w / nv, pz = z - prof * 0.55; pedanaVera(g, ax, y0, pz, Math.min(2.6, prof * 0.42), (i % 2 ? -0.5 : 0.5) + Math.PI / 2, autoDaCatalogo(cat, i)); });
    return;
  }
  const n = auto.length;
  auto.forEach((a, i) => {
    const ax = x - w / 2 + (i + 0.5) * w / n, pz = z - prof * 0.55;
    const ped = interno(cil(2.4, 2.5, 0.22, a.ped || MAT.pedana, g, ax, y0 + 0.11, pz, 32));
    const v = vettura(a); v.position.set(ax, y0 + 0.22, pz); v.rotation.y = a.ry ?? (i % 2 ? -0.5 : 0.5) + Math.PI / 2; v.scale.setScalar(a.s || 0.95); g.add(v);
    v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    if (a.gira) VIVI.giranti.push(v);
  });
}
// lanterna/applique a muro
function applique(g, x, y, z) {
  box(0.12, 0.12, 0.5, MAT.ghisa, g, x, y + 0.35, z + 0.25, 0, false);
  const l = mesh(new THREE.ConeGeometry(0.28, 0.3, 12, 1, true), MAT.ghisa, g, x, y + 0.25, z + 0.55, 0, false);
  const lu = mesh(new THREE.SphereGeometry(0.12, 8, 6), MAT.lanterna, g, x, y + 0.12, z + 0.55, 0, false); lu.castShadow = false;
}
// vaso con siepe a palla
function topiaria(g, x, z, nero = true) {
  box(0.9, 0.8, 0.9, nero ? MAT.nero : MAT.grigioChiaro, g, x, 0.4, z);
  const s = mesh(new THREE.IcosahedronGeometry(0.65, 1), MAT.cespuglio, g, x, 1.4, z);
}
// fascia verticale lungo un'ellisse (per Mercedes, McLaren): x=a cos f, z=cz+b sin f
function fascia(g, a, b, cz, f0, f1, yb, yt, mat, seg = 64, tile = 3, dentro = false) {
  const pos = [], uv = [], idx = []; let s = 0, px = null, pz = null;
  for (let i = 0; i <= seg; i++) {
    const f = f0 + (f1 - f0) * i / seg, x = a * Math.cos(f), z = cz + b * Math.sin(f);
    if (px !== null) s += Math.hypot(x - px, z - pz); px = x; pz = z;
    const y0 = typeof yb === 'function' ? yb(f) : yb, y1 = typeof yt === 'function' ? yt(f) : yt;
    pos.push(x, y0, z, x, y1, z); uv.push(s / tile, y0 / tile, s / tile, y1 / tile);
  }
  for (let i = 0; i < seg; i++) { const k = i * 2; if (dentro) idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); else idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  return mesh(geo, mat, g, 0, 0, 0, 0, true);
}
// tubo luminoso lungo un'ellisse
function ledEllisse(g, a, b, cz, f0, f1, yf, colore, r = 0.07) {
  const pts = []; for (let i = 0; i <= 80; i++) { const f = f0 + (f1 - f0) * i / 80; pts.push(new THREE.Vector3(a * Math.cos(f), typeof yf === 'function' ? yf(f) : yf, cz + b * Math.sin(f))); }
  const m = new THREE.MeshStandardMaterial({ color: colore, emissive: colore, emissiveIntensity: 1.2, roughness: 0.3 }); m.userData.eiGiorno = 1.2; VIVI.insegne.push(m);
  const t = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, r, 5, false), m, g, 0, 0, 0, 0, false); t.castShadow = false; return t;
}
// disco ellittico (tetti)
function discoEll(g, a, b, cz, y, spess, mat) { const m = cil(1, 1, spess, mat, g, 0, y, cz, 48); m.scale.set(a, 1, b); return m; }
// muro piatto con buchi (archi, finestre) estruso verso -z, faccia a z=0
function muroForato(g, w, h, buchi, mat, spess = 0.5, x = 0, z = 0, profilo = null) {
  const s = new THREE.Shape();
  if (profilo) { s.moveTo(profilo[0][0], profilo[0][1]); for (const p of profilo.slice(1)) s.lineTo(p[0], p[1]); s.closePath(); }
  else { s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h); s.lineTo(-w / 2, h); s.closePath(); }
  for (const b of buchi) {
    const hp = new THREE.Path();
    if (b.arco) { const r = b.w / 2; hp.moveTo(b.x - r, b.y); hp.lineTo(b.x + r, b.y); hp.lineTo(b.x + r, b.y + b.h - r); hp.absarc(b.x, b.y + b.h - r, r, 0, Math.PI, false); hp.lineTo(b.x - r, b.y); }
    else { hp.moveTo(b.x - b.w / 2, b.y); hp.lineTo(b.x + b.w / 2, b.y); hp.lineTo(b.x + b.w / 2, b.y + b.h); hp.lineTo(b.x - b.w / 2, b.y + b.h); hp.lineTo(b.x - b.w / 2, b.y); }
    s.holes.push(hp);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: spess, bevelEnabled: false, curveSegments: 14 }); geo.translate(0, 0, -spess);
  return mesh(geo, mat, g, x, 0, z, 0, true);
}
// telaio a griglia di un'apertura ad arco (finestre d'officina)
function grigliaArco(g, b, z, mat = MAT.telaio, nx = 4, ny = 5) {
  const r = b.w / 2;
  for (let i = 1; i < nx; i++) { const xx = b.x - r + i * b.w / nx, dx = xx - b.x, hh = b.h - r + Math.sqrt(Math.max(0, r * r - dx * dx)); box(0.06, hh, 0.08, mat, g, xx, b.y + hh / 2, z, 0, false); }
  for (let j = 1; j < ny; j++) { const yy = b.y + j * (b.h - r * 0.4) / ny, dy = yy - (b.y + b.h - r), ww = dy > 0 ? 2 * Math.sqrt(Math.max(0, r * r - dy * dy)) : b.w; box(ww, 0.06, 0.08, mat, g, b.x, yy, z, 0, false); }
  const a = mesh(new THREE.TorusGeometry(r, 0.08, 4, 20, Math.PI), mat, g, b.x, b.y + b.h - r, z, 0, false);
  const v = mesh(new THREE.ShapeGeometry((() => { const s = new THREE.Shape(); s.moveTo(b.x - r, b.y); s.lineTo(b.x + r, b.y); s.lineTo(b.x + r, b.y + b.h - r); s.absarc(b.x, b.y + b.h - r, r, 0, Math.PI, false); s.lineTo(b.x - r, b.y); return s; })()), MAT.vetro, g, 0, 0, z - 0.02, 0, false); v.castShadow = false;
}
// prisma triangolare (frontoni, tetti a capanna): base w, altezza h, profondità d, faccia anteriore a z
function prisma(g, w, h, d, mat, x, y, z) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); geo.translate(0, 0, -d);
  return mesh(geo, mat, g, x, y, z, 0, true);
}
// tetto a due falde lungo z (colmo in alto)
function tettoCapanna(g, w, h, z0, z1, mat, sporto = 0.6, y = 0) {
  const L = z0 - z1, fx = w / 2 + sporto, falda = Math.hypot(fx, h + sporto * h / (w / 2));
  const ang = Math.atan2(h, w / 2);
  for (const lato of [-1, 1]) {
    const m = box(Math.hypot(w / 2 + sporto, h + sporto * Math.tan(ang)), 0.22, L + sporto * 2, mat, g, lato * (w / 4 + sporto / 2), y + h / 2 - sporto * Math.tan(ang) / 2 + 0.1, (z0 + z1) / 2);
    m.rotation.z = -lato * ang;
  }
}


// ------------------------------------------------------------------ I MUSEI DELL'ANELLO ESTERNO (come nelle tavole approvate)
// Ogni edificio: facciata a z = 0 dello spazio locale, guarda verso +z (il centro della piazza); il corpo va verso -z.
const pavM = (c, r = 0.35, map = null) => matInterno({ color: c, roughness: r, map, ei: 0.35 });
function pannelliColore(cols, sfondo = '#f4f4f2', alto = 0.18, basso = 0.78) {
  return (g, W, H) => { g.fillStyle = sfondo; g.fillRect(0, 0, W, H); const n = cols.length, pw = W / n; cols.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * pw + pw * 0.12, H * alto, pw * 0.76, H * (basso - alto)); }); };
}

let VARCO_MCLAREN = null;   // dove la passerella McLaren entra nel parapetto del ponte della pista
const MUSEI = {
  // 1 · BENETTON: bianco, quattro grandi quadrati verde/blu/giallo/rosso, lunghe vetrate, ingresso vetrato al centro
  benetton(g, l) {
    const w = l.w, h = 7.2, d = l.prof, zi = -4.5;
    box(w, h, d + zi, MAT.bianco, g, 0, h / 2, zi - (d + zi) / 2);                  // corpo
    box(w, h - 4.3, 0.6, MAT.bianco, g, 0, 4.3 + (h - 4.3) / 2, -0.3);              // fascia alta
    for (const lato of [-1, 1]) { box(1.0, 4.3, -zi, MAT.bianco, g, lato * (w / 2 - 0.5), 2.15, zi / 2); }
    box(w + 0.3, 0.25, 0.8, MAT.biancoLiscio, g, 0, h + 0.12, -0.3);                // cornicione
    const cols = [[0x149a48, -11.2], [0x1f4fb5, -5.6], [0xf5c516, 5.6], [0xdf2a26, 11.2]];
    for (const [c, x] of cols) box(4.6, 2.3, 0.08, M({ color: c, roughness: 0.55 }), g, x * w / 30, 5.75, 0.05, 0, false);
    insegna(g, 'BENETTON', 6.0, 1.3, 0, 5.75, 0.08, { colore: '#151515', font: '700 #px "Barlow"', spaz: 4 });
    // vetrate ai lati dell'ingresso
    vetrata(g, 10.8, 3.9, -8.4 * w / 30, 0.25, -0.35, 1.8); vetrata(g, 10.8, 3.9, 8.4 * w / 30, 0.25, -0.35, 1.8);
    // ingresso: portale vetrato sporgente con cornice
    box(6.4, 0.35, 1.2, MAT.biancoLiscio, g, 0, 4.55, 0.25); for (const lato of [-1, 1]) box(0.35, 4.55, 1.2, MAT.biancoLiscio, g, lato * 3.05, 2.27, 0.25);
    vetrata(g, 5.8, 4.3, 0, 0.05, 0.4, 1.45, MAT.vetro, MAT.telaio, 3.1);
    // fasce colorate sul fianco
    for (const lato of [-1, 1]) [0x149a48, 0x1f4fb5, 0xf5c516, 0xdf2a26].forEach((c, i) => { const m = box(0.05, 4.6, 1.5, M({ color: c, roughness: 0.55 }), g, lato * (w / 2 + 0.03), 3.1, -d + 3 + i * 2.1 * (lato < 0 ? 1 : 1), 0, false); });
    stanza(g, { w: w - 2, h: 4.2, z: -0.4, prof: 4, pav: pavM(0xffffff, 0.5, ripeti(T.parquet, 3, 1.2)), fondo: pannelliColore(['#149a48', '#1f4fb5', '#f5c516', '#df2a26', '#149a48', '#1f4fb5']), auto: [{ c1: 0x1aa048, c2: 0xffffff, c3: 0x1f4fb5 }, { c1: 0xf6c818, c2: 0x1f4fb5, c3: 0x1aa048 }, { c1: 0x1f4fb5, c2: 0xffffff, c3: 0x1aa048, n: 1 }, { c1: 0x1aa048, c2: 0xf6c818, c3: 0xdf2a26 }] });
    siepiLaterali(g, w);
  },
  // 2 · FERRARI: rosso e bianco, pensilina d'ingresso, blocco centrale più alto con la scritta, vetrate grandi
  ferrari(g, l) {
    const w = l.w, h = 9.0, d = l.prof, zi = -5;
    const rosso = M({ color: 0xc8141a, roughness: 0.42, metalness: 0.1 }), giunti = M({ color: 0xb01016, roughness: 0.5 });
    box(w - 5, h, d + zi, MAT.bianco, g, 0, h / 2, zi - (d + zi) / 2);
    for (const lato of [-1, 1]) box(2.6, h + 0.6, d, MAT.biancoLiscio, g, lato * (w / 2 - 1.3), (h + 0.6) / 2, -d / 2 + 0.4);   // pilastri bianchi alle estremità
    box(w - 5.2, 2.9, 0.9, rosso, g, 0, h - 1.45, -0.45);                              // fascia rossa
    for (let i = -6; i <= 6; i++) box(0.05, 2.9, 0.02, giunti, g, i * (w - 5.2) / 13, h - 1.45, 0.01, 0, false);
    box(15.5, 5.2, 1.4, rosso, g, 0, h + 0.2, 0.2);                                      // blocco centrale alto
    insegna(g, 'FERRARI', 11, 2.2, 0, h + 0.5, 0.92, { colore: '#ffffff', font: 'italic 800 #px "Barlow"', spaz: 6 });
    box(19, 0.45, 5.0, MAT.biancoLiscio, g, 0, 5.75, 2.0);                               // pensilina
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { const lu = mesh(new THREE.CircleGeometry(0.16, 10).rotateX(Math.PI / 2), MAT.lanterna, g, -7 + i * 2.8, 5.52, 0.9 + j * 2.1, 0, false); lu.castShadow = false; }
    for (const lato of [-1, 1]) box(2.3, 5.55, 1.4, rosso, g, lato * 7.8, 2.77, 0.2);    // pilastri rossi
    vetrata(g, 13.0, 5.5, 0, 0.05, -0.2, 2.2, MAT.vetro, MAT.telaio, 4.2);              // ingresso
    for (const lato of [-1, 1]) vetrata(g, (w - 5.2) / 2 - 9.1, 6.4, lato * ((w - 5.2) / 4 + 4.55), 0.3, -0.5, 2.3);
    box(w - 5, 0.3, 0.6, MAT.grigioChiaro, g, 0, 0.15, 0.1);
    // fianchi: fascia rossa e vetrata
    for (const lato of [-1, 1]) { box(0.6, 2.4, d - 6, rosso, g, lato * (w / 2 - 2.5), h - 1.2, -d / 2 - 2.5); for (let k = 0; k < 3; k++) vetrataFianco(g, lato * (w / 2 - 2.48), -7 - k * 6, 0.5, 5.4, 5.2, lato); }
    stanza(g, { w: w - 6, h: 6.3, z: -0.55, prof: 4.5, pav: pavM(0x8d9096, 0.12), soffitto: 0xffffff, fondo: (gg, W, H) => { gg.fillStyle = '#f2f1ee'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#c8141a'; gg.fillRect(0, H * 0.08, W, H * 0.07); const dec = ['ANNI \'50', 'ANNI \'60', 'ANNI \'70', 'ANNI \'80', 'ANNI \'90', 'DAL 2000']; dec.forEach((t, i) => { const x = W * (0.03 + i * 0.163); gg.fillStyle = '#1b1b1b'; gg.fillRect(x, H * 0.24, W * 0.14, H * 0.46); gg.fillStyle = '#c8141a'; gg.fillRect(x, H * 0.24, W * 0.14, H * 0.05); gg.fillStyle = '#fff'; gg.font = `700 ${H * 0.1}px "Barlow Condensed"`; gg.textAlign = 'center'; gg.fillText(t, x + W * 0.07, H * 0.53); }); }, auto: [{ c1: 0xc8141a, c2: 0xc8141a, c3: 0xffffff, epoca: 'anni50' }, { c1: 0xc8141a, c2: 0xffffff, c3: 0xc8141a }, { c1: 0xc8141a, c2: 0x1b1b1b, c3: 0xc8141a }, { c1: 0xc8141a, c2: 0xffffff, c3: 0x1b1b1b, epoca: 'anni70' }] });
    for (const lato of [-1, 1]) cipresso(g, lato * (w / 2 + 1.6), 1.0);
    for (const lato of [-1, 1]) { const a = mesh(new THREE.BoxGeometry(6, 0.6, 1.4), MAT.terra, g, lato * 12, 0.3, 2.2, 0, false); fiori(g, lato * 12, 2.2, 6, 1.2, MAT.fioriRossi); }
  },
  // 3 · MERCEDES: edificio curvo e avvolgente in acciaio spazzolato e vetro scuro, fasce LED verde acqua
  mercedes(g, l) {
    const a = l.w / 2, b = 11, cz = -b - 0.3, F0 = 0, F1 = Math.PI * 2;
    const y1 = f => 4.3 + 1.3 * Math.sin(f + 0.9), y2 = f => y1(f) + 2.4 + 0.5 * Math.sin(2 * f + 0.3);
    fascia(g, a, b, cz, F0, F1, 0, 0.7, MAT.acciaio, 96, 3);
    fascia(g, a - 0.3, b - 0.3, cz, F0, F1, 0.7, y1, MAT.vetroScuro, 96, 3).renderOrder = 2;
    fascia(g, a + 0.25, b + 0.25, cz, F0, F1, y1, y2, MAT.acciaio, 128, 3);
    fascia(g, a - 0.2, b - 0.2, cz, F0, F1, y2, 9.6, MAT.vetroScuro, 96, 3).renderOrder = 2;
    fascia(g, a + 0.4, b + 0.4, cz, F0, F1, 9.6, 11.6, MAT.acciaio, 128, 3);
    discoEll(g, a + 0.4, b + 0.4, cz, 11.6, 0.2, MAT.acciaio);
    const teal = 0x2ee6c0;
    ledEllisse(g, a + 0.3, b + 0.3, cz, F0, F1, f => y1(f) + 0.02, teal);
    ledEllisse(g, a + 0.3, b + 0.3, cz, F0, F1, f => y2(f) - 0.02, teal);
    ledEllisse(g, a + 0.45, b + 0.45, cz, F0, F1, 9.62, teal, 0.05);
    // ingresso vetrato al centro, davanti
    vetrata(g, 9, 4.2, 0, 0.05, 0.05, 1.5, MAT.vetro, MAT.telaio, 3.0);
    const yc = y1(Math.PI / 2), yc2 = y2(Math.PI / 2);
    insegna(g, 'MERCEDES', 10, 1.5, 0, (yc + yc2) / 2, 0.32, { colore: '#f2f4f6', font: '500 #px "Barlow"', spaz: 22, luce: 0xffffff, eiGiorno: 0.2 });
    // interno: pavimento nero lucido, parete curva scura con luci verde acqua
    const pav = pavM(0x15181b, 0.1);
    interno(discoEll(g, a - 0.5, b - 0.5, cz, 0.03, 0.02, pav));
    const muro = matInterno({ map: tela(1024, 256, (gg, W, H) => { gg.fillStyle = '#2b3035'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#2ee6c0'; for (let i = 0; i < 8; i++) gg.fillRect(i * W / 8, H * 0.2, W / 8 * 0.6, 3); gg.fillStyle = '#e8eaec'; for (let i = 0; i < 8; i++) gg.fillRect(i * W / 8 + W / 32, H * 0.35, W / 8 * 0.45, H * 0.3); }), ei: 0.5 });
    muro.side = THREE.BackSide; muro.map.wrapS = THREE.RepeatWrapping; muro.map.repeat.set(3, 1);
    const cm = cil(a - 2.5, a - 2.5, 9.4, muro, g, 0, 4.8, cz, 48); cm.scale.set(1, 1, (b - 2.5) / (a - 2.5)); interno(cm);
    const sof = interno(discoEll(g, a - 0.6, b - 0.6, cz, 9.5, 0.05, matInterno({ color: 0xf4f6f8, ei: 0.8 })));
    GIA_ALLESTITO.add('mercedes'); [-6.5, 6.5].forEach((x, i) => pedanaVera(g, x, 0, -4.6, 2.5, Math.PI / 2 + (i % 2 ? -0.5 : 0.5), autoDaCatalogo(CATALOGO.mercedes, i)));
    binariFaretti(g, 0, 9.4, -2.5, 20, 2);
    for (const lato of [-1, 1]) { box(6, 0.6, 1.2, MAT.siepe, g, lato * 12, 0.3, 1.8); }
    { const ff = fondoConFoto((gg, W, H) => { gg.fillStyle = '#2b3035'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#2ee6c0'; gg.fillRect(0, H * 0.86, W, 4); }, CATALOGO.mercedes, false); const tx = tela(2048, 640, (gg, W, H) => ff.disegna(gg, W, H, null)); ff.carica(tx); interno(mesh(new THREE.PlaneGeometry(16, 5), matInterno({ map: tx, ei: 0.8 }), g, 0, 4.2, cz - (b - 2.5) + 0.8, 0, false)); }
    l.ostacolo = { hw: a, hd: b, cz };
  },
  // 4 · McLAREN: basso, pianta curva, vetrata curva a tutta altezza sul laghetto, copertura bianca sottile, ingresso su passerella
  mclaren(g, l) {
    const a = l.w / 2, b = 10, cz = -b, papaya = 0xff8000;
    fascia(g, a, b, cz, 0, Math.PI * 2, 0, 0.45, MAT.biancoLiscio, 96);
    fascia(g, a, b, cz, 0, Math.PI * 2, 0.45, 6.0, MAT.vetro, 96).renderOrder = 2;
    for (let i = 0; i < 48; i++) { const f = i / 48 * Math.PI * 2; box(0.1, 5.6, 0.1, MAT.telaio, g, a * Math.cos(f), 3.2, cz + b * Math.sin(f), 0, false); }
    discoEll(g, a + 2.2, b + 2.2, cz, 6.35, 0.7, MAT.biancoLiscio);   // copertura sporgente
    const bordo = fascia(g, a + 2.25, b + 2.25, cz, 0, Math.PI * 2, 6.0, 6.7, MAT.biancoLiscio, 96);
    // ingresso: pensilina papaya, insegna scura
    box(7, 0.25, 2.4, M({ color: papaya, roughness: 0.4 }), g, 0, 4.2, 1.0);
    box(8.6, 1.4, 0.6, M({ color: 0x3a3d42, roughness: 0.4 }), g, 0, 5.15, 0.6);
    insegna(g, 'McLAREN', 7.6, 1.05, 0, 5.15, 0.92, { colore: '#ffffff', font: 'italic 800 #px "Barlow"', spaz: 4 });
    box(8.6, 0.12, 0.62, M({ color: papaya, emissive: papaya, emissiveIntensity: 0.4 }), g, 0, 4.42, 0.6, 0, false);
    const porta = cil(1.6, 1.6, 4, MAT.vetro, g, 0, 2.1, 0.5, 24); porta.castShadow = false;
    // interno: pavimento bianco, parete bianca con fascia papaya, monoposto arancioni e bianco-rosse
    const pav = pavM(0xf2f2f0, 0.25); interno(discoEll(g, a - 0.4, b - 0.4, cz, 0.47, 0.02, pav));
    const muro = matInterno({ map: tela(1024, 256, (gg, W, H) => { gg.fillStyle = '#f4f4f2'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#ff8000'; gg.fillRect(0, H * 0.72, W, H * 0.05); gg.fillStyle = '#d9d9d6'; for (let i = 0; i < 6; i++) gg.fillRect(W * (0.03 + i * 0.165), H * 0.18, W * 0.13, H * 0.4); }), ei: 0.5 });
    muro.side = THREE.BackSide; muro.map.repeat.set(3, 1);
    const cm = cil(a - 5, a - 5, 5.6, muro, g, 0, 3.2, cz, 48); cm.scale.set(1, 1, (b - 4) / (a - 5)); interno(cm);
    interno(discoEll(g, a - 0.3, b - 0.3, cz, 6.0, 0.05, matInterno({ color: 0xffffff, ei: 0.85 })));
    GIA_ALLESTITO.add('mclaren'); [-7, 7].forEach((x, i) => pedanaVera(g, x, 0.45, -3.8, 2.5, Math.PI / 2 + (i % 2 ? -0.4 : 0.4), autoDaCatalogo(CATALOGO.mclaren, i)));
    // foto d'archivio sulla parete curva di fondo (tre cornici luminose)
    { const ff = fondoConFoto((gg, W, H) => { gg.fillStyle = '#f4f4f2'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#ff8000'; gg.fillRect(0, H * 0.86, W, H * 0.05); }, CATALOGO.mclaren); const tx = tela(2048, 640, (gg, W, H) => ff.disegna(gg, W, H, null)); ff.carica(tx); interno(mesh(new THREE.PlaneGeometry(16, 5), matInterno({ map: tx, ei: 0.7 }), g, 0, 3.2, cz - (b - 4) + 0.6, 0, false)); }
    // passerella sul lago (il lago è quello unico della piazza, che passa sotto la pista)
    // passerella sul lago: sale dolcemente fino al marciapiede del ponte della pista (niente acqua in mezzo)
    const Lp = l.davanti + 1.4, k = g.scale.x, y0 = 0.3, y1 = (PONTE_ANELLO.H + 0.14 - g.position.y) / k, dy = y1 - y0, Lr = Math.hypot(Lp, dy);
    const rp = new THREE.Group(); rp.position.set(0, y0, 0); rp.rotation.x = -Math.atan2(dy, Lp); g.add(rp);
    box(4.2, 0.3, Lr, MAT.pietra, rp, 0, -0.15, Lr / 2);
    for (const lato of [-1, 1]) { const v = box(0.05, 1.0, Lr, MAT.vetro, rp, lato * 2.05, 0.5, Lr / 2, 0, false); v.castShadow = false; box(0.06, 0.06, Lr, MAT.acciaio, rp, lato * 2.05, 1.01, Lr / 2, 0, false); box(0.1, 0.05, Lr, M({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0.5 }), rp, lato * 1.9, 0.02, Lr / 2, 0, false); ostBox(g, lato * 2.05, Lp / 2 - 0.7, 0.06, Lp / 2 - 0.7); }
    for (let z = 3; z < Lp - 1; z += 5) cil(0.18, 0.18, 7, MAT.acciaio, g, 0, y0 + dy * z / Lp - 3.6, z, 8);
    PONTI.push(Object.assign({ L: Lp * k, W: 4.0 * k, H: 0, rampa: [y0 * k + g.position.y, y1 * k + g.position.y], gobba: false, rot: g.rotation.y }, xz(g, 0, Lp / 2)));
    VARCO_MCLAREN = { x: l.x, z: l.z, nx: l.n.x, nz: l.n.y };
    l.ostacolo = { hw: a + 0.3, hd: b + 0.3, cz };
    l.lago = true;
  },
  // 5 · WILLIAMS: fabbrica inglese chiara, tetto a shed con lucernari, fascia blu, portone blu
  williams(g, l) {
    const w = l.w, h = 7.6, d = l.prof, blu = M({ color: 0x1b3a8c, roughness: 0.45, emissive: 0x0d1f5c, emissiveIntensity: 0.35 });
    const MB = M({ map: ripeti(T.mattoniBianchi, 1, 1), roughness: 0.8 }); MB.userData.tile = 2.4;
    muroForato(g, w, h, [{ x: -9.5, y: 0.5, w: 8.6, h: 4.2 }, { x: -1.5, y: 0, w: 6.6, h: 4.6 }, { x: 7.6, y: 0, w: 6.2, h: 4.6 }], MB, 0.5);
    box(w, h, d - 0.5, MB, g, 0, h / 2, -0.5 - (d - 0.5) / 2);
    box(w + 0.1, 1.3, 0.2, blu, g, 0, 5.6, 0.08);                         // fascia blu
    box(13, 2.0, 0.4, blu, g, -1.5, 5.6, 0.2);
    insegna(g, 'WILLIAMS', 11, 1.4, -1.5, 5.6, 0.42, { colore: '#ffffff', font: '600 #px "Barlow"', spaz: 16 });
    for (const lato of [-1, 1]) box(0.2, 1.3, d, blu, g, lato * (w / 2 + 0.05), 5.6, -d / 2);
    vetrata(g, 8.6, 4.2, -9.5, 0.5, -0.25, 1.45, MAT.vetro, MAT.telaio, 2.4);
    vetrata(g, 6.6, 4.6, -1.5, 0, -0.25, 1.65, MAT.vetro, MAT.telaio, 3.6);
    // portone a serranda blu con finestrella
    const ser = M({ map: tela(256, 256, (gg, W, H) => { gg.fillStyle = '#18306e'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#10235a'; for (let i = 0; i < 24; i++) gg.fillRect(0, i * H / 24, W, 2); gg.fillStyle = '#6f8db0'; for (let i = 0; i < 4; i++) gg.fillRect(W * 0.08 + i * W * 0.23, H * 0.4, W * 0.18, H * 0.1); }), roughness: 0.5, metalness: 0.3 });
    piano(6.2, 4.6, ser, g, 7.6, 2.3, -0.3);
    // sottotetto anteriore vetrato (due timpani) e shed lungo la profondità
    const vt = MAT.vetro;
    for (const [x, ww] of [[-8.0, 11], [3.5, 11]]) {
      box(ww, 2.6, 0.3, MB, g, x, h + 1.3, -1.0);
      vetrata(g, ww - 1.2, 2.2, x, h + 0.25, -0.82, 1.2);
      prisma(g, ww + 0.6, 1.4, 4.0, M({ color: 0x8b9096, roughness: 0.5, metalness: 0.5 }), x, h + 2.6, -0.6);
    }
    const lamiera = M({ color: 0x7c8187, roughness: 0.45, metalness: 0.6 });
    for (let k = 0; k < Math.floor((d - 5) / 3.2); k++) {
      const z = -5 - k * 3.2;
      box(w - 0.4, 1.6, 0.12, vt, g, 0, h + 0.8, z, 0, false).castShadow = false;
      const f = box(w - 0.2, 0.14, 3.4, lamiera, g, 0, h + 0.85, z - 1.6); f.rotation.x = -0.46;
    }
    for (const x of [-12.5, 3.2]) applique(g, x, 6.6, 0.1);
    topiaria(g, -5.3, 1.0, false); topiaria(g, 2.3, 1.0, false);
    // finestre sul fianco
    for (const lato of [-1, 1]) for (let k = 0; k < 5; k++) vetrataFianco(g, lato * (w / 2 + 0.02), -4 - k * 4, 2.6, 3.4, 1.4, lato);
    stanza(g, { x: -5, w: 19, h: 4.6, z: -0.6, prof: 5, pav: pavM(0xc9cbcd, 0.35), fondo: (gg, W, H) => { gg.fillStyle = '#f2f2f0'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#14275e'; gg.fillRect(0, H * 0.06, W, H * 0.1); gg.fillStyle = '#ffffff'; gg.font = `600 ${H * 0.08}px "Barlow"`; gg.textAlign = 'center'; gg.fillText('WILLIAMS', W / 2, H * 0.14); gg.strokeStyle = '#ffffff'; gg.lineWidth = 6; for (let i = 0; i < 6; i++) { gg.beginPath(); gg.moveTo(i * W / 6, H * 0.18); gg.lineTo(i * W / 6 + W / 12, 0); gg.lineTo(i * W / 6 + W / 6, H * 0.18); gg.stroke(); } }, auto: [{ c1: 0x14275e, c2: 0xffffff, c3: 0x14275e }, { c1: 0xffffff, c2: 0x14275e, c3: 0xffd200 }, { c1: 0x1f5fd0, c2: 0xffffff, c3: 0x1f5fd0 }] });
  },
  // 6 · LOTUS: hangar ad arco verde e nero, fascia gialla, scritta oro, portone vetrato, pezzo di pista davanti
  lotus(g, l) {
    const A = 15, H = 12.5, d = l.prof, verde = M({ color: 0x0f4a2c, map: ripeti(T.lamiera, 1, 1), roughness: 0.45, metalness: 0.35 }), nero = M({ color: 0x141414, map: ripeti(T.lamiera, 1, 1), roughness: 0.4, metalness: 0.4 });
    verde.userData.tile = 3; nero.userData.tile = 3;
    const giallo = M({ color: 0xf2d000, roughness: 0.5 }), oro = M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 });
    volta(g, A, H, -0.4, -d / 2, verde); volta(g, A, H, -d / 2, -d, nero);
    // fascia gialla bassa sul verde, oro sul nero
    voltaFascia(g, A + 0.03, H + 0.03, -0.4, -d / 2, 0.15, 0.42, giallo); voltaFascia(g, A + 0.03, H + 0.03, -d / 2, -d, 0.15, 0.42, oro);
    // lucernari sulla volta
    for (let k = 0; k < 4; k++) { const z = -4 - k * 5.5; voltaFascia(g, A + 0.05, H + 0.05, z, z - 3.2, 1.25, 1.55, MAT.vetroScuro); }
    // facciata: metà sinistra verde, metà destra nera, con portone
    const fr = (lato, mat) => { const s2 = new THREE.Shape(); s2.moveTo(0, H); for (let i = 1; i <= 24; i++) { const t = Math.PI / 2 * i / 24; s2.lineTo(lato * A * Math.sin(t), H * Math.cos(t)); } s2.lineTo(lato * 9.0, 0); s2.lineTo(lato * 9.0, 7.2); s2.lineTo(0, 7.2); s2.closePath(); const geo = new THREE.ExtrudeGeometry(s2, { depth: 0.4, bevelEnabled: false }); geo.translate(0, 0, -0.75); return mesh(geo, mat, g, 0, 0, 0, 0, true); };
    fr(-1, verde); fr(1, nero);
    box(0.9, H - 7.4, 0.1, giallo, g, 0, 7.2 + (H - 7.2) / 2 - 0.1, -0.3, 0, false);     // fascia gialla verticale
    insegna(g, 'LOTUS', 12, 2.8, 0, 9.0, -0.25, { colore: '#d8b65a', font: '700 #px "Source Serif 4"', spaz: 14, contorno: '#6b5320', metallo: 0.6 });
    vetrata(g, 18, 7.2, 0, 0, -0.5, 1.8, MAT.vetro, MAT.telaio, 4.8);
    // arco reticolare d'acciaio sul bordo
    for (const rr2 of [0, 0.9]) { const t = mesh(new THREE.TorusGeometry(1, 0.016, 5, 48, Math.PI), MAT.acciaio, g, 0, 0, 0.35 - rr2 * 0.4, 0, false); t.scale.set(A + 0.6 - rr2, H + 0.6 - rr2, 12); }
    for (let i = 1; i < 24; i++) { const f = Math.PI * i / 24, f2 = Math.PI * (i + 0.5) / 24; const p1 = [(A + 0.6) * Math.cos(f), (H + 0.6) * Math.sin(f)], p2 = [(A - 0.3) * Math.cos(f2), (H - 0.3) * Math.sin(f2)]; const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]); const m = box(0.09, L, 0.09, MAT.acciaio, g, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, 0.15, 0, false); m.rotation.z = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) - Math.PI / 2; }
    for (const lato of [-1, 1]) { applique(g, lato * 10.2, 3.5, -0.3); box(2.4, 0.7, 1.2, MAT.siepe, g, lato * 11.5, 0.35, 0.8); }
    // interno: hangar, pavimento grigio, travi, monoposto verdi e nero-oro
    stanza(g, { w: 17.6, h: 7, z: -0.7, prof: 8, pav: pavM(0x7d8084, 0.25), fondo: (gg, W, H2) => { gg.fillStyle = '#e8e6df'; gg.fillRect(0, 0, W, H2); gg.fillStyle = '#0f4a2c'; gg.fillRect(0, 0, W / 2, H2 * 0.25); gg.fillStyle = '#141414'; gg.fillRect(W / 2, 0, W / 2, H2 * 0.25); gg.fillStyle = '#f2d000'; gg.fillRect(0, H2 * 0.25, W / 2, H2 * 0.03); gg.fillStyle = '#c9a44a'; gg.fillRect(W / 2, H2 * 0.25, W / 2, H2 * 0.03); }, auto: [{ c1: 0x0f5a2c, c2: 0xf2d000, c3: 0x0f5a2c, epoca: 'anni60' }, { c1: 0x141414, c2: 0xc9a44a, c3: 0x141414 }, { c1: 0x0f5a2c, c2: 0xf2d000, c3: 0xf2d000, epoca: 'anni70' }] });
    l.ostacolo = { hw: A + 0.5, hd: d / 2, cz: -d / 2 };
    l.pista = true;
  },
  // 7 · RED BULL: grande cupola ovale di vetro e acciaio, ingresso blu con scritta rossa, bandiere
  redbull(g, l) {
    const a = l.w / 2, b = 12.5, H = 12, cz = -b - 1.2, navy = M({ color: 0x1b2a52, roughness: 0.45, metalness: 0.3 });
    const griglia = tela(1024, 512, (gg, W, Hh) => { gg.clearRect(0, 0, W, Hh); gg.strokeStyle = 'rgba(70,78,90,1)'; gg.lineWidth = 5; for (let i = 0; i <= 32; i++) { gg.beginPath(); gg.moveTo(i * W / 32, 0); gg.lineTo(i * W / 32, Hh); gg.stroke(); } for (let j = 0; j <= 12; j++) { gg.beginPath(); gg.moveTo(0, j * Hh / 12); gg.lineTo(W, j * Hh / 12); gg.stroke(); } });
    const cupV = new THREE.MeshStandardMaterial({ color: 0x9bb6cf, roughness: 0.05, metalness: 0.85, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide });
    const cup = mesh(new THREE.SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), cupV, g, 0, 0, cz, 0, false); cup.scale.set(a, H, b); cup.renderOrder = 3; cup.castShadow = false;
    const ret = new THREE.MeshStandardMaterial({ map: griglia, transparent: true, alphaTest: 0.4, roughness: 0.4, metalness: 0.8, color: 0x5a6270, side: THREE.DoubleSide });
    const cupR = mesh(new THREE.SphereGeometry(1.004, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), ret, g, 0, 0, cz, 0, true); cupR.scale.set(a, H, b);
    fascia(g, a, b, cz, 0, Math.PI * 2, 0, 0.5, MAT.acciaio, 96);
    // interno: luci rosse e blu, pavimento chiaro, monoposto blu scuro
    interno(discoEll(g, a - 0.6, b - 0.6, cz, 0.52, 0.02, pavM(0x3a3e48, 0.15)));
    for (const [x, c] of [[-10, 0xd8141c], [0, 0x1e5bd8], [10, 0xf2c200]]) { const m = interno(discoEll(g, 4.5, 4.5, cz + 2, 0.55, 0.01, matInterno({ color: c, ei: 0.9 }))); m.position.x = x; }
    for (const lato of [-1, 1]) { const p = interno(mesh(new THREE.PlaneGeometry(12, 6), matInterno({ color: lato < 0 ? 0xd8141c : 0x1e5bd8, ei: 1.0 }), g, lato * 9, 5, cz - 3, 0, false)); }
    [[-8, -5.5], [0, -4], [8, -5.5], [-4, -12], [4, -12]].forEach(([x, z], i) => { const v = vettura({ c1: 0x1b2a52, c2: 0xd8141c, c3: 0xf2c200 }); v.position.set(x, 0.75, z); v.rotation.y = Math.PI / 2 + (i % 2 ? -0.6 : 0.6); g.add(v); interno(cil(2.4, 2.5, 0.22, MAT.pedana, g, x, 0.64, z, 32)); v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } }); });
    // ingresso: portale blu curvo con scritta rossa luminosa
    fascia(g, 9.5, 2.6, 0.2, Math.PI * 0.05, Math.PI * 0.95, 5.2, 7.2, navy, 32);
    discoEll(g, 9.5, 2.6, 0.2, 7.25, 0.1, navy).scale.set(9.5, 1, 2.6);
    insegna(g, 'RED BULL', 13, 1.6, 0, 6.25, 2.9, { colore: '#ff2a2a', font: '800 #px "Barlow"', spaz: 6, luce: 0xff2020, eiGiorno: 0.7 });
    ledEllisse(g, 9.55, 2.65, 0.2, Math.PI * 0.05, Math.PI * 0.95, 5.25, 0xff2020, 0.05);
    for (const lato of [-1, 1]) box(1.0, 5.2, 1.4, navy, g, lato * 6.0, 2.6, 2.2);
    vetrata(g, 11, 5.0, 0, 0.05, 1.5, 1.8, MAT.vetro, MAT.telaio, 3.6);
    // bandiere blu con strisce gialla e rossa
    const band = tela(256, 512, (gg, W, Hh) => { gg.fillStyle = '#1b2a52'; gg.fillRect(0, 0, W, Hh); gg.save(); gg.translate(W / 2, Hh * 0.55); gg.rotate(-0.5); gg.fillStyle = '#f2c200'; gg.fillRect(-W, -30, W * 2, 26); gg.fillStyle = '#d8141c'; gg.fillRect(-W, 0, W * 2, 40); gg.restore(); });
    const mb = new THREE.MeshStandardMaterial({ map: band, roughness: 0.8, side: THREE.DoubleSide });
    for (const x of [-15, -11, 11, 15]) { cil(0.07, 0.09, 8, MAT.acciaio, g, x, 4, 4.5, 8); const f = mesh(new THREE.PlaneGeometry(1.4, 3.6), mb, g, x + 0.75, 5.8, 4.5, 0, true); }
    for (let i = 0; i < 6; i++) cil(0.15, 0.15, 0.9, MAT.acciaio, g, -6.25 + i * 2.5, 0.45, 5.2, 12);
    l.ostacolo = { hw: a, hd: b, cz };
  },
  // 8 · RENAULT: showroom su due livelli in pietra chiara con grande cornice gialla e vetrina, su un piccolo boulevard
  renault(g, l) {
    const w = l.w, h = 11, d = l.prof, giallo = M({ color: 0xf6c90e, roughness: 0.45 });
    const calc = M({ map: ripeti(T.calcare, 1, 1), roughness: 0.75 }); calc.userData.tile = 4;
    box(w, h, d - 0.8, calc, g, 0, h / 2, -0.8 - (d - 0.8) / 2);
    for (const lato of [-1, 1]) box(3.2, h + 0.4, 1.0, calc, g, lato * (w / 2 - 1.6), (h + 0.4) / 2, -0.3);
    box(w - 6.4, 2.4, 1.0, giallo, g, 0, h - 1.2, 0.0);                     // fascia alta gialla
    for (const lato of [-1, 1]) box(1.0, h - 2.4, 1.0, giallo, g, lato * (w / 2 - 3.7), (h - 2.4) / 2, 0.0);
    insegna(g, 'RENAULT', 12, 1.7, 0, h - 1.2, 0.52, { colore: '#151515', font: '800 #px "Barlow"', spaz: 10 });
    vetrata(g, w - 8.4, h - 2.4, 0, 0, -0.3, 1.9, MAT.vetro, MAT.telaio, 4.9);
    box(w - 8.4, 0.5, 3.2, MAT.biancoLiscio, g, 0, 4.85, -2.3, 0, false);   // soppalco
    box(w - 8.4, 1.0, 0.04, MAT.vetro, g, 0, 5.6, -0.8, 0, false).castShadow = false;
    // interno su due livelli
    stanza(g, { w: w - 8.6, h: 8.4, z: -0.35, prof: 6, pav: pavM(0xdedbd4, 0.2), fondo: (gg, W, H) => { gg.fillStyle = '#f3f1ec'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#f6c90e'; gg.fillRect(W * 0.02, H * 0.1, W * 0.12, H * 0.8); gg.fillRect(W * 0.86, H * 0.1, W * 0.12, H * 0.8); gg.fillStyle = '#151515'; gg.fillRect(0, H * 0.48, W, H * 0.02); }, auto: [{ c1: 0xf6c90e, c2: 0x151515, c3: 0xf6c90e, epoca: 'anni80' }, { c1: 0x1e4fc0, c2: 0xf6c90e, c3: 0x1e4fc0 }] });
    for (const [x, c] of [[-4.5, 0xf6c90e], [4.5, 0xf6c90e]]) { const v = vettura({ c1: c, c2: 0x151515, c3: 0xffffff }); v.position.set(x, 5.12, -2.6); v.rotation.y = Math.PI / 2 + (x < 0 ? 0.3 : -0.3); v.scale.setScalar(0.9); g.add(v); v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } }); }
    { const sc = box(1.6, 0.2, 7, MAT.telaio, g, 5.5, 2.5, -4.5, 0, false); sc.rotation.x = 0.68; }
    // fianchi: finestre verticali e stendardi gialli con bandiera a scacchi
    const sten = tela(256, 512, (gg, W, H) => { gg.fillStyle = '#f6c90e'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#151515'; gg.fillRect(W * 0.1, H * 0.06, W * 0.8, H * 0.6); gg.fillStyle = '#f6c90e'; gg.font = `800 ${W * 0.16}px "Barlow"`; gg.textAlign = 'center'; gg.fillText('RENAULT', W / 2, H * 0.4); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { gg.fillStyle = (i + j) % 2 ? '#fff' : '#151515'; gg.fillRect(W * 0.3 + i * W * 0.1, H * 0.74 + j * W * 0.1, W * 0.1, W * 0.1); } });
    const ms = new THREE.MeshStandardMaterial({ map: sten, roughness: 0.7 });
    for (const lato of [-1, 1]) for (let k = 0; k < 3; k++) { vetrataFianco(g, lato * (w / 2 + 0.02), -4 - k * 5.2, 1.2, 8.5, 2.0, lato); const m = mesh(new THREE.PlaneGeometry(1.6, 3.2), ms, g, lato * (w / 2 + 0.05), 6.5, -6.6 - k * 5.2, lato * Math.PI / 2, false); }
    for (const lato of [-1, 1]) { box(1.1, 1.0, 1.1, MAT.nero, g, lato * (w / 2 - 4.6), 0.5, 1.4); mesh(new THREE.IcosahedronGeometry(0.75, 1), MAT.cespuglio, g, lato * (w / 2 - 4.6), 1.65, 1.4); }
    for (let i = 0; i < 8; i++) cil(0.09, 0.11, 0.9, MAT.ghisa, g, -10.5 + i * 3, 0.45, 2.8, 8);
    l.boulevard = true;
  },
  // 9 · BRABHAM: officina inglese in mattoni rossi, portoni in legno verde, finestre ad arco, fascia bianco-blu, insegna d'epoca
  brabham(g, l) {
    const w = l.w, h = 6.4, hc = 9.6, d = l.prof;
    const MR = M({ map: ripeti(T.mattoni, 1, 1), roughness: 0.85 }); MR.userData.tile = 2.4;
    const verdeP = M({ color: 0x1f4a33, roughness: 0.6 });
    const fronte = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, hc], [-w / 2, h]];
    const porta = { x: 0, y: 0, w: 7.0, h: 6.0, arco: true }, fin = [{ x: -8.6, y: 1.2, w: 4.6, h: 4.6, arco: true }, { x: 8.6, y: 1.2, w: 4.6, h: 4.6, arco: true }];
    muroForato(g, w, h, [porta, ...fin], MR, 0.6, 0, 0, fronte);
    for (const lato of [-1, 1]) {
      const gg = new THREE.Group(); gg.position.set(lato * w / 2, 0, -d / 2); gg.rotation.y = lato * Math.PI / 2; g.add(gg);
      const buchi = [0, 1, 2, 3].map(k => ({ x: -d / 2 + 4 + k * 6, y: 1.2, w: 3.4, h: 4.2, arco: true }));
      muroForato(gg, d, h, buchi, MR, 0.5);
      for (const b of buchi) grigliaArco(gg, b, -0.25);
    }
    muroForato(g, w, h, [], MR, 0.5, 0, -d + 0.5, fronte);
    for (const b of fin) grigliaArco(g, b, -0.3);
    // fascia bianco-blu (interrotta dalle aperture)
    const fasciaBB = tela(512, 64, (gg, W, H) => { gg.fillStyle = '#f2f0ea'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#1b2f73'; gg.fillRect(0, H * 0.33, W, H * 0.34); });
    const mfb = new THREE.MeshStandardMaterial({ map: fasciaBB, roughness: 0.6 });
    for (const [x0, x1] of [[-w / 2, -10.9], [-6.3, -3.5], [3.5, 6.3], [10.9, w / 2]]) piano(x1 - x0, 0.9, mfb, g, (x0 + x1) / 2, 3.4, 0.02);
    for (const lato of [-1, 1]) { const p = piano(d, 0.9, mfb, g, lato * (w / 2 + 0.02), 3.4, -d / 2); p.rotation.y = lato * Math.PI / 2; }
    // portoni verdi aperti
    for (const lato of [-1, 1]) { const pp = box(3.5, 6.0 - 1.5, 0.18, verdeP, g, lato * (3.5 + 1.6), 2.25, 1.5); pp.rotation.y = lato * -1.2; }
    // insegna d'epoca
    box(10.5, 1.8, 0.25, M({ color: 0x2b2b2b, roughness: 0.6 }), g, 0, 7.35, 0.18);
    quadro(g, 10.1, 1.45, 0, 7.35, 0.32, (gg, W, H) => { gg.fillStyle = '#ece7da'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#1b2f73'; gg.font = `italic 800 ${H * 0.72}px "Barlow"`; gg.textAlign = 'center'; gg.textBaseline = 'middle'; gg.fillText('BRABHAM', W / 2, H * 0.55); }, { px: 256 });
    for (const x of [-4.5, 4.5]) applique(g, x, 6.0, 0.1);
    applique(g, 0, 8.9, 0.1);
    // tetto con lucernari
    const tet = M({ color: 0x4a5058, roughness: 0.5, metalness: 0.5 });
    tettoCapanna(g, w, hc - h, -0.2 + 0.4, -d - 0.2, tet, 0.5, h);
    for (let k = 0; k < 4; k++) for (const lato of [-1, 1]) { const m = box(2.6, 0.15, 3.0, MAT.vetroScuro, g, lato * 4.6, h + (hc - h) * 0.55, -5 - k * 6, 0, false); m.rotation.z = -lato * Math.atan2(hc - h, w / 2); }
    topiaria(g, -5.0, 1.2); topiaria(g, 5.0, 1.2);
    stanza(g, { w: 6.6, h: 5.8, z: -0.7, prof: 9, pav: pavM(0x8a8278, 0.4), soffitto: 0xfff2de, fondo: (gg, W, H) => { gg.fillStyle = '#a5523a'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#e8dfcc'; gg.fillRect(W * 0.2, H * 0.3, W * 0.6, H * 0.35); gg.fillStyle = '#1b2f73'; gg.font = `italic 800 ${H * 0.12}px "Barlow"`; gg.textAlign = 'center'; gg.fillText('BRABHAM', W / 2, H * 0.52); }, auto: [{ c1: 0x1f5a33, c2: 0xd9b54a, c3: 0x1f5a33, epoca: 'anni60' }] });
    for (const b of fin) stanza(g, { x: b.x, w: 4.6, h: 5.8, z: -0.65, prof: 4, pav: pavM(0x8a8278, 0.4), soffitto: 0xfff2de, fondo: (gg, W, H) => { gg.fillStyle = '#b0634a'; gg.fillRect(0, 0, W, H); }, auto: [{ c1: b.x < 0 ? 0xffffff : 0x1f5a33, c2: 0x1b2f73, c3: 0xffffff, s: 0.75 }] });
  },
  // 10 · TYRRELL: deposito di legname in legno scuro con travi a vista, porte da fienile blu, cataste di tronchi
  tyrrell(g, l) {
    const w = l.w, h = 5.4, hc = 8.0, d = l.prof;
    const ML = M({ map: ripeti(T.legno, 1, 1), roughness: 0.85 }); ML.userData.tile = 3;
    const trave = M({ color: 0x8a6240, roughness: 0.8 }), blu = M({ color: 0x24427e, roughness: 0.6 });
    const fronte = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, hc], [-w / 2, h]];
    muroForato(g, w, h, [{ x: 0, y: 0, w: 5.8, h: 4.6 }, { x: -6.6, y: 1.3, w: 2.8, h: 2.6 }, { x: 6.6, y: 1.3, w: 2.8, h: 2.6 }], ML, 0.4, 0, 0, fronte);
    box(w, h, d - 0.4, ML, g, 0, h / 2, -0.4 - (d - 0.4) / 2);
    muroForato(g, w, h, [], ML, 0.4, 0, -d + 0.4, fronte);
    // travi a vista
    for (const x of [-w / 2 + 0.2, -3.3, 3.3, w / 2 - 0.2]) box(0.4, h, 0.3, trave, g, x, h / 2, 0.12);
    box(w, 0.35, 0.3, trave, g, 0, h - 0.1, 0.14);
    for (const lato of [-1, 1]) { const t = box(Math.hypot(w / 2, hc - h), 0.35, 0.3, trave, g, lato * w / 4, h + (hc - h) / 2, 0.16); t.rotation.z = -lato * Math.atan2(hc - h, w / 2); const c = box(0.25, Math.hypot(w / 4, hc - h) * 0.9, 0.25, trave, g, lato * w / 4, h + 0.9, 0.16); c.rotation.z = lato * 0.9; }
    box(8.0, 1.3, 0.25, blu, g, 0, 5.3, 0.3);
    insegna(g, 'TYRRELL', 7.2, 1.0, 0, 5.3, 0.44, { colore: '#ffffff', font: 'italic 800 #px "Barlow"', spaz: 4 });
    // porte da fienile blu, aperte
    const porta = tela(256, 384, (gg, W, H) => { gg.fillStyle = '#24427e'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#1c3568'; for (let i = 0; i < 8; i++) gg.fillRect(i * W / 8, 0, 3, H); gg.strokeStyle = '#2d4f92'; gg.lineWidth = 22; gg.strokeRect(11, 11, W - 22, H - 22); gg.beginPath(); gg.moveTo(11, 11); gg.lineTo(W - 11, H - 11); gg.moveTo(W - 11, 11); gg.lineTo(11, H - 11); gg.stroke(); });
    const mp = new THREE.MeshStandardMaterial({ map: porta, roughness: 0.6 });
    for (const lato of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(2.9, 4.6, 0.15), mp, g, lato * (2.9 + 1.45), 2.3, 0.3); p.rotation.y = lato * -0.25; }
    for (const x of [-6.6, 6.6]) { vetrata(g, 2.8, 2.6, x, 1.3, -0.2, 0.7, MAT.vetro, MAT.ghisa, 1.3); }
    for (const x of [-4.2, 4.2]) applique(g, x, 6.2, 0.2);
    // tetto con lanternino
    const tet = M({ color: 0x3e434a, roughness: 0.5, metalness: 0.5 });
    tettoCapanna(g, w, hc - h, 0.4, -d - 0.3, tet, 0.6, h);
    box(4, 1.3, d - 4, ML, g, 0, hc + 0.3, -d / 2);
    for (const lato of [-1, 1]) { const v = box(0.05, 0.8, d - 5, MAT.vetroScuro, g, lato * 2.02, hc + 0.35, -d / 2, 0, false); }
    tettoCapanna(g, 4, 0.8, -1.5, -d + 1.5, tet, 0.3, hc + 0.9);
    // cataste di tronchi e botti con ortensie
    catasta(g, -w / 2 - 3.2, -3, 3); catasta(g, w / 2 + 2.6, -8, 2);
    for (const x of [-4.2, 4.2]) { cil(0.55, 0.48, 0.9, M({ color: 0x7a5032, roughness: 0.8 }), g, x, 0.45, 1.6, 14); ortensia(g, x, 1.0, 1.6, 0.6); }
    stanza(g, { w: 5.6, h: 4.5, z: -0.45, prof: 9, pav: pavM(0x9a6a40, 0.5, ripeti(T.legno, 2, 3)), soffitto: 0xffe8c8, fondo: (gg, W, H) => { gg.fillStyle = '#6b4a30'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#24427e'; gg.fillRect(W * 0.15, H * 0.25, W * 0.7, H * 0.25); gg.fillStyle = '#fff'; gg.font = `italic 800 ${H * 0.16}px "Barlow"`; gg.textAlign = 'center'; gg.fillText('Tyrrell', W / 2, H * 0.43); }, auto: [{ c1: 0x24427e, c2: 0xffffff, c3: 0x24427e, epoca: 'anni70' }] });
  },
  // 11 · BRAWN GP: galleria cubica bianca e minimale, fascia giallo fluo, vetrata con la monoposto su pedana girevole
  brawn(g, l) {
    const w = l.w, h = 8.4, d = l.prof, fluo = M({ color: 0xdcff1e, emissive: 0xc8f000, emissiveIntensity: 0.15, roughness: 0.5 });
    box(w, h, d - 6, MAT.bianco, g, 0, h / 2, -6 - (d - 6) / 2);
    for (const lato of [-1, 1]) box(2.0, h, 6, MAT.bianco, g, lato * (w / 2 - 1), h / 2, -3);
    box(w, 2.2, 6, MAT.bianco, g, 0, h - 1.1, -3);
    insegna(g, 'BRAWN GP', 13, 1.6, 0, 7.35, 0.02, { colore: '#141414', font: 'italic 900 #px "Barlow"', spaz: 2 });
    for (const lato of [-1, 1]) { box(2.02, 0.9, 0.04, fluo, g, lato * (w / 2 - 1), 3.0, 0.01, 0, false); box(0.04, 0.9, d, fluo, g, lato * (w / 2 + 0.01), 3.0, -d / 2, 0, false); }
    vetrata(g, w - 4, h - 2.2, 0, 0, -0.6, 2.0, MAT.vetro, MAT.telaio, 2.4);
    stanza(g, { w: w - 4.2, h: h - 2.3, z: -0.7, prof: 5.0, pav: pavM(0xe9e9e6, 0.15), fondo: (gg, W, H) => { gg.fillStyle = '#f7f7f5'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#dcff1e'; gg.fillRect(0, H * 0.55, W, H * 0.1); }, auto: [{ c1: 0xffffff, c2: 0xdcff1e, c3: 0x141414, gira: true, ry: 0.6 }] });
    for (const lato of [-1, 1]) { box(4, 0.5, 1, MAT.siepe, g, lato * 7.5, 0.25, 1.0); for (let k = 0; k < 2; k++) { const lu = mesh(new THREE.SphereGeometry(0.1, 6, 4), MAT.lanterna, g, lato * (w / 2 - 1), 0.25, 0.25, 0, false); } }
  },
  // 12 · SALA D'ONORE DEI PIONIERI: palazzina stile club inglese, mattoni chiari e pietra, colonne, frontone, 4 finestre ad arco, portone in noce
  pionieri(g, l) {
    const w = l.w, h = 7.4, d = l.prof;
    const MC = M({ map: ripeti(T.mattoniChiari, 1, 1), roughness: 0.85 }); MC.userData.tile = 2.4;
    const pietra = M({ map: ripeti(T.calcare, 1, 1), color: 0xf2ead8, roughness: 0.75 }); pietra.userData.tile = 3;
    const noce = M({ color: 0x4a2a18, roughness: 0.5 }), ottone = M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 });
    const fin = [-11.5, -6.6, 6.6, 11.5].map(x => ({ x, y: 1.1, w: 3.6, h: 4.8, arco: true }));
    muroForato(g, w, h, fin, MC, 0.6);
    box(w, h, d - 0.6, MC, g, 0, h / 2, -0.6 - (d - 0.6) / 2);
    // lesene in pietra, zoccolo e cornicione
    for (const x of [-w / 2 + 0.5, -9.05, 9.05, w / 2 - 0.5]) box(1.0, h, 0.3, pietra, g, x, h / 2, 0.1);
    box(w + 0.4, 0.7, 0.5, pietra, g, 0, 0.35, 0.15); box(w + 0.6, 0.6, 0.8, pietra, g, 0, h - 0.1, 0.0);
    for (const b of fin) { grigliaArco(g, b, -0.35, ottone, 3, 4); const cor = mesh(new THREE.TorusGeometry(b.w / 2 + 0.25, 0.2, 6, 20, Math.PI), pietra, g, b.x, b.y + b.h - b.w / 2, 0.05, 0, false); }
    // balaustra con vasi
    box(w + 0.4, 0.25, 0.7, pietra, g, 0, h + 0.3, 0.0); box(w + 0.4, 0.2, 0.7, pietra, g, 0, h + 1.15, 0.0);
    for (let i = 0; i < 56; i++) { const x = -w / 2 + 0.3 + i * (w - 0.6) / 55; if (Math.abs(x) < 4.8) continue; cil(0.1, 0.13, 0.7, pietra, g, x, h + 0.75, 0.0, 6); }
    for (const x of [-w / 2 + 0.5, -9.05, 9.05, w / 2 - 0.5]) { box(0.8, 1.2, 0.8, pietra, g, x, h + 0.8, 0.0); const v = mesh(new THREE.SphereGeometry(0.4, 10, 8), pietra, g, x, h + 1.75, 0.0); v.scale.y = 1.2; }
    // portico centrale: colonne, trabeazione, frontone con la scritta
    box(9.6, h + 0.6, 1.6, pietra, g, 0, (h + 0.6) / 2, -0.5);
    for (const x of [-3.6, -2.1, 2.1, 3.6]) { cil(0.32, 0.36, 6.0, pietra, g, x, 3.0 + 0.5, 0.9, 14); box(0.9, 0.35, 0.9, pietra, g, x, 6.65, 0.9); box(0.9, 0.5, 0.9, pietra, g, x, 0.75, 0.9); }
    box(9.8, 1.6, 2.6, pietra, g, 0, 7.6, 0.35);
    prisma(g, 10.4, 2.4, 2.8, pietra, 0, 8.4, 1.7);
    quadro(g, 8.2, 1.25, 0, 7.6, 1.67, (gg, W, H) => { gg.fillStyle = '#ece3cf'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#3b2a1c'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, 'SALA D\'ONORE DEI PIONIERI', '600 #px "Source Serif 4"', W * 0.94, H * 0.5); gg.fillText('SALA D\'ONORE DEI PIONIERI', W / 2, H * 0.36); adatta(gg, 'VANWALL · COOPER · BRM · MATRA', '600 #px "Source Serif 4"', W * 0.8, H * 0.26); gg.fillText('VANWALL · COOPER · BRM · MATRA', W / 2, H * 0.76); }, { px: 256 });
    // portone ad arco in noce
    box(3.0, 4.2, 0.2, noce, g, 0, 2.1 + 0.6, 0.34); const ar = mesh(new THREE.CircleGeometry(1.5, 16, 0, Math.PI), MAT.vetro, g, 0, 4.8, 0.36, 0, false);
    box(0.05, 4.2, 0.22, ottone, g, 0, 2.7, 0.36, 0, false);
    for (const x of [-2.9, 2.9]) applique(g, x, 3.6, 1.2);
    box(9.6, 0.3, 2.0, pietra, g, 0, 0.15, 1.6); box(8.6, 0.3, 1.2, pietra, g, 0, 0.45, 1.2);
    for (const x of [-3.0, 3.0]) { box(1.1, 0.9, 1.1, pietra, g, x, 1.05, 2.3); ortensia(g, x, 1.85, 2.3, 0.55); }
    // tetto a padiglione in ardesia
    const ard = M({ map: ripeti(T.ardesia, 1, 1), roughness: 0.7 }); ard.userData.tile = 2;
    const tp = mesh(new THREE.ConeGeometry(1, 1, 4, 1).rotateY(Math.PI / 4), ard, g, 0, h + 1.6, -d / 2 - 0.3); tp.scale.set((w - 1) / Math.SQRT2, 3.2, (d - 1) / Math.SQRT2);
    // interni: 4 finestre con le monoposto verdi e blu, tende verdi, lampadari
    const auto4 = [{ c1: 0x1d5a32, c2: 0xe8e8e0, c3: 0x1d5a32, epoca: 'anni50', n: 'V' }, { c1: 0x1d5a32, c2: 0xe8e8e0, c3: 0x1d5a32, epoca: 'anni60' }, { c1: 0x1d5a32, c2: 0xf28a1e, c3: 0x1d5a32, epoca: 'anni60' }, { c1: 0x1f4fb5, c2: 0xffffff, c3: 0x1f4fb5, epoca: 'anni60' }];
    fin.forEach((b, i) => stanza(g, { x: b.x, w: 4.2, h: 5.2, z: -0.65, prof: 4.5, pav: pavM(0xffffff, 0.4, ripeti(T.parquet, 1, 1)), soffitto: 0xfff0d0, fondo: (gg, W, H) => { gg.fillStyle = '#5a3a22'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#244a2c'; gg.fillRect(0, 0, W * 0.12, H); gg.fillRect(W * 0.88, 0, W * 0.12, H); gg.fillStyle = '#c9a44a'; gg.fillRect(W * 0.3, H * 0.15, W * 0.4, H * 0.3); }, auto: [Object.assign({ s: 0.72, ry: Math.PI / 2 + 0.3 }, auto4[i])] }));
    for (const b of fin) { const lam = mesh(new THREE.SphereGeometry(0.3, 10, 8), MAT.lanterna, g, b.x, 5.2, -2.2, 0, false); lam.castShadow = false; }
  },
  // 13 · MUSEO DEI VINCITORI SENZA TITOLO: 4 piani, atrio di vetro a tutta altezza, ascensore di vetro al centro, un colore per piano
  vincitori(g, l) {
    const w = l.w, h = 18, d = l.prof, hp = 3.9;
    box(w, h, d - 5, MAT.bianco, g, 0, h / 2, -5 - (d - 5) / 2);
    for (const lato of [-1, 1]) box(2.2, h, 5, MAT.bianco, g, lato * (w / 2 - 1.1), h / 2, -2.5);
    box(w, 2.4, 5, MAT.bianco, g, 0, h - 1.2, -2.5);
    insegna(g, 'MUSEO DEI VINCITORI SENZA TITOLO', w - 3, 1.3, 0, h - 1.2, 0.02, { colore: '#1b1b1b', font: '600 #px "Barlow"', spaz: 3 });
    vetrata(g, w - 4.4, h - 2.4, 0, 0, -0.3, 1.8, MAT.vetro, MAT.telaio);
    for (let p = 1; p < 4; p++) box(w - 4.4, 0.08, 0.12, MAT.telaio, g, 0, p * hp, -0.26, 0, false);
    const colori = [0xf5c516, 0xdf2a26, 0x1f4fb5, 0x149a48];
    // piani con parapetti di vetro e fasce colorate sul fondo
    for (let p = 0; p < 4; p++) {
      const y0 = p * hp;
      stanza(g, { w: w - 4.6, h: hp - 0.3, y0, z: -0.45, prof: 4.4, pav: pavM(0xf2f2f0, 0.3), soffitto: 0xffffff, fondo: (gg, W, H) => { gg.fillStyle = '#f4f4f2'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#' + colori[p].toString(16).padStart(6, '0'); gg.fillRect(0, 0, W * 0.32, H); gg.fillRect(W * 0.68, 0, W * 0.32, H); }, auto: p === 0 ? [] : [{ c1: [0, 0x1f6fd0, 0x0f6b3a, 0x2a2a2a][p], c2: 0xffffff, c3: colori[p], s: 0.7 }, { c1: [0, 0xf2c200, 0x1f4fb5, 0xd8141c][p], c2: 0x1b1b1b, c3: colori[p], s: 0.7 }] });
      if (p > 0) { const pr = box(w - 4.6, 1.0, 0.04, MAT.vetro, g, 0, y0 + 0.55, -1.0, 0, false); pr.castShadow = false; }
    }
    // ascensore di vetro al centro
    const asc = cil(1.5, 1.5, h - 2.4, MAT.vetro, g, 0, (h - 2.4) / 2, -2.4, 24); asc.castShadow = false; asc.renderOrder = 3;
    for (let k = 0; k <= 4; k++) { const r = mesh(new THREE.TorusGeometry(1.52, 0.06, 4, 24), MAT.telaio, g, 0, k * hp, -2.4, 0, false); r.rotation.x = Math.PI / 2; }
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) box(0.08, h - 2.4, 0.08, MAT.telaio, g, Math.cos(a) * 1.5, (h - 2.4) / 2, -2.4 + Math.sin(a) * 1.5, 0, false);
    box(2.4, 2.4, 2.4, MAT.vetro, g, 0, 1.2 + hp * 1, -2.4, 0, false).castShadow = false;
    // pensilina d'ingresso e porta girevole
    box(8, 0.3, 3.2, MAT.biancoLiscio, g, 0, 3.4, 1.3);
    const pg = cil(1.5, 1.5, 3.2, MAT.vetro, g, 0, 1.6, 0.6, 20); pg.castShadow = false;
    // fianchi: finestre a nastro colorate per piano
    for (const lato of [-1, 1]) colori.forEach((c, p) => { const m = box(0.05, 2.2, d - 7, M({ color: c, roughness: 0.2, metalness: 0.3 }), g, lato * (w / 2 + 0.02), p * hp + 2.0, -d / 2 - 1, 0, false); });
    for (const lato of [-1, 1]) { box(4.5, 0.6, 1.2, MAT.siepe, g, lato * 7.5, 0.3, 1.2); }
  },
};
// pezzi ricorrenti dell'arredo dei musei
function siepiLaterali(g, w) { for (const lato of [-1, 1]) { box(3.6, 1.1, 1.4, MAT.cespuglio, g, lato * (w / 2 + 2.2), 0.55, -0.4); } }
function cipresso(g, x, z) { const [wx, wz] = aMondo(g, x, z); ALBERI_FISSI.push([wx, wz, 'cipresso', rr(0.55, 0.68)]); OST.push({ tipo: 'cer', x: wx, z: wz, r: 0.7 }); }
function fiori(g, x, z, w, d, mat) { for (let i = 0; i < 18; i++) { const m = mesh(new THREE.IcosahedronGeometry(rr(0.22, 0.34), 0), i % 3 ? mat : MAT.cespuglio, g, x + rr(-w / 2, w / 2), 0.62, z + rr(-d / 2, d / 2), 0, false); } }
function ortensia(g, x, y, z, r = 0.6) { const c = mesh(new THREE.IcosahedronGeometry(r, 1), MAT.cespuglio, g, x, y, z); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; mesh(new THREE.IcosahedronGeometry(r * 0.38, 1), MAT.ortensia, g, x + Math.cos(a) * r * 0.6, y + r * 0.45, z + Math.sin(a) * r * 0.6, 0, false); } mesh(new THREE.IcosahedronGeometry(r * 0.4, 1), MAT.ortensia, g, x, y + r * 0.8, z, 0, false); }
function catasta(g, x, z, file = 3) { const tr = M({ color: 0x8a6440, roughness: 0.9 }); for (let r = 0; r < file; r++) for (let i = 0; i < 6 - r; i++) { const t = cil(0.38, 0.38, 3.6, tr, g, x, 0.38 + r * 0.66, z + (i - (5 - r) / 2) * 0.78, 10); t.rotation.x = Math.PI / 2; t.rotation.z = Math.PI / 2; } }
function vetrataFianco(g, x, z, y0, h, w, lato) { const gg = new THREE.Group(); gg.position.set(x, 0, z); gg.rotation.y = lato * Math.PI / 2; g.add(gg); vetrata(gg, w, h, 0, y0, 0, w, MAT.vetroScuro, MAT.telaio, h * 0.5); }
// volta a botte lungo z: x = A cos f, y = H sin f
function volta(g, A, H, z0, z1, mat) {
  const seg = 32, pos = [], uv = [], idx = []; let s = 0;
  for (let i = 0; i <= seg; i++) { const f = Math.PI * i / seg, x = A * Math.cos(f), y = H * Math.sin(f); if (i) { const fp = Math.PI * (i - 1) / seg; s += Math.hypot(x - A * Math.cos(fp), y - H * Math.sin(fp)); } pos.push(x, y, z0, x, y, z1); uv.push(s / 3, 0, s / 3, (z0 - z1) / 3); }
  for (let i = 0; i < seg; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = mesh(geo, mat, g, 0, 0, 0, 0, true); m.material.side = THREE.DoubleSide; return m;
}
function voltaFascia(g, A, H, z0, z1, f0n, f1n, mat) {   // f in frazione del quarto: 0 = a terra, 1 = in cima (si fa su entrambi i lati)
  for (const lato of [0, 1]) {
    const seg = 10, pos = [], idx = [];
    for (let i = 0; i <= seg; i++) { const fn = f0n + (f1n - f0n) * i / seg, f = lato ? Math.PI - fn * Math.PI / 2 : fn * Math.PI / 2, x = A * Math.cos(f), y = H * Math.sin(f); pos.push(x, y, z0, x, y, z1); }
    for (let i = 0; i < seg; i++) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = mesh(geo, mat, g, 0, 0, 0, 0, false); m.material = m.material.clone(); m.material.side = THREE.DoubleSide;
  }
}

// ------------------------------------------------------------------ pannelli delle squadre mai vincitrici
function pannelloSquadra(g, l) {
  const pietra = M({ map: ripeti(T.calcare, 1, 1), roughness: 0.75 }); pietra.userData.tile = 3;
  box(l.w - 2, 0.5, 4, MAT.cubetti, g, 0, 0.06, 1.0, 0, false).scale.y = 0.2;
  box(9, 0.7, 1.2, pietra, g, 0, 0.35, 0);
  box(8.4, 3.4, 0.3, MAT.nero, g, 0, 2.4, 0);
  quadro(g, 8.0, 3.0, 0, 2.4, 0.16, (gg, W, H) => {
    gg.fillStyle = '#1c1d1f'; gg.fillRect(0, 0, W, H);
    gg.fillStyle = '#d8141c'; gg.fillRect(W * 0.06, H * 0.14, W * 0.012, H * 0.72);
    gg.fillStyle = '#9a978f'; gg.font = `600 ${H * 0.09}px "Barlow Condensed"`; if ('letterSpacing' in gg) gg.letterSpacing = '6px'; gg.fillText('SCUDERIA DI FORMULA 1', W * 0.1, H * 0.3);
    if ('letterSpacing' in gg) gg.letterSpacing = '2px';
    gg.fillStyle = '#ffffff'; adatta(gg, l.nome.toUpperCase(), '700 #px "Barlow Condensed"', W * 0.82, H * 0.36); gg.fillText(l.nome.toUpperCase(), W * 0.1, H * 0.64);
    gg.fillStyle = '#e8e4d8'; gg.font = `500 ${H * 0.13}px "Barlow"`; gg.fillText(l.anni, W * 0.1, H * 0.84);
  }, { px: 384 });
  // siepe dietro e aiuole
  box(l.w - 3, 1.6, 1.4, MAT.siepe, g, 0, 0.8, -3);
  for (const lato of [-1, 1]) ortensia(g, lato * 5.6, 0.55, 0.2, 0.65);
}

// ------------------------------------------------------------------ arco d'ingresso «TUTTO F1»
function arcoIngresso(g) {
  const pietra = M({ color: 0xf1eee6, map: ripeti(T.calcare, 1, 1), roughness: 0.7 }); pietra.userData.tile = 3;
  const rosso = M({ color: 0xc8141a, roughness: 0.45 });
  for (const lato of [-1, 1]) {
    box(3.6, 13.5, 3.6, pietra, g, lato * 8.2, 6.75, 0);
    box(0.5, 11, 3.7, rosso, g, lato * 8.2, 6.5, 0, 0, false);
    box(4.2, 0.8, 4.2, pietra, g, lato * 8.2, 0.4, 0);
    box(4.0, 0.5, 4.0, pietra, g, lato * 8.2, 13.6, 0);
    applique(g, lato * 6.35, 5.5, 1.8);
    applique(g, lato * 6.35, 5.5, -1.8); g.children[g.children.length - 1].rotation.y = Math.PI;
  }
  box(20.4, 3.4, 3.0, pietra, g, 0, 15.5, 0);
  box(20.4, 0.35, 3.1, rosso, g, 0, 13.95, 0);
  // scacchi sopra
  const sc = tela(512, 32, (gg, W, H) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { gg.fillStyle = (i + j) % 2 ? '#111' : '#fff'; gg.fillRect(i * W / 32, j * H / 2, W / 32, H / 2); } });
  const msc = new THREE.MeshStandardMaterial({ map: sc, roughness: 0.6 });
  for (const lato of [-1, 1]) { const p = mesh(new THREE.PlaneGeometry(20.4, 0.6), msc, g, 0, 17.0, lato * 1.52, lato < 0 ? Math.PI : 0, false); }
  for (const lato of [-1, 1]) insegna(g, 'TUTTO F1', 16, 2.4, 0, 15.4, lato * 1.53, { colore: '#c8141a', font: '800 #px "Barlow"', spaz: 18, ry: lato < 0 ? Math.PI : 0, luce: 0xff2a20, eiGiorno: 0.15 });
  // cancello in ferro aperto (due ante ai lati)
  for (const lato of [-1, 1]) {
    const ga = new THREE.Group(); ga.position.set(lato * 6.3, 0, 1.6); ga.rotation.y = lato * 1.35; g.add(ga);
    box(4.6, 0.1, 0.1, MAT.ghisa, ga, -lato * 2.3, 4.2, 0, 0, false); box(4.6, 0.1, 0.1, MAT.ghisa, ga, -lato * 2.3, 0.4, 0, 0, false);
    for (let i = 0; i < 12; i++) { const x = -lato * (0.2 + i * 0.38); box(0.05, 4.4, 0.05, MAT.ghisa, ga, x, 2.3, 0, 0, false); mesh(new THREE.ConeGeometry(0.07, 0.25, 6), MAT.ghisa, ga, x, 4.6, 0, 0, false); }
  }
  // fioriere ai piedi
  for (const lato of [-1, 1]) for (const zz of [-3.2, 3.2]) { box(1.6, 0.7, 1.6, pietra, g, lato * 11.6, 0.35, zz); ortensia(g, lato * 11.6, 1.1, zz, 0.7); }
}


// ------------------------------------------------------------------ VIALETTI DEI MUSEI e SEGNALI all'imbocco (decisioni v4, punto 4)
// Ogni museo è arretrato e ha il suo vialetto; davanti alla facciata solo siepi basse e aiuole: si deve vedere dalla pista.
const VISTE = [];   // rettangoli dove non si piantano alberi alti (dalla pista alla facciata)
function registraVialetto(g, l, larg) {
  const L = l.davanti + 0.5, [x, z] = aMondo(g, 0, L / 2), k = g.scale.x;
  VIALETTI.push({ x, z, hw: larg / 2 * k, hd: L / 2 * k, rot: g.rotation.y });
  const [vx, vz] = aMondo(g, 0, L / 2 + 3); VISTE.push({ x: vx, z: vz, hw: (l.w / 2 + 6) * k, hd: (L / 2 + 6) * k, rot: g.rotation.y });
}
function aiuola(g, x, z, w, d, tipo = 'mista', bordo = true) {
  rett(w, d, 0.05, MAT.terra, 2, g, x, z).receiveShadow = true;
  if (bordo) { for (const s of [-1, 1]) { box(w + 0.2, 0.18, 0.12, MAT.grigioChiaro, g, x, 0.09, z + s * d / 2, 0, false); box(0.12, 0.18, d, MAT.grigioChiaro, g, x + s * w / 2, 0.09, z, 0, false); } }
  FIORI.push({ g, x, z, w, d, tipo });
}
const FIORI = [];   // aiuole da riempire di fiori (istanze, alla fine)
function siepeBassa(g, x, z, w, d = 0.7, h = 0.6) { box(w, h, d, MAT.siepe, g, x, h / 2, z); }
const VIALETTO = {
  ferrari(g, l, L) {   // viale di cipressi, fiori rossi, pietra lucida
    const lucida = M({ map: ripeti(T.pietra, 1, 1), color: 0xe6e2da, roughness: 0.25, metalness: 0.05 });
    rett(14, L, 0.03, lucida, 3, g, 0, L / 2); registraVialetto(g, l, 14);
    for (let k = 9; k < L - 2; k += 7) for (const s of [-1, 1]) cipresso(g, s * 10.5, k);
    for (const s of [-1, 1]) aiuola(g, s * 12.5, L / 2 + 1, 3, L - 4, 'rossi');
  },
  mercedes(g, l, L) {  // piazzale curvo in pietra scura con linee LED verde acqua
    const scura = FOTO.mattMercedes ? M({ map: ripeti(T.mattMercedes, 1, 1), color: 0x9a9ea4, roughness: 0.5 }) : M({ map: ripeti(T.pietra, 1, 1), color: 0x5d6166, roughness: 0.35 });
    rett(20, L, 0.03, scura, 3, g, 0, L / 2); registraVialetto(g, l, 20);
    const led = new THREE.MeshStandardMaterial({ color: 0x2ee6c0, emissive: 0x2ee6c0, emissiveIntensity: 0.8 }); led.userData.eiGiorno = 0.8; VIVI.insegne.push(led);
    for (const s of [-1, 1]) { const pts = []; for (let k = 0; k <= 20; k++) { const z = k / 20 * L; pts.push(new THREE.Vector3(s * (4 + Math.sin(k / 20 * Math.PI) * 4), 0.05, z)); } mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.06, 4), led, g, 0, 0, 0, 0, false); }
    for (const s of [-1, 1]) { siepeBassa(g, s * 11, L / 2, 0.8, L - 2, 0.5); aiuola(g, s * 14, L / 2, 3, L - 3, 'lavanda'); }
  },
  mclaren() { },
  williams(g, l, L) {  // mattoni, siepi squadrate all'inglese, prato rasato
    const matt = M({ map: ripeti(T.mattoni, 1, 1), color: 0xd8c8b8, roughness: 0.8 }); matt.userData.tile = 2;
    rett(8, L, 0.03, matt, 2, g, -1.5, L / 2); registraVialetto(g, l, 8);
    for (let k = 2; k < L - 1; k += 3) for (const s of [-1, 1]) box(1.4, 1.0, 1.4, MAT.siepe, g, -1.5 + s * 6, 0.5, k);
    for (const s of [-1, 1]) aiuola(g, -1.5 + s * 9.5, L / 2, 2.6, L - 3, 'rose');
  },
  lotus(g, l, L) {     // pezzo di pista con cordoli che entra nel portone
    rett(18, L, 0.03, FOTO.mattLotus ? M({ map: ripeti(T.mattLotus, 1, 1), roughness: 0.8 }) : MAT.asfalto, FOTO.mattLotus ? 3 : 8, g, 0, L / 2); registraVialetto(g, l, 18);
    for (const s of [-1, 1]) rett(1.0, L, 0.06, MAT.cordoloR, 1, g, s * 9.5, L / 2);
    const strisce = tela(64, 8, (gg) => { for (let i = 0; i < 2; i++) { gg.fillStyle = i ? '#f2f2f0' : '#d2161c'; gg.fillRect(i * 32, 0, 32, 8); } }); strisce.wrapS = strisce.wrapT = THREE.RepeatWrapping; strisce.repeat.set(1, L / 3);
    const mc2 = M({ map: strisce, roughness: 0.55 }); for (const s of [-1, 1]) { const r = rett(1.0, L, 0.065, mc2, 1, g, s * 9.5, L / 2); }
    const scacchi = tela(256, 64, (gg) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { gg.fillStyle = (i + j) % 2 ? '#111' : '#fff'; gg.fillRect(i * 16, j * 16, 16, 16); } });
    rett(18, 1.2, 0.04, new THREE.MeshStandardMaterial({ map: scacchi, roughness: 0.6 }), 18, g, 0, 2.5);
    for (const s of [-1, 1]) aiuola(g, s * 13, L / 2, 3, L - 3, 'gialli');
  },
  redbull(g, l, L) {   // bandiere e luci colorate nel pavimento
    rett(16, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 16);
    const cols = [0x1e5bd8, 0xd8141c, 0xf2c200];
    for (let k = 2; k < L - 1; k += 2.2) { const c = cols[Math.floor(k / 2.2) % 3]; const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.9 }); m.userData.eiGiorno = 0.9; VIVI.insegne.push(m); for (const s of [-1, 1]) mesh(new THREE.CircleGeometry(0.18, 10).rotateX(-Math.PI / 2), m, g, s * 5.5, 0.045, k, 0, false); }
    for (const s of [-1, 1]) aiuola(g, s * 11, L / 2, 3, L - 3, 'mista');
  },
  alfaromeo(g, l, L) {   // v16: vialetto lastricato con siepi basse e due fioriere rosse (il lastricato della facciata arriva a 3,4 m)
    rett(10, L - 3.2, 0.03, MAT.cubetti, 3, g, 0, 3.2 + (L - 3.2) / 2); registraVialetto(g, l, 10);
    for (const s of [-1, 1]) { siepeBassa(g, s * 6.2, 3.4 + (L - 3.4) / 2, 0.7, L - 4.4, 0.55); aiuola(g, s * 9, 3.4 + (L - 3.4) / 2, 2.4, L - 5, 'rossi'); }
  },
  renault(g, l, L) {   // viale alla parigina (alberelli bassi a palla, panchine, lampioni)
    rett(12, L, 0.03, FOTO.mattRenault ? M({ map: ripeti(T.mattRenault, 1, 1), roughness: 0.8 }) : MAT.cubetti, 3, g, 0, L / 2); registraVialetto(g, l, 12);
    for (let k = 3; k < L - 1; k += 5) for (const s of [-1, 1]) { box(1.3, 0.5, 1.3, MAT.ghisa, g, s * 5, 0.25, k); const [ax, az] = aMondo(g, s * 5, k); ALBERI_FISSI.push([ax, az, 'tiglio', 0.66]); }   // v4: alberi veri, potati
    for (const s of [-1, 1]) aiuola(g, s * 9.5, L / 2, 2.5, L - 3, 'gerani');
  },
  brabham(g, l, L) {   // cortile d'officina in ciottoli, casse, banco da lavoro
    rett(14, L, 0.03, FOTO.mattBrabham ? M({ map: ripeti(T.mattBrabham, 1, 1), roughness: 0.85 }) : MAT.cubetti, FOTO.mattBrabham ? 3 : 1.6, g, 0, L / 2); registraVialetto(g, l, 14);
    const cassa = M({ color: 0x8a6a40, map: ripeti(T.legno, 1, 1), roughness: 0.85 });
    box(1.2, 1.0, 1.0, cassa, g, -6, 0.5, 3); box(1.0, 0.8, 0.9, cassa, g, -6.2, 1.4, 3.1); box(1.2, 1.0, 1.0, cassa, g, 6.2, 0.5, L - 3);
    box(2.4, 0.12, 0.9, cassa, g, 6, 0.95, 3.5); for (const a of [-1, 1]) for (const b of [-1, 1]) box(0.08, 0.95, 0.08, MAT.ghisa, g, 6 + a * 1.1, 0.47, 3.5 + b * 0.38);
    for (const s of [-1, 1]) aiuola(g, s * 10, L / 2 + 1, 2.4, L - 4, 'gerani');
  },
  tyrrell(g, l, L) {   // sentiero di ghiaia chiara tra cataste di tronchi e botti con ortensie
    const ghiaia = M({ map: ripeti(T.ghiaia, 1, 1), color: FOTO.ghiaia ? 0xffffff : 0xd8d0c0, roughness: 0.95 });
    rett(7, L, 0.03, FOTO.mattTyrrell ? M({ map: ripeti(T.mattTyrrell, 1, 1), roughness: 0.85 }) : ghiaia, FOTO.mattTyrrell ? 2.5 : 0.8, g, 0, L / 2); registraVialetto(g, l, 7);
    catasta(g, -6.5, L * 0.35, 3); catasta(g, 6.5, L * 0.65, 2);
    for (let k = 3; k < L - 1; k += 6) for (const s of [-1, 1]) { cil(0.5, 0.44, 0.85, M({ color: 0x7a5032, roughness: 0.8 }), g, s * 4.4, 0.42, k + (s > 0 ? 3 : 0), 12); ortensia(g, s * 4.4, 0.95, k + (s > 0 ? 3 : 0), 0.55); }
  },
  brawn(g, l, L) {     // viale bianco minimale con fascia giallo fluo a terra
    rett(10, L, 0.03, M({ color: 0xf2f2ef, roughness: 0.4 }), 4, g, 0, L / 2); registraVialetto(g, l, 10);
    rett(0.6, L, 0.04, M({ color: 0xdcff1e, emissive: 0xc8f000, emissiveIntensity: 0.2, roughness: 0.5 }), 1, g, 0, L / 2);
    for (const s of [-1, 1]) siepeBassa(g, s * 6, L / 2, 0.6, L - 2, 0.5);
  },
  benetton(g, l, L) {  // 4 aiuole nei colori verde, blu, giallo, rosso
    rett(8, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 8);
    const tipi = ['verdi', 'blu', 'gialli', 'rossi'];
    tipi.forEach((t, i) => aiuola(g, (i < 2 ? -1 : 1) * 7.5, L * (i % 2 ? 0.7 : 0.3), 4.5, L * 0.36, t));
  },
  pionieri(g, l, L) {  // giardino all'inglese con siepi basse disegnate e scalinata
    rett(6, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 6);
    for (const s of [-1, 1]) { const cx = s * 8; siepeBassa(g, cx, L / 2, 8, 0.5, 0.5); siepeBassa(g, cx, L / 2 - 3.5, 8, 0.5, 0.5); siepeBassa(g, cx, L / 2 + 3.5, 8, 0.5, 0.5); siepeBassa(g, cx - 4, L / 2, 0.5, 7.5, 0.5); siepeBassa(g, cx + 4, L / 2, 0.5, 7.5, 0.5); aiuola(g, cx, L / 2 - 1.75, 7, 2.6, 'rose', false); aiuola(g, cx, L / 2 + 1.75, 7, 2.6, 'lavanda', false); }
    for (let i = 0; i < 3; i++) box(8 - i, 0.18, 0.5, MAT.pietraPonte, g, 0, 0.09 + i * 0.18, L - 0.5 - i * 0.5);
  },
  vincitori(g, l, L) { // piazzale con 4 fasce colorate
    rett(16, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 16);
    [0xf5c516, 0xdf2a26, 0x1f4fb5, 0x149a48].forEach((c, i) => rett(16, 0.8, 0.04, M({ color: c, roughness: 0.5 }), 4, g, 0, 2 + i * (L - 3) / 4));
    for (const s of [-1, 1]) aiuola(g, s * 11, L / 2, 3, L - 3, 'mista');
  },
};
// segnale all'imbocco del vialetto: forme diverse per ogni museo
function segnale(g, l, L) {
  const z = L - 1.2, nome = l.nome.replace('Museo ', '').toUpperCase();
  const targa = (testo, w, h, x, y, zz, fondo, colore, font = '700 #px "Barlow Condensed"') => quadro(g, w, h, x, y, zz, (gg, W, H) => { gg.fillStyle = fondo; gg.fillRect(0, 0, W, H); gg.fillStyle = colore; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, testo, font, W * 0.88, H * 0.62); gg.fillText(testo, W / 2, H * 0.55); }, { px: 160 });
  const pietra = MAT.pietraPonte;
  switch (l.id) {
    case 'ferrari': { const r = new THREE.MeshPhysicalMaterial({ color: 0xc8141a, roughness: 0.3, clearcoat: 0.6 }); for (const s of [-1, 1]) { box(1.1, 2.6, 0.5, r, g, s * 7.6, 1.3, z); box(1.2, 0.12, 0.6, MAT.acciaio, g, s * 7.6, 2.66, z, 0, false); targa('FERRARI', 0.9, 0.32, s * 7.6, 2.1, z + 0.26, '#c8141a', '#ffffff', 'italic 800 #px "Barlow"'); } break; }
    case 'mercedes': { box(0.5, 4.5, 2.6, MAT.acciaio, g, -10.5, 2.25, z); ledLinea2(g, -10.24, 4.2, z); targa('MERCEDES', 2.4, 0.5, -10.24, 3.2, z, '#c9ced3', '#1b1d20'); g.children[g.children.length - 1].rotation.y = Math.PI / 2; break; }
    case 'mclaren': { const pap = M({ color: 0xff8000, roughness: 0.4 }); box(0.6, 3.2, 0.6, pap, g, -3.2, 1.6, L - 0.3); targa('McLAREN', 2.6, 0.7, -3.2, 2.6, L + 0.02, '#3a3d42', '#ffffff', 'italic 800 #px "Barlow"'); g.children[g.children.length - 1].position.x = -3.2; break; }
    case 'williams': { const mb = M({ map: ripeti(T.mattoniBianchi, 1, 1), roughness: 0.8 }); mb.userData.tile = 2.4; for (const s of [-1, 1]) box(1.2, 4.2, 1.2, mb, g, -1.5 + s * 4.6, 2.1, z); box(10.4, 1.1, 1.2, M({ color: 0x14275e, roughness: 0.5 }), g, -1.5, 4.7, z); targa('WILLIAMS', 5, 0.7, -1.5, 4.7, z + 0.61, '#14275e', '#ffffff'); break; }
    case 'lotus': { for (const s of [-1, 1]) box(0.4, 5.5, 0.4, MAT.acciaio, g, s * 10, 2.75, z); box(20.4, 0.4, 0.4, MAT.acciaio, g, 0, 5.5, z); for (let i = 0; i < 5; i++) { const sem = mesh(new THREE.CircleGeometry(0.22, 12), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1010, emissiveIntensity: 0.6 }), g, -2 + i, 5.0, z + 0.22, 0, false); } targa('LOTUS', 3.4, 0.8, 0, 6.2, z, '#0f4a2c', '#d8b65a', '700 #px "Source Serif 4"'); break; }
    case 'redbull': { const band = tela(256, 512, (gg, W, H) => { gg.fillStyle = '#1b2a52'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#d8141c'; gg.beginPath(); gg.arc(W / 2, H * 0.4, W * 0.22, 0, 7); gg.fill(); gg.fillStyle = '#f2c200'; gg.fillRect(0, H * 0.75, W, H * 0.06); }); const mb = new THREE.MeshStandardMaterial({ map: band, side: THREE.DoubleSide, roughness: 0.8 }); for (const x of [-9.5, -8, 8, 9.5]) { cil(0.06, 0.08, 7, MAT.acciaio, g, x, 3.5, z, 8); BANDIERE.push(mesh(new THREE.PlaneGeometry(1.3, 2.6, 8, 1), mb, g, x + 0.68, 5.4, z, 0, false)); } break; }
    case 'renault': { const gi = M({ color: 0xf6c90e, roughness: 0.45 }); cil(0.7, 0.7, 3.6, gi, g, -6.5, 1.8, z, 20); mesh(new THREE.SphereGeometry(0.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.ghisa, g, -6.5, 3.6, z); quadro(g, 1.2, 0.6, -6.5, 2.7, z + 0.71, (gg, W, H) => { gg.fillStyle = '#151515'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#f6c90e'; gg.font = `800 ${H * 0.45}px "Barlow"`; gg.textAlign = 'center'; gg.fillText('RENAULT', W / 2, H * 0.65); }, { px: 128 }); break; }
    case 'brabham': { const X = -8.2; for (const s of [-1, 1]) box(0.14, 3.0, 0.14, MAT.ghisa, g, X + s * 2.1, 1.5, z); box(4.6, 1.0, 0.16, M({ color: 0x2b2b2b, roughness: 0.6 }), g, X, 2.6, z); targa('BRABHAM', 4.3, 0.8, X, 2.6, z + 0.09, '#ece7da', '#1b2f73', 'italic 800 #px "Barlow"'); break; }   // di lato
    case 'tyrrell': { const tr = M({ color: 0x8a6440, roughness: 0.9 }), X = -6.4; for (const s of [-1, 1]) cil(0.22, 0.25, 3.0, tr, g, X + s * 1.6, 1.5, z, 10); const t = cil(0.2, 0.2, 4.2, tr, g, X, 2.95, z, 10); t.rotation.z = Math.PI / 2; box(3.0, 0.7, 0.14, M({ color: 0x24427e, roughness: 0.6 }), g, X, 2.2, z + 0.25); targa('TYRRELL', 2.8, 0.55, X, 2.2, z + 0.33, '#24427e', '#ffffff', 'italic 800 #px "Barlow"'); break; }   // di lato: la scritta sulla facciata resta libera
    case 'brawn': { box(2.2, 2.2, 2.2, MAT.biancoLiscio, g, -4.2, 1.1, z); box(2.22, 0.4, 2.22, M({ color: 0xdcff1e, emissive: 0xc8f000, emissiveIntensity: 0.2 }), g, -4.2, 1.5, z, 0, false); targa('BRAWN GP', 2.0, 0.5, -4.2, 0.6, z + 1.12, '#ffffff', '#141414', 'italic 900 #px "Barlow"'); break; }
    case 'benetton': { [0x149a48, 0x1f4fb5, 0xf5c516, 0xdf2a26].forEach((c, i) => box(0.8, 1.2 + i * 0.35, 0.8, M({ color: c, roughness: 0.55 }), g, -4.6 + i * 0.95 - 1, (1.2 + i * 0.35) / 2, z)); targa('BENETTON', 3.4, 0.6, -2.6, 0.5, z + 0.47, '#ffffff', '#151515', '700 #px "Barlow"'); break; }
    case 'alfaromeo': { break; }
    case 'pionieri': { for (const s of [-1, 1]) { box(1.0, 2.6, 1.0, pietra, g, s * 3.6, 1.3, z); mesh(new THREE.SphereGeometry(0.4, 10, 8), pietra, g, s * 3.6, 2.95, z); } for (const s of [-1, 1]) { const a = new THREE.Group(); a.position.set(s * 3.1, 0, z); a.rotation.y = s * 1.3; g.add(a); for (let i = 0; i < 8; i++) box(0.04, 2.0, 0.04, MAT.ghisa, a, -s * (0.2 + i * 0.32), 1.1, 0, 0, false); box(2.7, 0.06, 0.06, MAT.ghisa, a, -s * 1.35, 2.0, 0, 0, false); box(2.7, 0.06, 0.06, MAT.ghisa, a, -s * 1.35, 0.3, 0, 0, false); } targa('SALA D\'ONORE DEI PIONIERI', 4.4, 0.5, 0, 3.2, z, '#3b2a1c', '#e8dcc0', '600 #px "Source Serif 4"'); break; }
    case 'vincitori': { [0xf5c516, 0xdf2a26, 0x1f4fb5, 0x149a48].forEach((c, i) => box(0.9, 1.4, 0.9, M({ color: c, roughness: 0.4 }), g, -8.5, 0.7 + i * 1.4, z)); targa('VINCITORI SENZA TITOLO', 3.6, 0.7, -8.5, 6.2, z, '#1b1b1b', '#ffffff'); g.children[g.children.length - 1].rotation.y = 0; break; }
  }
}
const BANDIERE = [];
function ledLinea2(g, x, y, z) { const m = new THREE.MeshStandardMaterial({ color: 0x2ee6c0, emissive: 0x2ee6c0, emissiveIntensity: 1.1 }); m.userData.eiGiorno = 1.1; VIVI.insegne.push(m); box(0.04, 3.6, 0.06, m, g, x, y - 1.6, z + 1.31, 0, false); box(0.04, 3.6, 0.06, m, g, x, y - 1.6, z - 1.31, 0, false); }
// luci a terra che illuminano la facciata (si vedono soprattutto di sera)
function luciFacciata(g, l) {
  const n = Math.max(3, Math.round(l.w / 6)); const m = MAT.lanterna;
  for (let i = 0; i < n; i++) { const x = -l.w / 2 + (i + 0.5) * l.w / n; box(0.3, 0.12, 0.3, MAT.ghisa, g, x, 0.06, 1.0, 0, false); const lu = mesh(new THREE.CircleGeometry(0.1, 8).rotateX(-Math.PI / 2), m, g, x, 0.125, 1.0, 0, false); lu.castShadow = false; LUCI_FACCIATA.push(aMondo(g, x, 0.2).concat([g.rotation.y])); }
}
const LUCI_FACCIATA = [];


// ------------------------------------------------------------------ PROVA FINALE · MUSEO FERRARI AD ALTO DETTAGLIO (come la tavola 02_Ferrari_esterno_v1)
// Facciata ingrandita del 30% (si deve vedere da lontano), arretrata ~30 m, tutto in 3D vero: niente immagini «stampate».
const AUTO_FERRARI = [   // modelli del museo Ferrari (Dave Love «Tyler_Dave», Sketchfab); scala come nel museo
  { glb: '../../musei/ferrari-v1/auto_312t.glb', scala: 0.193, nome: 'Ferrari 312T' },
  { glb: '../../musei/ferrari-v1/auto_f2002.glb', scala: 1, nome: 'Ferrari F2002' },
  { glb: '../../musei/ferrari-v1/auto_f2004.glb', scala: 0.2025, nome: 'Ferrari F2004' },
  { glb: '../../musei/ferrari-v1/auto_sf71h.glb', scala: 1, nome: 'Ferrari SF71H' },
  { glb: '../../musei/ferrari-v1/auto_150italia.glb', scala: 1, nome: 'Ferrari 150º Italia' },
];
const POSTI_AUTO = [];   // dove mettere le monoposto vere (riempiti dopo il caricamento)
const LUCI_NOTTE = [];   // materiali che di notte si accendono molto (aloni, pozze di luce)
function trameFerrari() {
  const N = 512;
  // pannelli rossi verniciati: giunti sottili e leggerissima «buccia d'arancia»
  const rossoH = pixel(N, N, (x, y) => { const g = (x % 256 < 3 || y % 512 < 3) ? 0 : 1; const n = tfbm(x / 6, y / 6, N / 6, 41, 2) * 0.06; return [255 * (g * (0.92 + n)), 0, 0]; });
  const rossoC = pixel(N, N, (x, y) => { const giunto = x % 256 < 3 || y % 512 < 3; const n = tfbm(x / 40, y / 40, N / 40, 42, 3); const k = giunto ? 0.45 : 0.93 + n * 0.09; return [198 * k, 16 * k, 24 * k]; });
  T.rossoF = tex(rossoC); T.rossoFN = tex(normaleDa(rossoH, 2.0), false);
  // pannelli bianchi compositi: giunti orizzontali ogni 1,5 m e verticali ogni 3 m (trama da 3 × 3 m)
  const biancoH = pixel(N, N, (x, y) => { const g = (x % 512 < 3 || y % 256 < 3) ? 0 : 1; return [255 * g, 0, 0]; });
  const biancoC = pixel(N, N, (x, y) => { const giunto = x % 512 < 3 || y % 256 < 3; const n = tfbm(x / 50, y / 50, N / 50, 43, 3); const k = giunto ? 0.62 : 0.95 + n * 0.05; return [244 * k, 243 * k, 239 * k]; });
  T.biancoF = tex(biancoC); T.biancoFN = tex(normaleDa(biancoH, 1.6), false);
  // marmo chiaro dell'ingresso a lastre grandi con venature
  const marmo = pixel(N, N, (x, y) => { const giunto = x % 256 < 2 || y % 256 < 2; const v = Math.abs(Math.sin((x * 0.6 + y * 0.35) / 22 + tfbm(x / 30, y / 30, N / 30, 44, 4) * 7)); const k = giunto ? 0.78 : 0.96 - Math.pow(1 - v, 18) * 0.18 + tfbm(x / 10, y / 10, N / 10, 45, 2) * 0.04; return [238 * k, 232 * k, 222 * k]; });
  T.marmoF = tex(marmo);
  // resina grigia lucida del pavimento interno
  T.resinaF = tex(pixel(256, 256, (x, y) => { const n = tfbm(x / 30, y / 30, 256 / 30, 46, 3); const v = 120 + n * 14; return [v, v + 1, v + 3]; }));
}
// mappa delle normali da un'altezza (canale rosso)
function normaleDa(c, forza) {
  const w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const H = (x, y) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  return pixel(w, h, (x, y) => { const dx = (H(x + 1, y) - H(x - 1, y)) * forza, dy = (H(x, y + 1) - H(x, y - 1)) * forza; const l = Math.hypot(dx, dy, 1); return [(-dx / l * 0.5 + 0.5) * 255, (dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255]; });
}
// pozza di luce (additiva) appoggiata a terra o su un muro
let TEX_POZZA = null;
function pozza(g, w, d, x, y, z, colore = 0xffe2b8, int = 1, ruota = null, forma = 'rett') {
  if (!TEX_POZZA) TEX_POZZA = { rett: tela(256, 256, (gg, W, H) => { const gr = gg.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, W, H); const g2 = gg.createLinearGradient(0, 0, W, 0); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.12, 'rgba(0,0,0,0)'); g2.addColorStop(0.88, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)'); gg.globalCompositeOperation = 'destination-out'; gg.fillStyle = g2; gg.fillRect(0, 0, W, H); }), tonda: tela(128, 128, (gg, W) => { const gr = gg.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, W, W); }) };
  const m = new THREE.MeshBasicMaterial({ map: TEX_POZZA[forma], color: colore, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  m.userData.notte = int; LUCI_NOTTE.push(m);
  const p = mesh(new THREE.PlaneGeometry(w, d), m, g, x, y, z, 0, false); p.castShadow = false; p.receiveShadow = false; p.renderOrder = 5;
  if (ruota) p.rotation.set(ruota[0], ruota[1], ruota[2]); else p.rotation.x = -Math.PI / 2;
  p.userData.nonFondere = true; return p;
}
MUSEI.ferrari = function (g, l) {
  trameFerrari();
  const S = 1.3, W = l.w, HW = 11.2, HC = 13.4, PR = 4.6;       // larghezza, altezza ali, altezza blocco centrale, profondità sotto le ali
  const xc = 12.4, xp = W / 2 - 3.4;                              // metà larghezza del blocco centrale; filo interno dei pilastri bianchi
  const rosso = new THREE.MeshPhysicalMaterial({ map: ripeti(T.rossoF, 1, 1), normalMap: ripeti(T.rossoFN, 1, 1), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.32, metalness: 0.1, clearcoat: 0.55, clearcoatRoughness: 0.18 }); rosso.userData.tile = 2.6;
  const bianco = new THREE.MeshStandardMaterial({ map: ripeti(T.biancoF, 1, 1), normalMap: ripeti(T.biancoFN, 1, 1), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.42, metalness: 0.05 }); bianco.userData.tile = 3;
  const alu = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.28, metalness: 0.85 });
  const telaio = new THREE.MeshStandardMaterial({ color: 0x2c2e32, roughness: 0.32, metalness: 0.8 });
  const vetro = new THREE.MeshPhysicalMaterial({ color: 0xc8d8e2, roughness: 0.02, metalness: 0.0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 0.7, clearcoat: 0.5, clearcoatRoughness: 0.05, side: THREE.DoubleSide });
  const marmo = new THREE.MeshStandardMaterial({ map: ripeti(T.marmoF, 1, 1), roughness: 0.22, metalness: 0.05, envMapIntensity: 1.2 }); marmo.userData.tile = 5;
  const add = (geo, mat, x, y, z, ry = 0, ombra = true) => mesh(geo, mat, g, x, y, z, ry, ombra);
  // ---- corpo dietro le sale (due grandi saloni in profondità, come nella vista a 3/4)
  for (const s of [-1, 1]) box(xp - xc, HW, l.prof - 11.2, bianco, g, s * (xc + xp) / 2, HW / 2, -11.2 - (l.prof - 11.2) / 2);   // dietro le sale delle ali
  box(2 * xc, HC, l.prof - 17, bianco, g, 0, HC / 2, -17 - (l.prof - 17) / 2);                                                   // dietro la sala centrale
  box(2 * xp + 0.2, 0.25, l.prof + 0.4, alu, g, 0, HW + 0.12, -l.prof / 2);                 // scossalina in cima
  // fianco: fascia rossa alta, vetrata del secondo salone, alette rosse
  for (const s of [-1, 1]) {
    box(0.5, 3.0, l.prof - 14, rosso, g, s * (xp + 0.25), HW - 1.5, -14 - (l.prof - 14) / 2);
    vetrataFianco(g, s * (xp + 0.52), -22, 0.4, HW - 3.4, 13, s);
    for (let k = 0; k < 4; k++) box(0.5, HW - 3.4, 0.6, rosso, g, s * (xp + 0.75), (HW - 3.4) / 2 + 0.4, -15.5 - k * 4.4);
  }
  // ---- pilastri bianchi alle estremità (più alti, con smusso e zoccolo)
  for (const s of [-1, 1]) {
    box(3.4, HW + 0.8, l.prof + 1.2, bianco, g, s * (W / 2 - 1.7), (HW + 0.8) / 2, -l.prof / 2 + 0.6);
    box(3.5, 0.4, 0.15, alu, g, s * (W / 2 - 1.7), HW + 0.85, 1.25, 0, false);
    box(3.6, 0.35, l.prof + 1.4, MAT.grigioChiaro, g, s * (W / 2 - 1.7), 0.17, -l.prof / 2 + 0.6);
  }
  // ---- ali: fascia rossa a pannelli sopra, vetrata a tutta altezza sotto
  for (const s of [-1, 1]) {
    const x0 = xc, x1 = xp, cx = s * (x0 + x1) / 2, lw = x1 - x0;
    box(lw, 3.3, 1.1, rosso, g, cx, HW - 1.65, -0.15);
    box(lw, 0.12, 0.6, alu, g, cx, HW - 3.36, 0.15, 0, false);                                 // gocciolatoio sotto la fascia
    // vetrata: lastre grandi, montanti profilati, zoccolo bianco
    const vy0 = 0.45, vh = HW - 3.3 - vy0, vz = -0.75;
    const v = add(new THREE.PlaneGeometry(lw, vh), vetro, cx, vy0 + vh / 2, vz, 0, false); v.renderOrder = 2; v.castShadow = false;
    const nb = Math.round(lw / 3.1);
    for (let i = 0; i <= nb; i++) { const x = cx - lw / 2 + i * lw / nb; box(0.14, vh, 0.32, telaio, g, x, vy0 + vh / 2, vz + 0.05, 0, false); box(0.06, vh, 0.06, alu, g, x, vy0 + vh / 2, vz + 0.22, 0, false); }
    box(lw, 0.14, 0.34, telaio, g, cx, vy0 + vh - 0.07, vz + 0.05, 0, false);
    box(lw + 0.1, vy0, 0.9, bianco, g, cx, vy0 / 2, -0.4);
    // sala dietro la vetrata (profonda 10 m): pareti bianche e rosse, pannelli per decennio, binari di faretti
    salaFerrari(g, cx, lw - 0.3, vh + 0.1, vz - 0.05, 10, s < 0 ? [['ANNI \'50', 'foto_a601', 'Ascari, Ferrari 375 · Monza 1950'], ['ANNI \'60', 'foto_754e', 'Surtees · Zandvoort 1964'], ['ANNI \'70', 'foto_cc81', 'Regazzoni, 312 B3 · Brands Hatch 1974']] : [['ANNI \'90', 'foto_48cf', 'Mansell · Phoenix 1990'], ['ANNI 2000', 'foto_1160', 'Räikkönen, F2007 · Spa 2007'], ['ANNI 2010', 'foto_8669', 'Alonso, F2012 · Montréal 2012']], s < 0 ? [0, 1] : [3, 4]);
    // luce che esce dalla vetrata la sera, sul marciapiede davanti
    pozza(g, lw * 1.05, 8, cx, 0.12, 4.0, 0xfff1dc, 0.85);
    // aiuola di fiori rossi davanti a ogni vetrata, bassa (non copre la vista)
    aiuola(g, cx, 2.2, lw - 2, 1.6, 'rossi', true);
  }
  // ---- blocco centrale: pilastri rossi, fascia alta con la scritta, grigliato dei pannelli
  box(2 * xc, HC - 8.6, 1.9, rosso, g, 0, 8.6 + (HC - 8.6) / 2, 0.05);
  for (const s of [-1, 1]) box(xc - 8.2, 8.6, 1.9, rosso, g, s * (8.2 + (xc - 8.2) / 2), 4.3, 0.05);
  box(2 * xc + 0.2, 0.22, 2.1, alu, g, 0, HC + 0.11, 0.05, 0, false);
  // lettere FERRARI in rilievo (corsivo), bianche; di sera retroilluminate
  letteraFerrari(g, 0, 10.75, 1.02);
  // ---- pensilina bianca sporgente con faretti incassati
  const pe = new THREE.Group(); g.add(pe);
  box(27.6, 0.7, 5.6, bianco, pe, 0, 7.75, 2.75);
  box(27.8, 0.16, 0.12, alu, pe, 0, 7.42, 5.58, 0, false); box(27.8, 0.16, 0.12, alu, pe, 0, 8.12, 5.58, 0, false);
  const faretto = new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xfff0d6, emissiveIntensity: 0.8, roughness: 0.3 }); faretto.userData.eiGiorno = 0.8; VIVI.insegne.push(faretto);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) { const x = -11.2 + i * 2.8, z = 1.6 + j * 2.4; const f = add(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14), faretto, x, 7.38, z, 0, false); f.castShadow = false; pozza(g, 2.6, 2.6, x, 0.13, z, 0xfff0d8, 0.7, null, 'tonda'); }
  // ---- ingresso: vetrata a moduli, traverso alto, porte scorrevoli con maniglioni
  const ey0 = 0, eh = 7.4, ez = -0.35;
  const ve = add(new THREE.PlaneGeometry(16.4, eh), vetro, 0, eh / 2, ez, 0, false); ve.renderOrder = 2; ve.castShadow = false;
  for (let i = 0; i <= 8; i++) { const x = -8.2 + i * 2.05; box(0.13, eh, 0.3, telaio, g, x, eh / 2, ez + 0.05, 0, false); }
  box(16.4, 0.16, 0.3, telaio, g, 0, 5.9, ez + 0.05, 0, false); box(16.4, 0.16, 0.3, telaio, g, 0, 0.08, ez + 0.05, 0, false);
  for (const s of [-1, 1]) { box(0.05, 1.6, 0.05, alu, g, s * 0.35, 1.25, ez + 0.3, 0, false); box(0.05, 3.2, 0.06, telaio, g, s * 4.1, 1.6, ez + 0.12, 0, false); }
  box(8.3, 0.12, 0.3, telaio, g, 0, 3.25, ez + 0.05, 0, false);
  for (const s of [-1, 1]) box(xc - 8.1, HW, 16, bianco, g, s * (8.1 + (xc - 8.1) / 2), HW / 2, -1 - 8);
  salaFerrari(g, 0, 16.2, eh + 0.2, ez - 0.05, 16, [['ANNI \'80', 'foto_94a3', 'Pironi, 126C2 · Zandvoort 1982'], ['DAL 2018', 'foto_56a3', 'Vettel, SF71H · 2018'], ['OGGI', 'foto_cbe0', 'Hamilton, SF-25 · Suzuka 2025']], [2], true);
  pozza(g, 17, 9, 0, 0.125, 4.5, 0xfff1dc, 1.0);
  // ---- piazzale d'ingresso in marmo, gradino e soglia
  rett(29, 7.5, 0.035, marmo, 5, g, 0, 3.6);
  box(29.2, 0.12, 0.3, MAT.grigioChiaro, g, 0, 0.06, 7.35, 0, false);
  // ---- luci a terra che lavano i pilastri bianchi e rossi (si vedono la sera)
  for (const x of [-(W / 2 - 1.7), W / 2 - 1.7, -10.3, 10.3]) { pozza(g, 3.4, HW, x, HW / 2 + 0.2, (Math.abs(x) > 15 ? 1.22 : 1.02), 0xffe4c0, 0.55, [0, 0, Math.PI]); box(0.4, 0.12, 0.4, MAT.ghisa, g, x, 0.06, Math.abs(x) > 15 ? 1.6 : 1.4, 0, false); }
  // ---- lampioni d'epoca ai lati e cipressi agli angoli, come nella tavola
  for (const s of [-1, 1]) { cipresso(g, s * (W / 2 + 1.4), 1.6); cipresso(g, s * (xc + 3.2), 1.9); }
  l.ostacolo = { hw: W / 2, hd: l.prof / 2 + 0.6, cz: -l.prof / 2 + 0.6 };
  for (const s of [-1, 1]) ostBox(g, s * 10.3, 0.05, 2.1, 1.0);
};
// sala dietro una vetrata: pavimento in resina lucida, pareti bianche/rosse, pannelli per decennio, binari di faretti, pedane con le monoposto vere
function salaFerrari(g, cx, w, h, zf, prof, decenni, auto, centrale = false) {
  const zc = zf - prof / 2;
  const resina = new THREE.MeshStandardMaterial({ map: ripeti(T.resinaF, w / 4, prof / 4), roughness: 0.1, metalness: 0.1, envMapIntensity: 1.4, emissive: 0x777777, emissiveMap: ripeti(T.resinaF, w / 4, prof / 4), emissiveIntensity: 0.25 });
  resina.userData.eiGiorno = 0.25; VIVI.interni.push(resina);
  interno(mesh(new THREE.PlaneGeometry(w, prof).rotateX(-Math.PI / 2), resina, g, cx, 0.03, zc, 0, false));
  const disegnaFondo = (gg, W, H, immagini) => {
    gg.fillStyle = '#f4f2ee'; gg.fillRect(0, 0, W, H);
    gg.fillStyle = '#c8141a'; gg.fillRect(0, H * 0.7, W, H * 0.05);
    decenni.forEach(([t, f, cap], i) => {
      const pw = W / decenni.length, x = i * pw + pw * 0.08, fw = pw * 0.84, fy = H * 0.12, fh = H * 0.46;
      gg.fillStyle = '#1d1e20'; gg.fillRect(x - 4, fy - 4, fw + 8, fh + 8);
      const im = immagini && immagini[i];
      if (im) { const r = Math.max(fw / im.width, fh / im.height), iw = im.width * r, ih = im.height * r; gg.save(); gg.beginPath(); gg.rect(x, fy, fw, fh); gg.clip(); gg.filter = 'grayscale(1) contrast(1.1)'; gg.drawImage(im, x + (fw - iw) / 2, fy + (fh - ih) / 2, iw, ih); gg.restore(); gg.filter = 'none'; }
      gg.fillStyle = '#c8141a'; gg.fillRect(x, fy + fh + 6, fw * 0.3, H * 0.012);
      gg.fillStyle = '#1b1b1b'; gg.textAlign = 'left'; gg.textBaseline = 'top'; adatta(gg, t, '700 #px "Barlow Condensed"', fw, H * 0.06); gg.fillText(t, x, fy + fh + H * 0.03);
      gg.fillStyle = '#55524c'; adatta(gg, cap, '500 #px "Barlow"', fw, H * 0.032); gg.fillText(cap, x, fy + fh + H * 0.1);
    });
  };
  const texF = tela(2048, Math.round(2048 * h / w), (gg, W, H) => disegnaFondo(gg, W, H, null));
  const fondo = matInterno({ map: texF, ei: 0.6 });
  Promise.all(decenni.map(([, f]) => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.onerror = () => r(null); im.src = '../../musei/ferrari-v1/' + f + '.webp'; }))).then(imm => { const c = texF.image; disegnaFondo(c.getContext('2d'), c.width, c.height, imm); texF.needsUpdate = true; sporco = true; });
  interno(mesh(new THREE.PlaneGeometry(w, h), fondo, g, cx, h / 2, zf - prof, 0, false));
  const lati = matInterno({ map: tela(512, 256, (gg, W, H) => { gg.fillStyle = '#f4f2ee'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#c8141a'; gg.fillRect(W * 0.55, 0, W * 0.45, H); }), ei: 0.85 });
  for (const s of [-1, 1]) interno(mesh(new THREE.PlaneGeometry(prof, h), lati, g, cx + s * w / 2, h / 2, zc, -s * Math.PI / 2, false));
  const soff = matInterno({ color: 0xf6f6f4, ei: 1.0 }); interno(mesh(new THREE.PlaneGeometry(w, prof).rotateX(Math.PI / 2), soff, g, cx, h, zc, 0, false));
  // binari di faretti
  const binario = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.6 });
  const spot = matInterno({ color: 0xffffff, ei: 2.2 });
  for (let r = 0; r < 3; r++) { const z = zf - 1.6 - r * (prof - 2.5) / 2; interno(box(w - 1, 0.06, 0.08, binario, g, cx, h - 0.3, z, 0, false)); for (let i = 0; i < Math.floor(w / 1.6); i++) { const x = cx - w / 2 + 0.8 + i * 1.6; interno(box(0.12, 0.22, 0.12, binario, g, x, h - 0.45, z, 0, false)); interno(mesh(new THREE.CircleGeometry(0.05, 8).rotateX(Math.PI / 2), spot, g, x, h - 0.57, z, 0, false)); } }
  // pedane bianche con anello luminoso; le monoposto arrivano dopo (caricamento)
  const ped = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.25, metalness: 0.05 });
  const led = matInterno({ color: 0xffffff, ei: 1.6 });
  auto.forEach((ai, i) => {
    const px = auto.length === 1 ? cx : cx + (i === 0 ? -w / 4 : w / 4), pz = zf - (centrale ? prof * 0.42 : prof * 0.5);
    interno(cil(2.7, 2.8, 0.34, ped, g, px, 0.17, pz, 40)); const an = interno(mesh(new THREE.TorusGeometry(2.76, 0.025, 4, 48), led, g, px, 0.33, pz, 0, false)); an.rotation.x = Math.PI / 2;
    const [wx, wz] = aMondo(g, px, pz); POSTI_AUTO.push({ x: wx, z: wz, y: 0.34, rot: g.rotation.y + (i % 2 ? -0.55 : 0.55) + Math.PI / 2, auto: AUTO_FERRARI[ai] });
  });
}
// scritta FERRARI in rilievo con il font di three (Helvetiker grassetto) inclinato in corsivo
let FONT_FERRARI = null;
const LETTERE = [];
function letteraFerrari(g, x, y, z) { LETTERE.push({ g, x, y, z }); }
async function costruisciLettere() {
  const { FontLoader } = await import('three/addons/loaders/FontLoader.js');
  const { TextGeometry } = await import('three/addons/geometries/TextGeometry.js');
  FONT_FERRARI = await new FontLoader().loadAsync('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json');
  for (const L of LETTERE) {
    const geo = new TextGeometry('FERRARI', { font: FONT_FERRARI, size: 2.55, depth: 0.32, curveSegments: 6, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 });
    geo.computeBoundingBox(); const bb = geo.boundingBox; geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, 0);
    geo.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0.2, 0, 0, 0));   // corsivo
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0.0 }); m.userData.eiGiorno = 0.0; m.userData.eiNotte = 1.6; LETTERE_MAT.push(m);
    const me = new THREE.Mesh(geo, m); me.position.set(L.x, L.y, L.z); me.castShadow = true; me.receiveShadow = true; L.g.add(me);
    // alone dietro le lettere (retroilluminazione)
    pozza(L.g, 17, 4.6, L.x, L.y, L.z - 0.01, 0xfff2e6, 0.9, [0, 0, 0], 'tonda');
  }
  await insegneInRilievo(TextGeometry);
}
// tutte le altre insegne: lettere in rilievo al posto della scritta piatta (colori veri di giorno, accese la sera)
async function insegneInRilievo(TextGeometry) {
  for (const I of INSEGNE3D) {
    if ([...I.testo].some(c => c !== ' ' && !FONT_FERRARI.data.glyphs[c])) continue;
    const size = I.h * 0.7, geo = new TextGeometry(I.testo, { font: FONT_FERRARI, size, depth: Math.max(0.06, size * 0.13), curveSegments: 4, bevelEnabled: true, bevelThickness: size * 0.015, bevelSize: size * 0.012, bevelSegments: 1 });
    geo.computeBoundingBox(); let bb = geo.boundingBox; geo.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, -size * 0.05);
    if (I.corsivo) geo.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0.2, 0, 0, 0));
    geo.computeBoundingBox(); bb = geo.boundingBox; const lw = bb.max.x - bb.min.x; if (lw > I.w * 0.97) geo.scale(I.w * 0.97 / lw, 1, 1);
    const col = new THREE.Color(I.colore), chiaro = col.getHSL({}).l > 0.45;
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.15, emissive: I.luce ? new THREE.Color(I.luce) : col.clone(), emissiveIntensity: 0 });
    m.userData.eiGiorno = I.luce ? (I.eiGiorno ?? 0.3) : 0.12; m.userData.eiNotte = chiaro || I.luce ? 1.1 : 0.2; VIVI.insegne.push(m);
    const me = new THREE.Mesh(geo, m); me.position.set(I.x, I.y, I.z); me.rotation.y = I.ry; me.castShadow = true; me.receiveShadow = true; I.g.add(me);
    if (I.piano.parent) I.piano.parent.remove(I.piano);
  }
}
const LETTERE_MAT = [];
// le monoposto vere nelle vetrine: si caricano quando ci si avvicina (così il telefono non scarica tutto all'inizio)
const GLB_CACHE = new Map(); let caricatore = null, inCarico = 0;
function caricaPosto(p) {
  if (p.stato) return p.prom; p.stato = 1; inCarico++;
  if (!caricatore) { caricatore = new GLTFLoader(); caricatore.setMeshoptDecoder(MeshoptDecoder); }
  if (!GLB_CACHE.has(p.auto.glb)) GLB_CACHE.set(p.auto.glb, caricatore.loadAsync(p.auto.glb));
  p.prom = GLB_CACHE.get(p.auto.glb).then(gl => {
    const v = gl.scene.clone(true);
    if (p.auto.scala) v.scale.setScalar(p.auto.scala);
    else {   // misura vera per epoca, muso lungo l'asse x
      const bb0 = new THREE.Box3().setFromObject(v), sz = bb0.getSize(new THREE.Vector3());
      if (sz.z > sz.x) v.rotation.y = Math.PI / 2;
      v.scale.setScalar(lungEpoca(p.auto.anno || 2000) / Math.max(sz.x, sz.z, 1e-6));
    }
    const bb = new THREE.Box3().setFromObject(v), c = bb.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); g.add(v); v.position.set(-c.x, -bb.min.y, -c.z);
    g.position.set(p.x, p.y * (p.scalaPedana || 1) + (p.yBase || 0), p.z); g.rotation.y = p.rot; g.userData.nonFondere = true;
    v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; if (o.material) o.material.envMapIntensity = 1.3; } });
    scene.add(g); p.obj = g; p.stato = 2; sporco = true;
  }).catch(e => { console.warn('monoposto non caricata', p.auto.glb, e); p.stato = 3; }).finally(() => inCarico--);
  return p.prom;
}
function vicinoAuto(raggio = 110) {
  for (const p of POSTI_AUTO) if (p.stato === 2 && p.obj && Math.hypot(p.x - pos.x, p.z - pos.z) > 200) { scene.remove(p.obj); p.obj.traverse(o => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } } }); p.obj = null; p.stato = 0; GLB_CACHE.delete(p.auto.glb); }   // lontane: si liberano (memoria del telefono)
  const pr = []; for (const p of POSTI_AUTO) if (p.auto && Math.hypot(p.x - pos.x, p.z - pos.z) < raggio && (p.stato || inCarico < 3)) pr.push(caricaPosto(p)); return Promise.all(pr); }
async function caricaAutoFerrari() { vicinoAuto(); }

// ------------------------------------------------------------------ VETRINE VERE IN TUTTI I MUSEI (v3, dalla prova finale Ferrari)
// Dietro le vetrate: le foto d'archivio dei musei veri sulla parete di fondo e le monoposto 3D vere sulle pedane.
// Foto e modelli si leggono dal sito dei musei (stessi file già pubblicati lì, niente copie nuove).
// I modelli di Lotus, Brabham, Tyrrell e pionieri nei musei sono cifrati: lì restano le monoposto disegnate.
const MU = '../../musei/';
const CATALOGO = {
  mercedes: { dir: 'mercedes-v3', auto: [['auto_w196', 1954, 'Mercedes W196'], ['auto_w05', 2014, 'Mercedes F1 W05']],
    foto: [['foto_fangio54', 'Fangio, W196 · Nürburgring 1954'], ['foto_w05', 'La F1 W05 Hybrid · 2014'], ['foto_antonelli26', 'Antonelli, W17 · Shanghai 2026']] },
  mclaren: { dir: 'mclaren-v2', auto: [['auto_mp45', 1989, 'McLaren MP4/5'], ['auto_mp423', 2008, 'McLaren MP4-23']],
    foto: [['foto_4fb1', 'Fittipaldi, M23 · Goodwood 2014'], ['foto_f086', 'Prost e Senna · Imola 1989'], ['foto_17a8', 'Senna, MP4/6 · Phoenix 1991']] },
  williams: { dir: 'williams-v3', auto: [['auto_fw14', 1992, 'Williams FW14'], ['auto_fw19', 1997, 'Williams FW19']],
    foto: [['foto_b6_jones_p8', 'Alan Jones, FW07 · Monaco 1979'], ['foto_ax_1982', 'Rosberg · Gran Bretagna 1982'], ['foto_rc_s18a_piquet_fw11b_nec', 'La FW11B di Piquet']] },
  redbull: { dir: 'redbull-v3', auto: [['auto_rb6', 2010, 'Red Bull RB6'], ['auto_rb19', 2023, 'Red Bull RB19']],
    foto: [['foto_ax_2010', 'Vettel, RB6 · Abu Dhabi 2010'], ['foto_ax_2011', 'Vettel, RB7 · Montréal 2011'], ['foto_ax_2012', 'Vettel, RB8 · Suzuka 2012']] },
  renault: { dir: 'renault-v1', auto: [['auto_r25', 2005, 'Renault R25'], ['auto_r26', 2006, 'Renault R26']],
    foto: [['foto_rs10', 'Jabouille, RS10 · 1979'], ['foto_r26', 'Fisichella, R26 · 2006'], ['foto_motore', 'Motore Renault di F1']] },
  benetton: { dir: 'benetton-v7', auto: [['auto_b186', 1986, 'Benetton B186'], ['auto_b190', 1990, 'Benetton B190']], foto: [] },
  brawn: { dir: 'brawn-v1', auto: [['auto_bgp001', 2009, 'Brawn BGP 001']], foto: [] },
  vincitori: { dir: 'vincitrici-v2', auto: [['auto_ra272', 1965, 'Honda RA272'], ['auto_ej12', 2002, 'Jordan EJ12']],
    foto: [['foto_porsche', 'Bonnier, Porsche 804 · 1962'], ['foto_eagle', 'La Eagle Mk1 · Goodwood 2018'], ['foto_march', 'Peterson, March · Zandvoort 1976']] },
  lotus: { dir: 'lotus-v1', auto: [], foto: [['foto_indy1965', 'Clark e Chapman · Indianapolis 1965'], ['foto_chapman_cuffie', 'Colin Chapman ai box'], ['foto_hethel', 'Hethel, la sede della Lotus']] },
  brabham: { dir: 'brabham-v1', auto: [], foto: [['foto_jack1966', 'Jack Brabham · Olanda 1966'], ['foto_piquet1980', 'Piquet, BT49 · Monaco 1980'], ['foto_bt19', 'La BT19 oggi · Adelaide 2026']] },
  tyrrell: { dir: 'tyrrell-v1', auto: [], foto: [['foto_ken1973', 'Ken Tyrrell · Zolder 1973'], ['foto_ken_p34', 'Ken Tyrrell con la sei ruote']] },
  pionieri: { dir: 'pionieri-v1', auto: [], foto: [['foto_vanwall_moss', 'Moss, Vanwall · Zandvoort 1958'], ['foto_cooper_moss', 'Moss, Cooper · Zandvoort 1959'], ['foto_brm', 'La BRM V16']] },
};
// lunghezza vera (circa) per epoca: i modelli arrivano con scale diverse, li porto tutti alla misura giusta
const lungEpoca = (a) => a < 1961 ? 4.0 : a < 1970 ? 3.9 : a < 1983 ? 4.4 : a < 1995 ? 4.5 : a < 2009 ? 4.6 : a < 2017 ? 5.1 : a < 2026 ? 5.6 : 5.4;
let MUSEO_CORRENTE = null;
const GIA_ALLESTITO = new Set();
// immagini d'archivio: le carico una volta sola
const IMM_CACHE = new Map();
function immagine(src) { if (!IMM_CACHE.has(src)) IMM_CACHE.set(src, new Promise(r => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => r(im); im.onerror = () => r(null); im.src = src; })); return IMM_CACHE.get(src); }
// cornici con le foto sopra il disegno della parete di fondo
function fondoConFoto(fondo, cat, chiaro = true) {
  const foto = cat.foto.slice(0, 3);
  const disegna = (gg, W, H, imm) => {
    fondo(gg, W, H);
    const n = foto.length, fw = Math.min(W * 0.26, W / n * 0.8), fh = Math.min(H * 0.42, fw * 0.66), fy = H * 0.14;
    foto.forEach(([f, cap], i) => {
      const cx = W * (i + 0.5) / n, x = cx - fw / 2;
      gg.fillStyle = '#1d1e20'; gg.fillRect(x - 5, fy - 5, fw + 10, fh + 10);
      const im = imm && imm[i];
      if (im) { const r = Math.max(fw / im.width, fh / im.height), iw = im.width * r, ih = im.height * r; gg.save(); gg.beginPath(); gg.rect(x, fy, fw, fh); gg.clip(); gg.drawImage(im, x + (fw - iw) / 2, fy + (fh - ih) / 2, iw, ih); gg.restore(); }
      else { gg.fillStyle = '#3a3b3e'; gg.fillRect(x, fy, fw, fh); }
      gg.fillStyle = chiaro ? 'rgba(255,255,255,0.92)' : 'rgba(20,20,22,0.85)'; gg.fillRect(x - 5, fy + fh + 8, fw + 10, H * 0.075);
      gg.fillStyle = chiaro ? '#2a2826' : '#f2f0ea'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, cap, '600 #px "Barlow Condensed"', fw, H * 0.045); gg.fillText(cap, cx, fy + fh + 8 + H * 0.0375);
    });
  };
  return { disegna, carica: (tex) => Promise.all(foto.map(([f]) => immagine(MU + cat.dir + '/' + f + '.webp'))).then(imm => { if (!imm.some(Boolean)) return; const c = tex.image; disegna(c.getContext('2d'), c.width, c.height, imm); tex.needsUpdate = true; sporco = true; }) };
}
// binari di faretti nel soffitto delle vetrine
function binariFaretti(g, x, y, z, w, file = 2, passo = 1.6) {
  const binario = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.6 });
  const spot = matInterno({ color: 0xffffff, ei: 2.2 });
  for (let r = 0; r < file; r++) { const zz = z - r * 2.2; interno(box(w - 1, 0.06, 0.08, binario, g, x, y - 0.3, zz, 0, false)); for (let i = 0; i < Math.floor((w - 1) / passo); i++) { const xx = x - w / 2 + 0.8 + i * passo; interno(box(0.12, 0.2, 0.12, binario, g, xx, y - 0.44, zz, 0, false)); interno(mesh(new THREE.CircleGeometry(0.05, 8).rotateX(Math.PI / 2), spot, g, xx, y - 0.55, zz, 0, false)); } }
}
// pedana bianca con anello luminoso e posto per la monoposto vera
function pedanaVera(g, px, py, pz, r, rotLocale, auto) {
  const ped = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.25, metalness: 0.05 });
  const led = matInterno({ color: 0xffffff, ei: 1.6 });
  interno(cil(r, r + 0.1, 0.3, ped, g, px, py + 0.15, pz, 40));
  const an = interno(mesh(new THREE.TorusGeometry(r + 0.06, 0.025, 4, 48), led, g, px, py + 0.29, pz, 0, false)); an.rotation.x = Math.PI / 2;
  const [wx, wz] = aMondo(g, px, pz);
  POSTI_AUTO.push({ x: wx, z: wz, y: py + 0.3, yBase: g.position.y, rot: g.rotation.y + rotLocale, auto, scalaPedana: g.scale.x });
}
function autoDaCatalogo(cat, i) { const a = cat.auto[i]; return a ? { glb: MU + cat.dir + '/' + a[0] + '.glb', anno: a[1], nome: a[2] } : null; }

// ------------------------------------------------------------------ NUOVI: MUSEO DEI CASCHI, RUOTA PANORAMICA, MURO DELLE SQUADRE (v3)
const RUOTE = [];
// --- MUSEO DEI CASCHI (tavola approvata 12/12): un grande casco inclinato in avanti, la visiera a terra fa da vetrina.
// Giallo con fascia verde (la scritta) e fascia blu; nessun nome di pilota, nessuno sponsor.
MUSEI.caschi = function (g, l) {
  const RX = 8.6, RY = 9.2, RZ = 11.2, CY = 5.6, CZ = -11.2;   // ellissoide: largo 17 m, alto ~15 m, lungo ~22 m
  const giallo = new THREE.Color(0xf7d117), verde = new THREE.Color(0x14934a), blu = new THREE.Color(0x1e3f9c), bianco = new THREE.Color(0xf4f4f0);
  // fasce per elevazione (gradi): verde con la scritta, filetti bianchi, blu sotto, poi giallo; una seconda fascia blu in basso
  const fasce = [[14, 25, verde], [13.2, 14, bianco], [25, 25.8, bianco], [8.5, 13.2, blu], [-26, -19, blu], [-27, -26, bianco], [-19, -18, bianco]];
  const colEl = (el) => { for (const [a, b, c] of fasce) if (el >= a && el < b) return c; return giallo; };
  const geo = new THREE.SphereGeometry(1, 96, 64); const pz = geo.attributes.position, col = new Float32Array(pz.count * 3);
  for (let i = 0; i < pz.count; i++) { const x = pz.getX(i), y = pz.getY(i), z = pz.getZ(i); const el = Math.asin(Math.max(-1, Math.min(1, y))) * 180 / Math.PI; const c = colEl(el); col.set([c.r, c.g, c.b], i * 3); pz.setXYZ(i, x * RX, y * RY, z * RZ); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  // la parte davanti-in-basso del guscio è aperta: lì c'è la visiera
  const dentroVisiera = (x, y, z) => { const az = Math.atan2(x / RX, z / RZ) * 180 / Math.PI, el = Math.asin(y / RY) * 180 / Math.PI; return Math.abs(az) < 47 && el < 7 && el > -50 && z > 0; };
  { const idx = geo.index.array, nuovo = []; for (let i = 0; i < idx.length; i += 3) { let tutti = true; for (let k = 0; k < 3; k++) { const j = idx[i + k]; if (!dentroVisiera(pz.getX(j), pz.getY(j), pz.getZ(j))) tutti = false; } if (!tutti) nuovo.push(idx[i], idx[i + 1], idx[i + 2]); } geo.setIndex(nuovo); }
  const lacca = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const guscio = mesh(geo, lacca, g, 0, CY, CZ, 0, true); guscio.userData.nonFondere = true;
  // visiera: vetro fumé leggermente fuori dal guscio, con guarnizione nera
  const visGeo = (k, a0, a1, e0, e1) => { const gg = new THREE.SphereGeometry(1, 64, 32, Math.PI / 2 + a0 * Math.PI / 180, (a1 - a0) * Math.PI / 180, Math.PI / 2 - e1 * Math.PI / 180, (e1 - e0) * Math.PI / 180); const p = gg.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * RX * k, p.getY(i) * RY * k, p.getZ(i) * RZ * k); gg.computeVertexNormals(); return gg; };
  const nero = M({ color: 0x0d0d0e, roughness: 0.35 });
  // guarnizione nera: solo il bordo della visiera (tubo lungo il contorno)
  { const P3 = (a, e, k = 1.03) => { const ar = a * Math.PI / 180, er = e * Math.PI / 180; return new THREE.Vector3(Math.sin(ar) * Math.cos(er) * RX * k, CY + Math.sin(er) * RY * k, CZ + Math.cos(ar) * Math.cos(er) * RZ * k); };
    const bordo = []; for (let e = -45; e <= 6; e += 3) bordo.push(P3(-47, e)); for (let a = -47; a <= 47; a += 4) bordo.push(P3(a, 6 + 2 * Math.cos(a / 47 * Math.PI / 2))); for (let e = 6; e >= -45; e -= 3) bordo.push(P3(47, e));
    const gu = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(bordo), 160, 0.32, 8), nero, g, 0, 0, 0, 0, false); gu.userData.nonFondere = true; }
  const vetroV = new THREE.MeshPhysicalMaterial({ color: 0x3a4148, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.28, envMapIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false });
  const vi = mesh(visGeo(1.02, -47, 47, -50, 8), vetroV, g, 0, CY, CZ, 0, false); vi.renderOrder = 2; vi.castShadow = false; vi.userData.nonFondere = true;
  // montanti della visiera (pochi, sottili) e porte d'ingresso a terra
  for (const a of [-31, -15, 15, 31]) { const pts = []; for (let e = -42; e <= 7; e += 3) { const ar = a * Math.PI / 180, er = e * Math.PI / 180; pts.push(new THREE.Vector3(Math.sin(ar) * Math.cos(er) * RX * 1.025, CY + Math.sin(er) * RY * 1.025, CZ + Math.cos(ar) * Math.cos(er) * RZ * 1.025)); } const tb = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.07, 5), nero, g, 0, 0, 0, 0, false); tb.userData.nonFondere = true; }
  const zf = CZ + RZ * Math.cos(Math.asin(-CY / RY)) * 1.02;   // dove la visiera tocca terra (davanti)
  box(7.2, 0.18, 0.4, nero, g, 0, 4.0, zf - 0.6, 0, false); for (const s of [-1, 0, 1]) box(0.14, 4.0, 0.3, nero, g, s * 3.55, 2.0, zf - 0.6, 0, false);
  const porte = mesh(new THREE.PlaneGeometry(7.0, 3.9), MAT.vetro, g, 0, 1.95, zf - 0.62, 0, false); porte.renderOrder = 2;
  // spoiler posteriore in cima, prese d'aria davanti in alto
  const sp = box(6.5, 0.35, 2.6, giallo.getHex ? M({ color: 0xf7d117, roughness: 0.25 }) : MAT.bianco, g, 0, CY + RY * 0.86, CZ - RZ * 0.5); sp.rotation.x = -0.35;
  for (const s of [-1, 1]) box(0.3, 1.2, 1.6, M({ color: 0xf7d117, roughness: 0.25 }), g, s * 2.9, CY + RY * 0.78, CZ - RZ * 0.52);
  for (const s of [-1, 1]) { const pr = box(1.6, 0.25, 0.9, nero, g, s * 2.2, CY + RY * 0.93, CZ + RZ * 0.3); pr.rotation.x = 0.45; }
  // scritta «MUSEO DEI CASCHI» sulla fascia verde: tronco di cono che segue il guscio, solo davanti
  const e0 = 15 * Math.PI / 180, e1 = 24 * Math.PI / 180;
  const tx = scritta('MUSEO DEI CASCHI', { w: 2048, h: 192, size: 150, colore: '#ffffff', font: '700 #px "Barlow Condensed"', spaz: 10 });
  const mScr = new THREE.MeshStandardMaterial({ map: tx, transparent: true, alphaTest: 0.3, roughness: 0.3, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0 }); mScr.userData.eiGiorno = 0.0001; mScr.userData.eiNotte = 1.6; VIVI.insegne.push(mScr);
  const cono = new THREE.CylinderGeometry(Math.cos(e1) * RX * 1.012, Math.cos(e0) * RX * 1.012, (Math.sin(e1) - Math.sin(e0)) * RY, 64, 1, true, -1.05, 2.1);
  { const p = cono.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * RZ / RX); cono.computeVertexNormals(); }
  const sc = mesh(cono, mScr, g, 0, CY + (Math.sin(e0) + Math.sin(e1)) / 2 * RY, CZ, 0, false); sc.castShadow = false; sc.userData.nonFondere = true;
  // INTERNO visibile dalla visiera: sala tonda bianca, vetrine lungo la parete curva, 3 isole con le teche
  const rI = 7.0, CI = CZ + 0.6;
  interno(mesh(new THREE.CircleGeometry(rI, 48).rotateX(-Math.PI / 2), matInterno({ color: 0xcfd0d2, roughness: 0.12, ei: 0.35 }), g, 0, 0.05, CI, 0, false));
  const muro = matInterno({ map: tela(2048, 256, (gg, W, H) => { gg.fillStyle = '#f6f5f2'; gg.fillRect(0, 0, W, H); for (let i = 0; i < 24; i++) { const x = i * W / 24; gg.fillStyle = '#e9e7e2'; gg.fillRect(x + 6, H * 0.18, W / 24 - 12, H * 0.62); gg.fillStyle = '#fffbe9'; gg.fillRect(x + 6, H * 0.18, W / 24 - 12, 5); } gg.fillStyle = '#1e3f9c'; gg.fillRect(0, H * 0.92, W, H * 0.04); }), ei: 0.8 });
  muro.side = THREE.BackSide; interno(cil(rI, rI, 8.0, muro, g, 0, 4.0, CI, 48));
  interno(mesh(new THREE.CircleGeometry(rI, 48).rotateX(Math.PI / 2), matInterno({ color: 0xffffff, ei: 1.0 }), g, 0, 8.0, CI, 0, false));
  const ann = mesh(new THREE.TorusGeometry(rI * 0.6, 0.12, 6, 64), matInterno({ color: 0xffffff, ei: 2.4 }), g, 0, 7.9, CI, 0, false); ann.rotation.x = Math.PI / 2; interno(ann);
  // caschi generici (come nella tavola: nessun nome, nessuno sponsor) nelle vetrine e sulle isole
  const coloriCaschi = [[0xffffff, 0xd8141c], [0xf6c90e, 0x1e3f9c], [0x1b1b1b, 0xd8141c], [0x1e5bd8, 0xffffff], [0xd8141c, 0xffffff], [0xff8000, 0x1b1b1b], [0x14934a, 0xf6c90e], [0xffffff, 0x1e3f9c], [0xc0c0c0, 0x1b1b1b], [0xf6c90e, 0xd8141c]];
  const casco = (x, y, z, s, i, ry = 0) => { const [c1, c2] = coloriCaschi[i % coloriCaschi.length]; const gg = new THREE.Group(); gg.position.set(x, y, z); gg.rotation.y = ry; g.add(gg); gg.userData.nonFondere = true; const t = mesh(new THREE.SphereGeometry(s, 20, 14), matInterno({ color: c1, roughness: 0.25, ei: 0.25 }), gg, 0, 0, 0, 0, false); t.scale.set(0.9, 0.95, 1.08); const f = mesh(new THREE.SphereGeometry(s * 1.005, 20, 8, 0, Math.PI * 2, Math.PI * 0.32, Math.PI * 0.1), matInterno({ color: c2, roughness: 0.3, ei: 0.25 }), gg, 0, 0, 0, 0, false); f.scale.set(0.9, 0.95, 1.08); const v = mesh(new THREE.SphereGeometry(s * 1.01, 16, 6, -0.9, 1.8, Math.PI * 0.42, Math.PI * 0.16), M({ color: 0x15171a, roughness: 0.1, metalness: 0.4 }), gg, 0, 0, 0, 0, false); v.scale.set(0.9, 0.95, 1.08); interno(t); interno(f); interno(v); gg.traverse(o => { o.userData.nonFondere = true; }); return gg; };
  for (let i = 0; i < 18; i++) { const a = Math.PI * (0.62 + 0.76 * i / 17), x = Math.sin(a) * (rI - 0.6), z = CI + Math.cos(a) * (rI - 0.6); interno(box(0.9, 1.1, 0.7, matInterno({ color: 0xffffff, ei: 0.7 }), g, x, 0.55, z, a, false)); casco(x, 1.45, z, 0.24, i, a + Math.PI); }
  const vetroT = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.18, depthWrite: false });
  const isole = [[0, -3.0], [-3.2, 1.2], [3.2, 1.2]];
  isole.forEach(([x, dz], i) => { const z = CI + dz; interno(cil(1.3, 1.35, 0.9, M({ color: 0x1d1e20, roughness: 0.3 }), g, x, 0.45, z, 32)); const an2 = mesh(new THREE.TorusGeometry(1.34, 0.03, 4, 48), matInterno({ color: 0xfff2d8, ei: 2 }), g, x, 0.9, z, 0, false); an2.rotation.x = Math.PI / 2; interno(an2); const ca = casco(x, 1.35, z, 0.33, i * 3 + 1, Math.PI); VIVI.giranti.push(ca); const t = cil(0.75, 0.75, 1.3, vetroT, g, x, 1.55, z, 24); t.renderOrder = 2; t.castShadow = false; });
  // piazzale in pietra chiara, aiuole fiorite ai lati, luci a terra
  rett(30, 9, 0.03, MAT.pietra, 4, g, 0, zf + 3.6);
  for (const s of [-1, 1]) aiuola(g, s * 12.5, zf + 2.5, 4.5, 4.5, s < 0 ? 'mista' : 'gialli');
  for (const a of [-50, -25, 0, 25, 50]) { const ar = a * Math.PI / 180, x = Math.sin(ar) * (RX + 1.5), z = CZ + Math.cos(ar) * (RZ + 1.5); box(0.3, 0.12, 0.3, MAT.ghisa, g, x, 0.06, z, 0, false); pozza(g, 2.4, 9, x * 0.98, 4.6, z * 0.99 + (z > CZ ? -0.6 : 0.6), 0xfff0d6, 0.45, [0, ar, 0], 'rett'); }
  pozza(g, 14, 7, 0, 0.12, zf + 3.2, 0xfff3dc, 0.9);
  l.ostacolo = { hw: RX, hd: RZ * 0.95, cz: CZ };
};
VIALETTO.caschi = function (g, l, L) {   // viale in pietra chiara con le tre fasce dei colori del casco
  rett(10, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 10);
  [0xf7d117, 0x14934a, 0x1e3f9c].forEach((c, i) => rett(0.45, L - 2, 0.04, M({ color: c, roughness: 0.5 }), 1, g, -0.7 + i * 0.7, L / 2 + 0.5));
  for (const s of [-1, 1]) siepeBassa(g, s * 6.5, L / 2, 0.7, L - 3, 0.5);
};

// --- RUOTA PANORAMICA: 48 m, gira lentamente, cabine colorate; di sera il cerchio si accende di LED
MUSEI.ruota = function (g, l) {
  const R = 22.5, HUB = 25.5, ZC = -l.prof / 2, LARG = 3.2;
  const acciaio = M({ color: 0xe9ebee, roughness: 0.35, metalness: 0.6 });
  // gambe ad A su ogni lato
  for (const s of [-1, 1]) for (const k of [-1, 1]) { const x0 = k * 13, z0 = ZC + s * (LARG / 2 + 3.2); const dx = -x0, dy = HUB, dz = (ZC + s * (LARG / 2 + 0.3)) - z0, Lg = Math.hypot(dx, dy, dz); const gb = cil(0.42, 0.55, Lg, acciaio, g, x0 + dx / 2, dy / 2, z0 + dz / 2, 12); gb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize()); }
  const asse = cil(0.9, 0.9, LARG + 2.2, acciaio, g, 0, HUB, ZC, 20); asse.rotation.x = Math.PI / 2;
  // la ruota vera e propria (gira): due cerchi, raggi, traversi, cabine appese
  const ruota = new THREE.Group(); ruota.position.set(0, HUB, ZC); g.add(ruota); ruota.userData.nonFondere = true;
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3e0, emissiveIntensity: 0.0, roughness: 0.4 }); led.userData.eiGiorno = 0.0001; led.userData.eiNotte = 2.2; VIVI.insegne.push(led);
  for (const s of [-1, 1]) {
    const cer = new THREE.Mesh(new THREE.TorusGeometry(R, 0.32, 8, 160), acciaio); cer.position.z = s * LARG / 2; cer.castShadow = true; ruota.add(cer);
    const cl = new THREE.Mesh(new THREE.TorusGeometry(R + 0.4, 0.2, 5, 200), led); cl.position.z = s * (LARG / 2 + 0.05); ruota.add(cl);
    const cin = new THREE.Mesh(new THREE.TorusGeometry(R * 0.55, 0.18, 6, 96), acciaio); cin.position.z = s * LARG / 2; ruota.add(cin);
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; const r = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, R, 4), acciaio); r.position.set(Math.cos(a) * R / 2, Math.sin(a) * R / 2, s * LARG / 2 * 0.98); r.rotation.z = a - Math.PI / 2; ruota.add(r); }
  }
  const cabine = [], colCab = [0xd8141c, 0xff8000, 0x1e5bd8, 0x14934a, 0xf6c90e, 0xf4f4f2, 0x1b2a52, 0x2ee6c0];
  for (let i = 0; i < 32; i++) {
    const a = i / 32 * Math.PI * 2, tr = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, LARG + 0.6, 6), acciaio); tr.rotation.x = Math.PI / 2; tr.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); ruota.add(tr);
    const cab = new THREE.Group(); cab.position.copy(tr.position); ruota.add(cab);
    const corpo = new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 1.1, 4, 12), M({ color: colCab[i % colCab.length], roughness: 0.3, metalness: 0.2 })); corpo.rotation.z = Math.PI / 2; corpo.position.y = -1.9; corpo.scale.set(1, 1.15, 1.05); cab.add(corpo);
    const vetri = new THREE.Mesh(new THREE.CapsuleGeometry(1.02, 1.1, 4, 12, ), new THREE.MeshPhysicalMaterial({ color: 0x9fc6dc, roughness: 0.05, transparent: true, opacity: 0.55 })); vetri.rotation.z = Math.PI / 2; vetri.position.y = -1.6; vetri.scale.set(0.75, 1.17, 1.07); cab.add(vetri);
    const lc = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), led); lc.position.y = -0.95; cab.add(lc);
    const ap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 4), acciaio); ap.position.y = -0.45; cab.add(ap);
    cabine.push(cab);
  }
  ruota.traverse(o => { if (o.isMesh) o.userData.nonFondere = true; });
  RUOTE.push({ ruota, cabine });
  // base: pedana d'imbarco, biglietteria con insegna, transenne
  box(16, 1.1, 9, MAT.biancoLiscio, g, 0, 0.55, ZC);
  for (let i = 0; i < 4; i++) box(6, 0.22, 0.5, MAT.pietraPonte, g, 0, 0.11 + i * 0.22, ZC + 4.5 + 1.8 - i * 0.45);
  box(6.2, 3.2, 3.4, M({ color: 0x1b2a52, roughness: 0.4 }), g, -11, 1.6, ZC + 3);
  box(6.6, 0.25, 4.2, MAT.biancoLiscio, g, -11, 3.32, ZC + 3.2);
  insegna(g, 'RUOTA PANORAMICA', 6.0, 0.7, -11, 2.75, ZC + 4.72, { colore: '#ffffff', font: '700 #px "Barlow Condensed"', spaz: 6 });
  vetrata(g, 3.6, 1.4, -11, 0.9, ZC + 4.71, 1.2);
  for (let i = 0; i < 4; i++) { box(0.08, 1.0, 0.08, MAT.acciaio, g, 4 + i * 2, 0.5, ZC + 7.5, 0, false); } box(6.1, 0.06, 0.06, MAT.acciaio, g, 7, 1.0, ZC + 7.5, 0, false);
  pozza(g, 18, 12, 0, 1.12, ZC, 0xfff0d8, 0.7);
  l.ostacolo = { hw: 14, hd: 6, cz: ZC };
};
VIALETTO.ruota = function (g, l, L) {   // piazzale largo in pietra, aiuole ai lati
  rett(22, L, 0.03, MAT.pietra, 4, g, 0, L / 2); registraVialetto(g, l, 22);
  for (const s of [-1, 1]) aiuola(g, s * 15, L / 2, 4, L - 3, 'mista');
};
const _m4r = new THREE.Matrix4(), _m4z = new THREE.Matrix4();
function giraRuote(dt) {
  for (const r of RUOTE) {
    r.ruota.rotation.z += dt * 0.035; for (const c of r.cabine) c.rotation.z = -r.ruota.rotation.z;
    if (r.inst) { _m4z.makeRotationZ(-r.ruota.rotation.z); for (const { im, posti } of r.inst) { posti.forEach(([x, y], i) => { _m4r.makeTranslation(x, y, 0).multiply(_m4z); im.setMatrixAt(i, _m4r); }); im.instanceMatrix.needsUpdate = true; } }
  }
}

// --- MURO DELLE SQUADRE: le sei squadre mai vincitrici (con gli anni), spazio libero per altri edifici in futuro
MUSEI.muro = function (g, l) {
  const pietra = M({ map: ripeti(T.calcare, 1, 1), color: 0xf3eee4, roughness: 0.75 }); pietra.userData.tile = 3;
  const W = l.w - 2, H = 3.4;
  box(W, H, 0.8, pietra, g, 0, H / 2, -0.4);
  box(W + 0.4, 0.3, 1.1, MAT.biancoLiscio, g, 0, H + 0.15, -0.4);
  insegna(g, 'IL MURO DELLE SQUADRE', 12, 0.55, 0, H - 0.4, 0.02, { colore: '#2a2826', font: '700 #px "Barlow Condensed"', spaz: 10 });
  const n = SQUADRE_MURO.length, pw = (W - 2) / n;
  SQUADRE_MURO.forEach(([nome, anni, fondo, accento], i) => {
    const x = -W / 2 + 1 + (i + 0.5) * pw;
    quadro(g, pw - 0.6, 1.9, x, 1.55, 0.03, (gg, Wc, Hc) => {
      gg.fillStyle = fondo; gg.fillRect(0, 0, Wc, Hc);
      gg.fillStyle = accento; gg.fillRect(0, Hc * 0.82, Wc, Hc * 0.08);
      const chiaro = ['#ffffff', '#f0f0f0', '#e8e8e8'].includes(fondo);
      gg.fillStyle = chiaro ? '#1b1b1b' : '#ffffff'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
      adatta(gg, nome.toUpperCase(), '700 #px "Barlow Condensed"', Wc * 0.86, Hc * 0.3); gg.fillText(nome.toUpperCase(), Wc / 2, Hc * 0.4);
      gg.font = `500 ${Hc * 0.14}px "Barlow"`; gg.fillText(anni, Wc / 2, Hc * 0.64);
    }, { px: 256 });
    box(0.3, 0.12, 0.3, MAT.ghisa, g, x, 0.06, 1.2, 0, false); pozza(g, pw - 0.6, 3.2, x, 1.7, 0.05, 0xfff0d8, 0.5, [0, 0, 0], 'rett');
  });
  box(W, 1.3, 1.2, MAT.siepe, g, 0, 0.65, -1.5);
  l.ostacolo = { hw: W / 2, hd: 0.8, cz: -0.6 };
};
VIALETTO.muro = function (g, l, L) {   // prato davanti, vialetto stretto e un'aiuola lunga (spazio libero per il futuro)
  rett(l.w - 2, 3, 0.03, MAT.pietra, 4, g, 0, 1.6); rett(4, L - 3, 0.03, MAT.pietra, 4, g, 0, 3 + (L - 3) / 2); registraVialetto(g, l, 4);
  for (const s of [-1, 1]) aiuola(g, s * 8, 5, 10, 2.2, s < 0 ? 'rose' : 'lavanda');
};

// ------------------------------------------------------------------ v4: MERCEDES RIFATTA, RUOTA CLASSICA (stile Prater)
// --- MERCEDES (indicazioni di Luca, 12/12): fuori nera e grigia, la stella in cima, neon verde acqua e fucsia.
// Volume a trifoglio con fasce sovrapposte che ruotano salendo (come il museo vero di Stoccarda); dentro può non combaciare.
MUSEI.mercedes = function (g, l) {
  const R0 = 13.2, CZ = -13.6, A3 = 0.14;
  const raggio = (f, k = 1) => R0 * k * (1 + A3 * Math.cos(3 * f));
  const anello = (y0, y1, rot, k, mat, f0 = 0, f1 = Math.PI * 2, seg = 120, rf = null) => {
    const pos = [], uv = [], idx = []; let s = 0, px = null, pz = null;
    for (let i = 0; i <= seg; i++) {
      const f = f0 + (f1 - f0) * i / seg, r = rf ? rf(f) : raggio(f + rot, k), x = r * Math.cos(f), z = CZ + r * Math.sin(f);
      if (px !== null) s += Math.hypot(x - px, z - pz); px = x; pz = z;
      pos.push(x, y0, z, x, y1, z); uv.push(s / 3, y0 / 3, s / 3, y1 / 3);
      if (i) { const p = (i - 1) * 2; idx.push(p, p + 1, p + 2, p + 2, p + 1, p + 3); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = mesh(geo, mat, g, 0, 0, 0, 0, true); m.material.side = THREE.DoubleSide; return m;
  };
  const neon = (y, rot, k, colore, f0 = 0, f1 = Math.PI * 2, rf = null) => {
    const pts = []; for (let i = 0; i <= 160; i++) { const f = f0 + (f1 - f0) * i / 160, r = (rf ? rf(f) : raggio(f + rot, k)) + 0.06; pts.push(new THREE.Vector3(r * Math.cos(f), y, CZ + r * Math.sin(f))); }
    const m = new THREE.MeshStandardMaterial({ color: colore, emissive: colore, emissiveIntensity: 0.4, roughness: 0.3 }); m.userData.eiGiorno = 0.4; m.userData.eiNotte = 1.6; VIVI.insegne.push(m);
    const t = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, f1 - f0 > 6.2), 200, 0.07, 5, f1 - f0 > 6.2), m, g, 0, 0, 0, 0, false); t.castShadow = false;
  };
  const grigio = M({ color: 0x6b7077, roughness: 0.32, metalness: 0.7 }), grigioScuro = M({ color: 0x3a3e44, roughness: 0.35, metalness: 0.6 });
  const neroVetro = new THREE.MeshPhysicalMaterial({ color: 0x0b0d10, roughness: 0.06, metalness: 0.4, envMapIntensity: 1.1 });
  const VERDE = 0x2ee6c0, FUCSIA = 0xff2e9a;
  // piano terra: vetrina trasparente sul davanti (si vedono le monoposto), il resto vetro nero
  const fv0 = Math.PI / 2 - 1.15, fv1 = Math.PI / 2 + 1.15;
  const rT = (f) => raggio(f, 0.97);
  anello(0, 0.35, 0, 0.97, grigioScuro);
  const ve = anello(0.35, 4.8, 0, 0.97, MAT.vetro, fv0, fv1, 60, rT); ve.renderOrder = 2; ve.castShadow = false;
  anello(0.35, 4.8, 0, 0.97, neroVetro, fv1, fv0 + Math.PI * 2, 120, rT);
  for (let i = 0; i <= 14; i++) { const f = fv0 + (fv1 - fv0) * i / 14, r = rT(f); box(0.08, 4.45, 0.12, MAT.telaio, g, r * Math.cos(f), 2.58, CZ + r * Math.sin(f), Math.PI / 2 - f, false); }
  // fasce superiori: grigio alluminio e vetro nero, che ruotano salendo e sporgono un po' (effetto a spirale)
  const fasce = [[4.8, 7.6, 0.25, 1.03, grigio], [7.6, 9.2, 0.42, 1.0, neroVetro], [9.2, 12.0, 0.62, 1.05, grigio], [12.0, 13.6, 0.8, 1.01, neroVetro], [13.6, 16.4, 1.0, 1.06, grigio], [16.4, 17.4, 1.15, 1.02, grigioScuro]];
  fasce.forEach(([y0, y1, rot, k, mat], i) => { anello(y0, y1, rot, k, mat); neon(y1 - 0.04, rot, k, i % 2 ? FUCSIA : VERDE); if (mat === grigio) for (let j = 0; j < 4; j++) neon(y0 + (y1 - y0) * (0.25 + j * 0.17), rot, k + 0.002, 0x1d2024); });
  neon(4.82, 0, 0.97, VERDE);
  // tetto
  { const sh = new THREE.Shape(); for (let i = 0; i <= 120; i++) { const f = i / 120 * Math.PI * 2, r = raggio(f + 1.15, 1.02); sh[i ? 'lineTo' : 'moveTo'](r * Math.cos(f), -r * Math.sin(f)); } const t = mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), grigioScuro, g, 0, 17.4, CZ, 0, false); t.material.side = THREE.DoubleSide; }
  // la stella a tre punte nel cerchio, in cima, rivolta verso la piazza; di sera si accende
  { const stG = new THREE.Group(); stG.position.set(0, 21.6, CZ + 4); g.add(stG);
    cil(0.25, 0.35, 4.2, grigio, g, 0, 19.5, CZ + 4, 10);
    const cromo = new THREE.MeshStandardMaterial({ color: 0xe8ecf0, roughness: 0.15, metalness: 1.0, emissive: 0xffffff, emissiveIntensity: 0 }); cromo.userData.eiGiorno = 0.0001; cromo.userData.eiNotte = 1.5; VIVI.insegne.push(cromo);
    const Rs = 2.6, anelloS = new THREE.Mesh(new THREE.TorusGeometry(Rs, 0.2, 12, 64), cromo); stG.add(anelloS);
    const sh = new THREE.Shape(); const pt = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
    for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + k * Math.PI * 2 / 3; const [x1, y1] = pt(a, Rs - 0.05), [xl, yl] = pt(a + Math.PI / 3, Rs * 0.2); if (k === 0) sh.moveTo(x1, y1); else sh.lineTo(x1, y1); sh.lineTo(xl, yl); }
    sh.closePath();
    const st = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 1 }), cromo); st.rotation.z = Math.PI; st.position.z = -0.14; stG.add(st);
    stG.traverse(o => { if (o.isMesh) o.castShadow = true; });
    pozza(g, 9, 9, 0, 21.6, CZ + 3.86, 0xe8fff8, 0.6, [0, 0, 0], 'tonda'); }
  // ingresso: pensilina nera con l'insegna, porte di vetro
  box(13, 0.5, 5.2, grigioScuro, g, 0, 5.15, 1.6);
  { const m = new THREE.MeshStandardMaterial({ color: VERDE, emissive: VERDE, emissiveIntensity: 0.4 }); m.userData.eiGiorno = 0.4; m.userData.eiNotte = 1.6; VIVI.insegne.push(m); box(13, 0.08, 0.08, m, g, 0, 4.88, 4.22, 0, false); }
  insegna(g, 'MERCEDES', 10, 1.2, 0, 6.15, 4.12, { colore: '#e9ecef', font: '500 #px "Barlow"', spaz: 22, luce: 0xffffff, eiGiorno: 0.2 });
  box(11, 1.5, 0.3, M({ color: 0x15171a, roughness: 0.3 }), g, 0, 6.15, 3.9);
  for (const s of [-1, 1]) box(0.3, 4.9, 0.3, grigioScuro, g, s * 6.2, 2.45, 3.9);
  // interno visibile dalla vetrina: pavimento nero lucido, parete con le foto, soffitto luminoso, due monoposto vere
  interno(mesh(new THREE.CircleGeometry(R0 * 0.93, 64).rotateX(-Math.PI / 2), matInterno({ color: 0x15181b, roughness: 0.08, ei: 0.2 }), g, 0, 0.36, CZ, 0, false));
  interno(mesh(new THREE.CircleGeometry(R0 * 0.93, 64).rotateX(Math.PI / 2), matInterno({ color: 0xf2f4f6, ei: 0.9 }), g, 0, 4.75, CZ, 0, false));
  for (let i = 0; i < 3; i++) { const an = mesh(new THREE.TorusGeometry(3 + i * 3.2, 0.06, 4, 64), matInterno({ color: VERDE, emissiveColor: VERDE, ei: 1.4 }), g, 0, 4.7, CZ, 0, false); an.rotation.x = Math.PI / 2; interno(an); }
  { const ff = fondoConFoto((gg, W, H) => { gg.fillStyle = '#23272c'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#2ee6c0'; gg.fillRect(0, H * 0.88, W, 5); gg.fillStyle = '#ff2e9a'; gg.fillRect(0, H * 0.92, W, 3); }, CATALOGO.mercedes, false);
    const tx = tela(2048, 640, (gg, W, H) => ff.disegna(gg, W, H, null)); ff.carica(tx); interno(mesh(new THREE.PlaneGeometry(18, 4.2), matInterno({ map: tx, ei: 0.75 }), g, 0, 2.6, CZ - 3.5, 0, false)); }
  GIA_ALLESTITO.add('mercedes');
  [-6.2, 6.2].forEach((x, i) => pedanaVera(g, x, 0.36, CZ + 5.5, 2.5, Math.PI / 2 + (i % 2 ? -0.5 : 0.5), autoDaCatalogo(CATALOGO.mercedes, i)));
  binariFaretti(g, 0, 4.75, CZ + 8, 20, 3);
  for (const lato of [-1, 1]) box(6, 0.6, 1.2, MAT.siepe, g, lato * 12, 0.3, 2.2);
  l.ostacolo = { hw: R0 * 1.1, hd: R0 * 1.1, cz: CZ };
};

// --- RUOTA CLASSICA (stile Prater / luna park d'epoca): traliccio rosso, vagoncini a casetta, lampadine lungo i raggi
MUSEI.ruota = function (g, l) {
  const R = 22, HUB = 25, ZC = -l.prof / 2, LARG = 3.6;
  const rosso = M({ color: 0x9e1b1b, roughness: 0.45, metalness: 0.35 }), ferro = M({ color: 0x3b3b3d, roughness: 0.5, metalness: 0.6 });
  const bulbo = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd590, emissiveIntensity: 0, roughness: 0.4 }); bulbo.userData.eiGiorno = 0.0001; bulbo.userData.eiNotte = 3.0; VIVI.insegne.push(bulbo);
  const crema = M({ color: 0xf1e6cc, roughness: 0.6 }), legnoR = M({ color: 0xa3201f, roughness: 0.5 });
  if (V7.ruotaVera) v7Ruota(g, l, HUB, ZC); else {
  // cavalletti: due torri a traliccio per lato
  for (const s of [-1, 1]) for (const k of [-1, 1]) {
    const x0 = k * 12, z0 = ZC + s * (LARG / 2 + 4.2), dx = -x0, dy = HUB, dz = (ZC + s * (LARG / 2 + 0.4)) - z0, Lg = Math.hypot(dx, dy, dz), dir = new THREE.Vector3(dx, dy, dz).normalize();
    for (const o of [-0.45, 0.45]) { const gb = cil(0.16, 0.2, Lg, rosso, g, x0 + dx / 2 + o, dy / 2, z0 + dz / 2, 8); gb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); }
    for (let t = 0.1; t < 0.95; t += 0.09) { const cx = x0 + dx * t, cy = dy * t, cz = z0 + dz * t; const tr = box(0.9, 0.1, 0.1, rosso, g, cx, cy, cz, 0, false); }
  }
  const asse = cil(0.7, 0.7, LARG + 3.4, ferro, g, 0, HUB, ZC, 16); asse.rotation.x = Math.PI / 2;
  const ruota = new THREE.Group(); ruota.position.set(0, HUB, ZC); g.add(ruota);
  // tutto quello che gira viene fuso per materiale (poche chiamate di disegno, anche sul telefono)
  const parti = new Map(), m4 = new THREE.Matrix4(), eu = new THREE.Euler();
  const add = (geo, mat, x = 0, y = 0, z = 0, rz = 0, rx = 0) => { eu.set(rx, 0, rz); m4.makeRotationFromEuler(eu).setPosition(x, y, z); const gg = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m4); gg.deleteAttribute('uv'); if (!parti.has(mat)) parti.set(mat, []); parti.get(mat).push(gg); };
  const N = 24;
  for (const s of [-1, 1]) {
    const z = s * LARG / 2;
    // cerchio a traliccio: due anelli concentrici collegati da aste a zig-zag
    add(new THREE.TorusGeometry(R, 0.18, 6, 144), rosso, 0, 0, z); add(new THREE.TorusGeometry(R - 1.3, 0.14, 6, 144), rosso, 0, 0, z);
    for (let i = 0; i < 96; i++) { const a0 = i / 96 * Math.PI * 2, a1 = (i + 1) / 96 * Math.PI * 2, r0 = i % 2 ? R : R - 1.3, r1 = i % 2 ? R - 1.3 : R; const x0 = Math.cos(a0) * r0, y0 = Math.sin(a0) * r0, x1 = Math.cos(a1) * r1, y1 = Math.sin(a1) * r1; const L = Math.hypot(x1 - x0, y1 - y0); add(new THREE.CylinderGeometry(0.06, 0.06, L, 4), rosso, (x0 + x1) / 2, (y0 + y1) / 2, z, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2); }
    add(new THREE.TorusGeometry(4.5, 0.2, 6, 48), rosso, 0, 0, z);
    // raggi inclinati (tiranti) con le lampadine
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = a + 0.22 * s; const x0 = Math.cos(a) * 4.5, y0 = Math.sin(a) * 4.5, x1 = Math.cos(b) * (R - 1.3), y1 = Math.sin(b) * (R - 1.3), L = Math.hypot(x1 - x0, y1 - y0); add(new THREE.CylinderGeometry(0.05, 0.05, L, 4), ferro, (x0 + x1) / 2, (y0 + y1) / 2, z, Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2); for (let k = 1; k < 8; k++) { const u = k / 8; add(new THREE.SphereGeometry(0.11, 6, 4), bulbo, lerp(x0, x1, u), lerp(y0, y1, u), z + s * 0.08); } }
    for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; add(new THREE.SphereGeometry(0.14, 6, 4), bulbo, Math.cos(a) * (R + 0.25), Math.sin(a) * (R + 0.25), z); }
  }
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; add(new THREE.CylinderGeometry(0.09, 0.09, LARG + 0.4, 6), ferro, Math.cos(a) * (R - 0.6), Math.sin(a) * (R - 0.6), 0, 0, Math.PI / 2); }
  for (const [mat, lista] of parti) { const me = new THREE.Mesh(BGU.mergeGeometries(lista), mat); me.castShadow = true; ruota.add(me); }
  // vagoncini a casetta (rossi e crema alternati), appesi e sempre dritti: istanze aggiornate a ogni fotogramma
  const crema = M({ color: 0xf1e6cc, roughness: 0.6 }), legnoR = M({ color: 0xa3201f, roughness: 0.5 }), vetroC = new THREE.MeshPhysicalMaterial({ color: 0xbcd6e2, roughness: 0.05, transparent: true, opacity: 0.45 });
  const inst = [];
  for (const v of [0, 1]) {
    const pz = new Map(), cm = (geo, mat, px, py, pzz, ry = 0) => { eu.set(0, ry, 0); m4.makeRotationFromEuler(eu).setPosition(px, py, pzz); const gg = (geo.index ? geo.toNonIndexed() : geo).applyMatrix4(m4); gg.deleteAttribute('uv'); if (!pz.has(mat)) pz.set(mat, []); pz.get(mat).push(gg); };
    for (const sx of [-1, 1]) cm(new THREE.BoxGeometry(0.08, 1.0, 0.08), ferro, sx * 1.1, -0.5, 0);
    cm(new THREE.BoxGeometry(2.6, 1.1, 2.4), v ? legnoR : crema, 0, -1.85, 0);
    cm(new THREE.BoxGeometry(2.62, 0.9, 2.42), vetroC, 0, -0.9, 0);
    for (const sx of [-1, 1]) cm(new THREE.BoxGeometry(0.12, 0.9, 2.44), v ? crema : legnoR, sx * 1.25, -0.9, 0);
    cm(new THREE.ConeGeometry(1.95, 0.8, 4), v ? crema : legnoR, 0, -0.05, 0, Math.PI / 4);
    cm(new THREE.SphereGeometry(0.12, 6, 4), bulbo, 0, 0.42, 0);
    const posti = []; for (let i = v; i < N; i += 2) { const a = i / N * Math.PI * 2; posti.push([Math.cos(a) * (R - 0.6), Math.sin(a) * (R - 0.6)]); }
    for (const [mat, lista] of pz) { const im = new THREE.InstancedMesh(BGU.mergeGeometries(lista), mat, posti.length); im.castShadow = true; im.frustumCulled = false; ruota.add(im); inst.push({ im, posti }); }
  }
  ruota.traverse(o => { o.userData.nonFondere = true; });
  RUOTE.push({ ruota, cabine: [], inst }); giraRuote(0);
  }
  // base: pedana in legno con balaustra, biglietteria d'epoca con insegna, festone
  box(15, 1.0, 9, M({ color: 0x7a5636, roughness: 0.8 }), g, 0, 0.5, ZC);
  for (let x = -7; x <= 7; x += 1) box(0.08, 0.9, 0.08, ferro, g, x, 1.45, ZC + 4.4, 0, false); box(14.2, 0.08, 0.08, ferro, g, 0, 1.9, ZC + 4.4, 0, false);
  for (let i = 0; i < 4; i++) box(5, 0.22, 0.5, MAT.pietraPonte, g, 0, 0.11 + i * 0.22, ZC + 4.5 + 1.8 - i * 0.45);
  box(5.2, 3.0, 3.2, legnoR, g, -11, 1.5, ZC + 3); prisma(g, 5.8, 1.2, 3.8, crema, -11, 3.0, ZC + 3);
  insegna(g, 'RUOTA PANORAMICA', 5.4, 0.6, -11, 2.4, ZC + 4.62, { colore: '#f1e6cc', font: '700 #px "Barlow Condensed"', spaz: 6 });
  vetrata(g, 3.2, 1.2, -11, 0.8, ZC + 4.61, 1.1);
  pozza(g, 16, 11, 0, 1.02, ZC, 0xffe2b0, 0.7);
  l.ostacolo = { hw: 13, hd: 6, cz: ZC };
};

// --- VERDE PIÙ VERO: foglie disegnate per siepi e cespugli, chiome mosse al posto delle palle lisce
function trameFoglie() {
  const c = cnv(256, 256), g = c.getContext('2d');
  g.fillStyle = '#2f5223'; g.fillRect(0, 0, 256, 256);
  const verdi = ['#3d6a2b', '#4b7d33', '#5a8f3b', '#355e27', '#6a9c44', '#2b4c20'];
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * Math.PI * 2, l = 5 + rnd() * 7, w = 2 + rnd() * 2.6;
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = verdi[Math.floor(rnd() * verdi.length)];
    g.beginPath(); g.ellipse(0, 0, l / 2, w / 2, 0, 0, Math.PI * 2); g.fill();
    for (const dx of [-256, 256]) { g.beginPath(); g.ellipse(dx, 0, l / 2, w / 2, 0, 0, Math.PI * 2); g.fill(); }
    g.restore();
  }
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(12,24,8,${0.25 + rnd() * 0.3})`; g.beginPath(); g.arc(rnd() * 256, rnd() * 256, 1 + rnd() * 2.5, 0, 7); g.fill(); }
  T.foglie = tex(c, true); T.foglieN = tex(normaleDaBase(c, 5), false);
  const mat = (tile) => { const m = new THREE.MeshStandardMaterial({ map: T.foglie, normalMap: T.foglieN, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.92 }); m.userData.tile = tile; return m; };
  MAT.siepe = mat(1.4); MAT.cespuglio = mat(1.0);
  // porfido a ventaglio per il marciapiede dei musei
  const p = cnv(256, 256), q = p.getContext('2d'); q.fillStyle = '#4a4040'; q.fillRect(0, 0, 256, 256);
  const tinte = ['#8a6a5e', '#7d6258', '#937565', '#6e5852', '#a08070', '#77665e', '#8e7c70'];
  for (let ar = 0; ar < 4; ar++) for (let r = 8; r < 130; r += 11) for (let a = 0; a < Math.PI; a += 11 / r) {
    const cx = (ar % 2) * 128 + 64, cy = Math.floor(ar / 2) * 128 + 128, x = cx + Math.cos(a) * r, y = cy - Math.sin(a) * r * 0.98;
    if (y < Math.floor(ar / 2) * 128 - 4) continue;
    q.save(); q.translate(x, y); q.rotate(-a); q.fillStyle = tinte[Math.floor(rnd() * tinte.length)]; q.fillRect(-4.6, -4.6, 9.2 + rnd(), 9.2 + rnd()); q.restore();
  }
  T.porfido = tex(p, true); T.porfidoN = tex(normaleDaBase(p, 3), false);
  MAT.porfido = new THREE.MeshStandardMaterial({ map: T.porfido, normalMap: T.porfidoN, roughness: 0.85 });
}
// le chiome a «palla liscia» diventano cespugli mossi (stessa misura, superficie irregolare, foglie)
function cespugliVeri() {
  const cache = new Map();
  const mossa = (r) => { const k = Math.round(r * 20) / 20; if (cache.has(k)) return cache.get(k); const gg = new THREE.IcosahedronGeometry(k, 3), p = gg.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.16 * Math.sin(v.x * 7.1 / k + 1.3) * Math.sin(v.y * 6.3 / k) * Math.sin(v.z * 5.7 / k + 0.7) + 0.08 * Math.sin(v.x * 17 / k + v.z * 13 / k); v.multiplyScalar(n); v.y *= 0.92; p.setXYZ(i, v.x, v.y, v.z); } gg.computeVertexNormals(); const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3 * k, uv.getY(i) * 2 * k); cache.set(k, gg); return gg; };
  statico.traverse(o => { if (o.isMesh && o.material === MAT.cespuglio && o.geometry.type === 'IcosahedronGeometry') { o.geometry = mossa(o.geometry.parameters.radius); o.material = MAT.cespuglio; } });
}

// ------------------------------------------------------------------ v23 · IL CINEMA PROGRAMMA I VIDEO VERI
// La facciata del cinema mostra la locandina (la miniatura ufficiale di YouTube) e il titolo del video in programma.
// L'elenco è pubblico e si aggiorna da solo; qui si legge all'ingresso in piazza. Ogni ~8 secondi si passa alla voce dopo:
// la voce corrente dipende dall'orologio, così la sala del cinema (cinema-v2) mostra la stessa.
// Niente copie: titolo, canale, link e miniatura restano quelli dei canali.
const PROG_URL = 'https://tuttof1.github.io/news-pubblico/cinema_programmazione.json';
const PROG_PASSO = 8000;
const PROG = { voci: [], i: -1, carica: null, loc: null, tit: null, clic: [], tex: {}, pronto: false };
function oggiISO() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function filtraProg(j) {
  const o = oggiISO();
  return (j && Array.isArray(j.voci) ? j.voci : []).filter(v => v && v.video_id && v.link && v.miniatura && (!v.inizio || v.inizio <= o) && (!v.fine || o <= v.fine))
    .sort((a, b) => (a.ordine || 0) - (b.ordine || 0));
}
PROG.carica = (async () => {
  let j = null;
  try { const r = await fetch(PROG_URL, { cache: 'no-store' }); if (r.ok) { j = await r.json(); try { localStorage.setItem('tf1_cinema_prog', JSON.stringify(j)); } catch (e) { } } } catch (e) { }
  if (!j) { try { j = JSON.parse(localStorage.getItem('tf1_cinema_prog') || 'null'); } catch (e) { } }   // l'ultima programmazione già letta
  PROG.voci = filtraProg(j);
})();
function voceCorrente() { const n = PROG.voci.length; return n ? PROG.voci[Math.floor(Date.now() / PROG_PASSO) % n] : null; }
// la miniatura dall'indirizzo ufficiale (crossOrigin anonimo: YouTube lo permette)
function texMiniatura(v) {
  if (PROG.tex[v.video_id]) return PROG.tex[v.video_id];
  const p = new Promise(res => {
    const tl = new THREE.TextureLoader(); tl.setCrossOrigin('anonymous');
    tl.load(v.miniatura, t => {
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
      // la miniatura «hq» è 4:3 con le bande nere sopra e sotto: si tiene il riquadro 16:9 del video
      t.repeat.set(1, 0.75); t.offset.set(0, 0.125); res(t);
    }, undefined, () => res(null));
  });
  PROG.tex[v.video_id] = p; return p;
}
function locandinaFissa(g, W, H) {
  g.fillStyle = '#5a0e18'; g.fillRect(0, 0, W, H); g.fillStyle = '#f1d27a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `800 ${H * 0.2}px "Barlow Condensed"`; g.fillText('CINEMA', W / 2, H * 0.42); g.font = `600 ${H * 0.1}px "Barlow"`; g.fillText('TUTTO F1', W / 2, H * 0.62);
}
function aCapoP(g, t, w) { const p = String(t).split(' '), r = []; let l = ''; for (const q of p) { const k = l ? l + ' ' + q : q; if (g.measureText(k).width > w && l) { r.push(l); l = q; } else l = k; } if (l) r.push(l); return r; }
function disegnaMarquee(g, W, H, v) {
  g.fillStyle = '#7a1220'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
  if (!v) { g.fillStyle = '#fff4d6'; g.font = `600 ${H * 0.5}px "Barlow Condensed"`; g.fillText('OGGI IN SALA · I VIDEO DELLA F1', W / 2, H / 2); return; }
  let fs = H * 0.5; g.font = `700 ${fs}px "Barlow Condensed"`;
  while (g.measureText(v.titolo).width > W * 0.94 && fs > H * 0.26) { fs *= 0.93; g.font = `700 ${fs}px "Barlow Condensed"`; }
  let t = v.titolo; while (g.measureText(t).width > W * 0.94 && t.length > 8) t = t.slice(0, -2);
  if (t !== v.titolo) t = t.trimEnd() + '…';
  g.fillStyle = '#fff4d6'; g.fillText(t, W / 2, H * 0.4);
  g.fillStyle = '#f1d27a'; g.font = `600 ${H * 0.24}px "Barlow"`; g.fillText(v.canale.toUpperCase() + '  ·  TOCCA PER GUARDARE', W / 2, H * 0.82);
}
function disegnaTitolo(g, W, H, v) {
  const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2a0a10'); gr.addColorStop(1, '#120507'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#c9a44a'; g.lineWidth = W * 0.012; g.strokeRect(W * 0.03, H * 0.04, W * 0.94, H * 0.92);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#f1d27a'; g.font = `700 ${H * 0.075}px "Barlow Condensed"`; g.fillText('ORA IN SALA', W / 2, H * 0.16);
  if (!v) { g.fillStyle = '#fff4d6'; g.font = `700 ${H * 0.12}px "Barlow Condensed"`; g.fillText('I VIDEO DELLA F1', W / 2, H * 0.5); return; }
  let fs = H * 0.115, righe;
  for (;;) { g.font = `700 ${fs}px "Barlow Condensed"`; righe = aCapoP(g, v.titolo, W * 0.84); if (righe.length <= 4 || fs < H * 0.07) break; fs *= 0.9; }
  righe = righe.slice(0, 4); const y0 = H * 0.5 - (righe.length - 1) * fs * 0.55;
  g.fillStyle = '#ffffff'; righe.forEach((r, i) => g.fillText(r, W / 2, y0 + i * fs * 1.1));
  g.fillStyle = '#c9a44a'; g.font = `600 ${H * 0.07}px "Barlow"`; g.fillText(v.canale, W / 2, H * 0.78);
  const bw = W * 0.36, bh = H * 0.1, bx = W / 2 - bw / 2, by = H * 0.83; g.fillStyle = '#d8141c'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, bw, bh, bh / 2) : g.rect(bx, by, bw, bh); g.fill();
  g.fillStyle = '#fff'; g.font = `700 ${bh * 0.62}px "Barlow Condensed"`; g.textBaseline = 'middle'; g.fillText('▶  GUARDA', W / 2, by + bh / 2);
}
// monta locandina e cartello del titolo sulla facciata del cinema (chiamata da arredo.cinema)
function montaLocandineCinema(g) {
  const oro = M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 });
  const LW = 4.0, LH = 2.25, TW = 3.0, TH = 3.0;
  // locandina 16:9 a sinistra dell'ingresso, cartello del titolo a destra
  box(LW + 0.36, LH + 0.36, 0.22, oro, g, -8.6, 2.75, -0.25);
  const cl = cnv(512, 288), cgl = cl.getContext('2d'); locandinaFissa(cgl, 512, 288);
  const tFissa = new THREE.CanvasTexture(cl); tFissa.colorSpace = THREE.SRGBColorSpace;
  PROG.matLoc = new THREE.MeshBasicMaterial({ map: tFissa, toneMapped: false, color: new THREE.Color(0.92, 0.92, 0.92) });
  PROG.loc = mesh(new THREE.PlaneGeometry(LW, LH), PROG.matLoc, g, -8.6, 2.75, -0.13, 0, false);
  box(TW + 0.36, TH + 0.36, 0.22, oro, g, 8.6, 2.75, -0.25);
  PROG.canTit = cnv(600, 600); PROG.texTit = new THREE.CanvasTexture(PROG.canTit); PROG.texTit.colorSpace = THREE.SRGBColorSpace; PROG.texTit.anisotropy = ANISO;
  disegnaTitolo(PROG.canTit.getContext('2d'), 600, 600, null);
  PROG.tit = mesh(new THREE.PlaneGeometry(TW, TH), new THREE.MeshBasicMaterial({ map: PROG.texTit, toneMapped: false, color: new THREE.Color(0.9, 0.9, 0.9) }), g, 8.6, 2.75, -0.13, 0, false);
  // la locandina grande sopra la pensilina (si vede anche dal telefono in verticale) e il titolo sulla pensilina
  for (const x of [-3.7, 3.7]) {   // due locandine ai lati dell'insegna verticale «CINEMA»
    box(4.75, 2.8, 0.24, oro, g, x, 7.15, 0.0);
    const m = mesh(new THREE.PlaneGeometry(4.4, 2.475), PROG.matLoc, g, x, 7.15, 0.13, 0, false); PROG.clic.push(m);
  }
  PROG.canMar = cnv(2048, 200); PROG.texMar = new THREE.CanvasTexture(PROG.canMar); PROG.texMar.colorSpace = THREE.SRGBColorSpace; PROG.texMar.anisotropy = ANISO;
  disegnaMarquee(PROG.canMar.getContext('2d'), 2048, 200, null);
  PROG.mar = mesh(new THREE.PlaneGeometry(13.2, 1.29), new THREE.MeshBasicMaterial({ map: PROG.texMar, toneMapped: false }), g, 0, 4.4, 3.12, 0, false);
  for (const m of [PROG.loc, PROG.tit, PROG.mar]) { m.userData.cinema = true; PROG.clic.push(m); }
}
async function mostraVoce(v) {
  if (!PROG.tit) return; PROG.mostrata = v;
  disegnaTitolo(PROG.canTit.getContext('2d'), 600, 600, v); PROG.texTit.needsUpdate = true;
  disegnaMarquee(PROG.canMar.getContext('2d'), 2048, 200, v); PROG.texMar.needsUpdate = true;
  const pc = PORTE.find(p => p.id === 'cinema'); if (pc) { pc.sotto = v ? v.titolo.length > 46 ? v.titolo.slice(0, 44) + '…' : v.titolo : ''; if (portaVicina === pc) mostraEtichetta(pc); }
  aggiornaGuarda();
  if (v) { const t = await texMiniatura(v); if (t && PROG.mostrata === v) { PROG.matLoc.map = t; PROG.matLoc.needsUpdate = true; } }
  sporco = true;
}
function giraProg() {
  if (PROG.fermo) return;
  const v = voceCorrente(), i = v ? PROG.voci.indexOf(v) : -2;
  if (i !== PROG.i) { PROG.i = i; mostraVoce(v); const n = PROG.voci[(i + 1) % PROG.voci.length]; if (n) texMiniatura(n); }   // la prossima si prepara prima
}
PROG.carica.then(() => { giraProg(); setInterval(giraProg, 500); });
function apriVoce() { const v = PROG.mostrata || voceCorrente(); if (v) window.open(v.link, '_blank', 'noopener'); }
// il tasto «Guarda» accanto a «Entra» quando si è davanti al cinema
function aggiornaGuarda() { const b = document.getElementById('eGuarda'); if (b) b.hidden = !(portaVicina && portaVicina.id === 'cinema' && voceCorrente()); }
// tocco breve sulla locandina o sul cartello: si apre il video su YouTube in una scheda nuova
(() => {
  let giu = null;
  canvas.addEventListener('pointerdown', e => { giu = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', e => {
    if (!giu || Math.hypot(e.clientX - giu.x, e.clientY - giu.y) > 10 || performance.now() - giu.t > 450 || !PROG.clic.length) { giu = null; return; }
    giu = null; const r = canvas.getBoundingClientRect(), rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const h = rc.intersectObjects(PROG.clic, false)[0];
    if (h && h.distance < 40 && voceCorrente()) apriVoce();
  });
})();
window.__cinemaProg = { voci: () => PROG.voci.map(v => [v.ordine, v.canale, v.titolo]), corrente: () => voceCorrente(), vai: k => { const n = PROG.voci.length; if (!n) return null; const v = PROG.voci[((k % n) + n) % n]; PROG.fermo = true; PROG.i = -3; mostraVoce(v); return v.titolo; }, pronta: () => PROG.carica };


// ------------------------------------------------------------------ monoposto stilizzata (modellino da vetrina: niente modelli esterni nella v1)
const cacheMat = new Map();
function mc(c, r = 0.35, m = 0.25) { const k = c + '_' + r + '_' + m; if (!cacheMat.has(k)) cacheMat.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })); return cacheMat.get(k); }
const GEO = {};
function vettura({ c1 = 0xc8141a, c2 = 0xffffff, c3 = 0x1b1b1b, epoca = null }) {
  const v = new THREE.Group(), gomma = mc(0x161616, 0.85, 0), cerchio = mc(0x9aa0a6, 0.3, 0.8), casco = mc(0xf2f2f2, 0.3, 0.1);
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); v.add(m); return m; };
  const ruota = (x, z, r, l) => { add(new THREE.CylinderGeometry(r, r, l, 18), gomma, x, r, z, 0, 0, Math.PI / 2); add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, l + 0.02, 12), cerchio, x, r, z, 0, 0, Math.PI / 2); };
  if (epoca === 'anni50' || epoca === 'anni60') {
    // «sigaro»: corpo affusolato, ruote scoperte, niente alettoni
    const corpo = add(new THREE.CapsuleGeometry(0.38, 2.9, 6, 14), mc(c1), 0, 0.5, 0, Math.PI / 2); corpo.scale.set(1.15, 1, 0.95);
    add(new THREE.SphereGeometry(0.36, 14, 10), mc(c1), 0, 0.5, 1.9).scale.set(1.05, 0.9, 1.4);
    add(new THREE.CylinderGeometry(0.28, 0.32, 0.05, 16), mc(0x111111, 0.5, 0), 0, 0.5, 2.55, Math.PI / 2);   // presa d'aria
    add(new THREE.BoxGeometry(0.5, 0.25, 0.05), mc(0x9fc8e0, 0.1, 0.5), 0, 0.95, 0.35, -0.5);                 // parabrezza
    add(new THREE.SphereGeometry(0.16, 12, 10), casco, 0, 1.02, -0.1);
    add(new THREE.CircleGeometry(0.22, 16), mc(0xffffff, 0.5, 0), 0.45, 0.62, -0.3, 0, Math.PI / 2);
    add(new THREE.CircleGeometry(0.22, 16), mc(0xffffff, 0.5, 0), -0.45, 0.62, -0.3, 0, -Math.PI / 2);
    if (c2 !== c1) add(new THREE.BoxGeometry(0.12, 0.02, 3.6), mc(c2), 0, 0.88, 0.2);
    for (const s of [-1, 1]) { ruota(s * 0.72, 1.35, 0.33, 0.2); ruota(s * 0.72, -1.25, 0.35, 0.26); }
    return v;
  }
  // monoposto con alettoni (anni '70 → oggi)
  if (!GEO.scocca) {
    const s = new THREE.Shape(); const P = [[2.45, 0.16], [1.5, 0.3], [0.5, 0.5], [0.0, 0.56], [-0.35, 0.62], [-0.7, 0.98], [-1.15, 0.92], [-1.8, 0.58], [-2.15, 0.4], [-2.2, 0.14], [2.45, 0.1]];
    s.moveTo(P[0][0], P[0][1]); for (const p of P.slice(1)) s.lineTo(p[0], p[1]);
    GEO.scocca = new THREE.ExtrudeGeometry(s, { depth: 0.62, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    GEO.scocca.translate(0, 0, -0.31); GEO.scocca.rotateY(-Math.PI / 2);
  }
  const lungo = epoca === 'anni70' || epoca === 'anni80';
  add(GEO.scocca, mc(c1), 0, 0, 0);
  add(new THREE.BoxGeometry(1.5, 0.42, 1.7), mc(c1), 0, 0.33, -0.55).scale.set(1, 1, 1);           // pance laterali
  add(new THREE.BoxGeometry(1.52, 0.06, 1.2), mc(c2), 0, 0.56, -0.45);                               // fascia di colore
  add(new THREE.BoxGeometry(0.2, 0.05, 2.0), mc(c2), 0, 0.56, 1.2);                                  // muso
  add(new THREE.SphereGeometry(0.16, 12, 10), casco, 0, 0.78, -0.12);
  // alettone anteriore
  add(new THREE.BoxGeometry(lungo ? 1.6 : 1.85, 0.05, 0.5), mc(c3), 0, 0.12, 2.25);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.22, 0.55), mc(c3), s * (lungo ? 0.8 : 0.92), 0.2, 2.25);
  // alettone posteriore
  add(new THREE.BoxGeometry(lungo ? 1.1 : 0.98, 0.06, 0.4), mc(c3), 0, lungo ? 1.0 : 0.98, -2.05);
  add(new THREE.BoxGeometry(0.95, 0.05, 0.3), mc(c3), 0, 0.82, -2.0);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.03, 0.55, 0.5), mc(c3), s * (lungo ? 0.55 : 0.5), 0.8, -2.05);
  for (const s of [-1, 1]) { ruota(s * 0.82, 1.5, 0.33, lungo ? 0.3 : 0.36); ruota(s * 0.8, -1.45, 0.35, lungo ? 0.45 : 0.42); }
  return v;
}

// ------------------------------------------------------------------ EDIFICI DELL'ANELLO INTERNO
const INTERNI_COSTR = {
  // biblioteca: il più grande ed elegante, colonnato e frontone
  biblioteca(g, e) {
    const w = e.w, d = e.prof, h = 10;
    const pietra = M({ map: ripeti(T.calcare, 1, 1), color: 0xf5efe2, roughness: 0.7 }); pietra.userData.tile = 3;
    box(w, h, d - 5, pietra, g, 0, h / 2, -5 - (d - 5) / 2);
    box(w + 1, 1.0, 6, pietra, g, 0, 0.5, -2.2);                      // basamento
    for (let i = 0; i < 4; i++) box(w - 6 - i * 0.6, 0.25, 1.2 - i * 0.2, pietra, g, 0, 0.12 + i * 0.25, 1.4 - i * 0.3);   // gradini
    for (let i = 0; i < 8; i++) { const x = -14 + i * 4; cil(0.55, 0.62, 8.0, pietra, g, x, 5.0, -0.4, 16); box(1.4, 0.4, 1.4, pietra, g, x, 9.2, -0.4); box(1.4, 0.4, 1.4, pietra, g, x, 1.2, -0.4); }
    box(w - 3, 1.5, 6.4, pietra, g, 0, 10.1, -2.6);
    prisma(g, w - 2, 3.6, 6.6, pietra, 0, 10.85, 0.6);
    quadro(g, w - 10, 1.1, 0, 10.1, 0.62, (gg, W, H) => { gg.fillStyle = '#efe7d4'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#3b2a1c'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; if ('letterSpacing' in gg) gg.letterSpacing = '0px'; adatta(gg, 'BIBLIOTECA DELLA F1', '600 #px "Source Serif 4"', W * 0.7, H * 0.72); gg.fillText('BIBLIOTECA DELLA F1', W / 2, H * 0.56); }, { px: 256 });
    // finestre alte e portone
    // v17: dietro i vetri si vede la sala illuminata con gli scaffali (prima si vedeva la pietra del muro: «finestre murate»)
    for (let i = 0; i < 6; i++) { const x = -13 + i * 5.2; if (Math.abs(x) < 3) continue;
      quadro(g, 2.1, 4.9, x, 4.7, -4.985, (gg, W, H) => { const gr = gg.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#fff1d6'); gr.addColorStop(1, '#d9a866'); gg.fillStyle = gr; gg.fillRect(0, 0, W, H);
        for (let r = 0; r < 6; r++) { const y = H * (0.12 + r * 0.14); gg.fillStyle = '#5a3a22'; gg.fillRect(0, y + H * 0.1, W, H * 0.018); for (let b = 0; b < 26; b++) { const bw = W * (0.025 + (b * 7 % 5) * 0.006), bx = W * 0.03 + b * W * 0.036; if (bx + bw > W * 0.97) break; gg.fillStyle = ['#7a1f1f', '#1f3f6e', '#2f5a2a', '#8a6a2a', '#4a2a4a', '#b8a888'][(b * 5 + r * 3) % 6]; gg.fillRect(bx, y + H * (0.1 - 0.06 - (b % 3) * 0.008), bw, H * (0.06 + (b % 3) * 0.008)); } }
        const lu = gg.createRadialGradient(W / 2, H * 0.08, 2, W / 2, H * 0.08, W * 0.7); lu.addColorStop(0, 'rgba(255,240,200,0.9)'); lu.addColorStop(1, 'rgba(255,240,200,0)'); gg.fillStyle = lu; gg.fillRect(0, 0, W, H * 0.5); }, { interno: true, ei: 0.75, px: 256 });
      vetrata(g, 2.2, 5, x, 2.2, -5.02, 1.1, MAT.vetro, MAT.telaio, 3.4); }
    box(3.6, 5.2, 0.2, M({ color: 0x4a2a18, roughness: 0.5 }), g, 0, 3.6, -4.95);
    stanza(g, { x: -9, w: 12, h: 7.5, y0: 1.0, z: -5.1, prof: 6, pav: pavM(0x8a6040, 0.5, ripeti(T.parquet, 2, 1)), soffitto: 0xfff3dc, fondo: scaffali });
    stanza(g, { x: 9, w: 12, h: 7.5, y0: 1.0, z: -5.1, prof: 6, pav: pavM(0x8a6040, 0.5, ripeti(T.parquet, 2, 1)), soffitto: 0xfff3dc, fondo: scaffali });
    for (const lato of [-1, 1]) { box(1.6, 1.2, 1.6, pietra, g, lato * (w / 2 - 1), 1.6, 0.6); ortensia(g, lato * (w / 2 - 1), 2.6, 0.6, 0.6); }
  },
  // cinema storico anni '50-'60: insegna verticale luminosa, pensilina con lampadine, locandine
  cinema(g, e) {
    const w = e.w, d = e.prof, h = 9.5, crema = M({ color: 0xf0e6cf, map: ripeti(T.intonaco, 1, 1), roughness: 0.7 }); crema.userData.tile = 3;
    const bordeaux = M({ color: 0x7a1220, roughness: 0.5 });
    box(w, h, d - 0.5, crema, g, 0, h / 2, -0.5 - (d - 0.5) / 2);
    box(w + 0.4, 0.7, 0.9, bordeaux, g, 0, h + 0.1, -0.2);
    for (let i = 0; i < 7; i++) box(0.5, h - 4.5, 0.3, crema, g, -9 + i * 3, 4.5 + (h - 4.5) / 2, -0.3);   // lesene art déco
    // pensilina triangolare con lampadine e scritta
    const pens = box(14, 1.6, 3.6, bordeaux, g, 0, 4.4, 1.3);
    // v23: sulla pensilina il titolo del video in programma (lo scrive montaLocandineCinema)
    for (let i = 0; i < 28; i++) { const lu = mesh(new THREE.SphereGeometry(0.07, 6, 4), MAT.lanterna, g, -6.75 + i * 0.5, 5.25, 3.12, 0, false); lu.castShadow = false; }
    // insegna verticale «CINEMA»
    box(1.8, 8.0, 0.5, bordeaux, g, 0, h + 1.2, 0.6);
    const lettere = 'CINEMA';
    for (let i = 0; i < 6; i++) insegna(g, lettere[i], 1.4, 1.2, 0, h + 4.6 - i * 1.25, 0.87, { colore: '#ffe9a8', font: '800 #px "Barlow"', luce: 0xffd070, eiGiorno: 0.5, w: 256, h: 220, size: 190 });
    // ingresso vetrato e locandine
    vetrata(g, 9, 3.4, 0, 0, -0.45, 1.5, MAT.vetro, M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 }));
    montaLocandineCinema(g);   // v23: locandina e titolo del video in programma (elenco pubblico dei canali)
    stanza(g, { w: 8.8, h: 3.3, z: -0.5, prof: 5, pav: pavM(0x7a1220, 0.6), soffitto: 0xffe7c4, fondo: (gg, W, H) => { gg.fillStyle = '#5a0e18'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#c9a44a'; gg.fillRect(W * 0.3, H * 0.2, W * 0.4, H * 0.5); gg.fillStyle = '#3a0a10'; gg.font = `700 ${H * 0.16}px "Barlow Condensed"`; gg.textAlign = 'center'; gg.fillText('BIGLIETTI', W / 2, H * 0.5); } });
  },
  // sala giochi: facciata scura con scritta al neon, vetrina con i cabinati accesi
  giochi(g, e) {
    const w = e.w, d = e.prof, h = 7, scuro = M({ color: 0x24262b, roughness: 0.5, metalness: 0.2 });
    box(w, h, d - 4, scuro, g, 0, h / 2, -4 - (d - 4) / 2);
    for (const lato of [-1, 1]) box(1.2, h, 4, scuro, g, lato * (w / 2 - 0.6), h / 2, -2);
    box(w, 2.4, 4, scuro, g, 0, h - 1.2, -2);
    insegna(g, 'SALA GIOCHI', 14, 1.6, 0, h - 1.2, 0.02, { colore: '#ff4fd8', font: '700 #px "Barlow"', spaz: 10, luce: 0xff3fd0, eiGiorno: 0.9 });
    ledLinea(g, w - 2, h - 2.5, 0.03, 0x38d6ff);
    vetrata(g, w - 2.4, h - 2.4, 0, 0, -0.5, 2.0, MAT.vetro, MAT.telaio);
    stanza(g, { w: w - 2.6, h: h - 2.5, z: -0.6, prof: 5, pav: pavM(0x1b1c22, 0.3), soffitto: 0x30304a, fondo: (gg, W, H) => { gg.fillStyle = '#16161f'; gg.fillRect(0, 0, W, H); for (let i = 0; i < 8; i++) { gg.fillStyle = ['#ff3fd0', '#38d6ff', '#ffe23f', '#3fff8a'][i % 4]; gg.fillRect(W * (0.04 + i * 0.12), H * 0.3, W * 0.08, H * 0.25); } } });
    for (let i = 0; i < 6; i++) { const x = -7.5 + i * 3; const cab = interno(box(1.1, 2.0, 0.9, M({ color: [0xd8141c, 0x1f4fb5, 0x1b1b1b][i % 3], roughness: 0.5 }), g, x, 1.0, -4.3)); const sc = interno(mesh(new THREE.PlaneGeometry(0.8, 0.6), matInterno({ color: [0x38d6ff, 0xffe23f, 0x3fff8a][i % 3], ei: 1.3 }), g, x, 1.45, -3.84, 0, false)); }
  },
  // negozio dei poster: piccola bottega con tenda a righe e vetrina
  poster(g, e) {
    const w = e.w, d = e.prof, h = 5.6, verde = M({ color: 0x1d3b2e, roughness: 0.5 }), crema = M({ color: 0xece3cf, roughness: 0.7 });
    box(w, h, d, crema, g, 0, h / 2, -d / 2);
    box(w - 1, 3.6, 0.3, verde, g, 0, 2.2, 0.1);
    box(w - 1, 0.9, 0.35, verde, g, 0, 4.4, 0.12);
    insegna(g, 'POSTER', 6, 0.75, 0, 4.4, 0.31, { colore: '#d8b65a', font: '700 #px "Source Serif 4"', spaz: 12, metallo: 0.6 });
    const tenda = tela(512, 64, (gg, W, H) => { for (let i = 0; i < 16; i++) { gg.fillStyle = i % 2 ? '#f6f1e6' : '#b5141c'; gg.fillRect(i * W / 16, 0, W / 16, H); } });
    const t = mesh(new THREE.PlaneGeometry(w - 1, 2.0), new THREE.MeshStandardMaterial({ map: tenda, roughness: 0.8, side: THREE.DoubleSide }), g, 0, 3.55, 1.0, 0, true); t.rotation.x = -1.0;
    vetrata(g, 4.6, 2.6, -3.3, 0.7, 0.28, 1.15, MAT.vetro, verde); vetrata(g, 4.6, 2.6, 3.3, 0.7, 0.28, 1.15, MAT.vetro, verde);
    vetrata(g, 1.8, 3.0, 0, 0.05, 0.28, 0.9, MAT.vetro, verde);
    for (const x of [-3.3, 3.3]) stanza(g, { x, w: 4.5, h: 2.5, y0: 0.7, z: 0.2, prof: 2.5, pav: pavM(0x6b4a30, 0.6), soffitto: 0xfff0d8, fondo: (gg, W, H) => { gg.fillStyle = '#f3ede0'; gg.fillRect(0, 0, W, H); for (let i = 0; i < 3; i++) { const x0 = W * (0.06 + i * 0.32); gg.fillStyle = '#1b1b1b'; gg.fillRect(x0, H * 0.15, W * 0.26, H * 0.7); gg.fillStyle = ['#d8141c', '#1f4fb5', '#f6c90e'][i]; gg.fillRect(x0 + W * 0.02, H * 0.2, W * 0.22, H * 0.6); gg.fillStyle = 'rgba(255,255,255,.85)'; gg.beginPath(); gg.moveTo(x0 + W * 0.04, H * 0.62); gg.lineTo(x0 + W * 0.22, H * 0.55); gg.lineTo(x0 + W * 0.2, H * 0.68); gg.lineTo(x0 + W * 0.04, H * 0.7); gg.fill(); } } });
  },
  // museo dei caschi: padiglione rotondo di vetro, tetto bianco
  caschi(g, e) {
    const r = 8.5, cz = -r - 0.5;
    fascia(g, r, r, cz, 0, Math.PI * 2, 0, 0.5, MAT.biancoLiscio, 48);
    fascia(g, r, r, cz, 0, Math.PI * 2, 0.5, 5.2, MAT.vetro, 48).renderOrder = 2;
    for (let i = 0; i < 24; i++) { const f = i / 24 * Math.PI * 2; box(0.1, 4.7, 0.1, MAT.telaio, g, r * Math.cos(f), 2.85, cz + r * Math.sin(f), 0, false); }
    discoEll(g, r + 1.5, r + 1.5, cz, 5.55, 0.7, MAT.biancoLiscio);
    const cup = mesh(new THREE.SphereGeometry(1, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2), MAT.biancoLiscio, g, 0, 5.9, cz); cup.scale.set(r * 0.7, 2.4, r * 0.7);
    insegna(g, 'MUSEO DEI CASCHI', 12, 1.0, 0, 6.6, -0.5 + 1.55, { colore: '#1b1b1b', font: '600 #px "Barlow"', spaz: 8 });
    interno(discoEll(g, r - 0.3, r - 0.3, cz, 0.52, 0.02, pavM(0xe6e3dc, 0.3)));
    interno(discoEll(g, r - 0.3, r - 0.3, cz, 5.15, 0.04, matInterno({ color: 0xffffff, ei: 0.8 })));
    const cols = [0xd8141c, 0xf6c90e, 0x1f4fb5, 0xffffff, 0x149a48, 0xff8000, 0x1b1b1b, 0xffffff];
    for (let i = 0; i < 8; i++) { const f = Math.PI * (0.15 + 0.7 * i / 7), x = (r - 2.2) * Math.cos(f), z = cz + (r - 2.2) * Math.sin(f); interno(cil(0.35, 0.35, 1.3, MAT.pedana, g, x, 1.15, z, 16)); const c = interno(mesh(new THREE.SphereGeometry(0.3, 16, 12), mc(cols[i], 0.25, 0.2), g, x, 2.0, z)); c.scale.set(1, 1.05, 1.15); interno(mesh(new THREE.BoxGeometry(0.42, 0.12, 0.05), mc(0x222222, 0.1, 0.5), g, x, 2.02, z + 0.3)).rotation.y = 0; }
    e.ostacolo = { hw: r, hd: r, cz };
  },
  // museo delle gomme: edificio scuro con grandi pneumatici impilati davanti
  gomme(g, e) {
    const w = e.w, d = e.prof, h = 7.5, grafite = M({ color: 0x3a3d42, roughness: 0.6 });
    box(w, h, d - 4, grafite, g, 0, h / 2, -4 - (d - 4) / 2);
    for (const lato of [-1, 1]) box(1.4, h, 4, grafite, g, lato * (w / 2 - 0.7), h / 2, -2);
    box(w, 2.6, 4, grafite, g, 0, h - 1.3, -2);
    insegna(g, 'MUSEO DELLE GOMME', 15, 1.2, 0, h - 1.3, 0.02, { colore: '#ffffff', font: '600 #px "Barlow"', spaz: 8 });
    box(w, 0.18, 0.1, M({ color: 0xf6c90e, emissive: 0xf6c90e, emissiveIntensity: 0.3 }), g, 0, h - 2.65, 0.02, 0, false);
    vetrata(g, w - 2.8, h - 2.6, 0, 0, -0.5, 2.0);
    stanza(g, { w: w - 3, h: h - 2.7, z: -0.6, prof: 5, pav: pavM(0x9a9ca0, 0.4), fondo: (gg, W, H) => { gg.fillStyle = '#e9e7e2'; gg.fillRect(0, 0, W, H); for (let i = 0; i < 6; i++) { const cx = W * (0.1 + i * 0.16), cy = H * 0.45, r = H * 0.28; gg.fillStyle = '#1a1a1a'; gg.beginPath(); gg.arc(cx, cy, r, 0, 7); gg.fill(); gg.strokeStyle = ['#d8141c', '#f6c90e', '#ffffff', '#1f4fb5', '#149a48', '#ff8000'][i]; gg.lineWidth = r * 0.12; gg.beginPath(); gg.arc(cx, cy, r * 0.72, 0, 7); gg.stroke(); gg.fillStyle = '#8d9096'; gg.beginPath(); gg.arc(cx, cy, r * 0.5, 0, 7); gg.fill(); } } });
    // pile di gomme
    for (const [x, n, c] of [[-w / 2 - 2.2, 5, 0xd8141c], [w / 2 + 2.2, 4, 0xf6c90e]]) for (let k = 0; k < n; k++) { const t = mesh(new THREE.TorusGeometry(0.72, 0.32, 10, 24), mc(0x161616, 0.85, 0), g, x, 0.32 + k * 0.64, 0.5); t.rotation.x = Math.PI / 2; const s = mesh(new THREE.TorusGeometry(0.72, 0.335, 4, 24, Math.PI * 2), mc(c, 0.6, 0), g, x, 0.32 + k * 0.64, 0.5, 0, false); s.rotation.x = Math.PI / 2; s.scale.set(1, 1, 0.12); }
  },
};
function scaffali(gg, W, H) { gg.fillStyle = '#4a2e1c'; gg.fillRect(0, 0, W, H); const ripiani = 6; for (let r = 0; r < ripiani; r++) { const y0 = H * (0.06 + r * 0.155); for (let x = W * 0.03; x < W * 0.97;) { const bw = 6 + Math.random() * 10; gg.fillStyle = ['#7a1a1a', '#1f3b6b', '#2f5a33', '#a07a2a', '#5a2a4a', '#e0d6c0'][Math.floor(Math.random() * 6)]; gg.fillRect(x, y0, bw, H * 0.13); x += bw + 1; } gg.fillStyle = '#2a190e'; gg.fillRect(0, y0 + H * 0.13, W, H * 0.02); } }
function ledLinea(g, w, y, z, c) { const m = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.2 }); m.userData.eiGiorno = 1.2; VIVI.insegne.push(m); box(w, 0.08, 0.06, m, g, 0, y, z, 0, false); }

// ------------------------------------------------------------------ CENTRO: fontana ed edicola
const ZAMPILLI = [];
function costruisciCentro() {
  const g = edificio(0, 0, 0);
  if (!V7.fontanaVera) {
  const pietra = M({ map: ripeti(T.calcare, 1, 1), color: 0xf0ebe0, roughness: 0.7 }); pietra.userData.tile = 2;
  // vasca grande
  fascia(g, 7.2, 7.2, 0, 0, Math.PI * 2, 0, 0.75, pietra, 64);
  fascia(g, 6.6, 6.6, 0, 0, Math.PI * 2, 0, 0.75, pietra, 64, 3, true);
  const bordo = mesh(new THREE.RingGeometry(6.6, 7.4, 64).rotateX(-Math.PI / 2), pietra, g, 0, 0.76, 0); bordo.castShadow = false;
  const acqua = mesh(new THREE.CircleGeometry(6.6, 64).rotateX(-Math.PI / 2), matAcqua, g, 0, 0.5, 0, 0, false); acqua.castShadow = false;
  // colonna e due coppe
  cil(1.0, 1.3, 1.6, pietra, g, 0, 1.0, 0, 20); cil(0.45, 0.6, 2.2, pietra, g, 0, 2.6, 0, 16);
  const c1 = mesh(new THREE.SphereGeometry(2.6, 28, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2.6), pietra, g, 0, 4.0, 0); c1.scale.y = 0.45;
  mesh(new THREE.CircleGeometry(2.5, 28).rotateX(-Math.PI / 2), matAcqua, g, 0, 3.95, 0, 0, false);
  cil(0.28, 0.4, 1.8, pietra, g, 0, 4.8, 0, 12);
  const c2 = mesh(new THREE.SphereGeometry(1.3, 20, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2.6), pietra, g, 0, 5.75, 0); c2.scale.y = 0.45;
  mesh(new THREE.CircleGeometry(1.25, 20).rotateX(-Math.PI / 2), matAcqua, g, 0, 5.72, 0, 0, false);
  cil(0.12, 0.18, 0.8, pietra, g, 0, 6.1, 0, 8);
  // getti d'acqua (si muovono)
  const mg = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const getto = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, 1.6, 8, 1, true), mg); getto.position.set(0, 7.2, 0); vivo.add(getto); ZAMPILLI.push({ m: getto, base: 1, f: 2.1 });
  for (const [r, y, n] of []) { const vel = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.05, r + 0.3, y - (r > 2 ? 0.5 : 3.95), 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.28, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide })); vel.position.set(0, (y + (r > 2 ? 0.5 : 3.95)) / 2, 0); vivo.add(vel); ZAMPILLI.push({ m: vel, base: 1, f: 0.6, velo: true }); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, gg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, 2.2, 6, 1, true), mg); gg.position.set(Math.cos(a) * 5.2, 1.4, Math.sin(a) * 5.2); gg.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); vivo.add(gg); ZAMPILLI.push({ m: gg, base: 1, f: 1.6 + i * 0.1 }); }
  }
  OST.push({ tipo: 'cer', x: 0, z: 0, r: 7.9 });
  // panchine intorno alla fontana e aiuole
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; if (Math.abs(Math.sin(a)) > 0.92 || Math.abs(Math.cos(a)) > 0.92) continue; PANCHINE.push([Math.cos(a) * 11, Math.sin(a) * 11, Math.atan2(-Math.cos(a), -Math.sin(a))]); }
  // EDICOLA (chiosco ottagonale d'epoca), a sud-ovest della fontana
  const ex = -12.5, ez = 9.5, ge = edificio(ex, ez, Math.atan2(-ex, -ez));
  const verdeE = M({ color: 0x1e4a34, roughness: 0.5 }), oroE = M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.85 });
  const ott = cil(2.6, 2.6, 2.8, verdeE, ge, 0, 1.4, 0, 8); ott.rotation.y = Math.PI / 8;
  const tet = mesh(new THREE.ConeGeometry(3.6, 1.6, 8), verdeE, ge, 0, 3.6, 0); tet.rotation.y = Math.PI / 8;
  box(0.4, 0.4, 0.4, oroE, ge, 0, 4.6, 0); mesh(new THREE.SphereGeometry(0.25, 10, 8), oroE, ge, 0, 4.95, 0);
  const fr = cil(2.75, 2.75, 0.55, M({ color: 0xf2ead8, roughness: 0.6 }), ge, 0, 2.95, 0, 8); fr.rotation.y = Math.PI / 8;
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8 + Math.PI / 8; insegna(ge, 'EDICOLA', 2.0, 0.42, Math.sin(a) * 2.76, 2.95, Math.cos(a) * 2.76, { colore: '#1e4a34', font: '700 #px "Barlow Condensed"', spaz: 6, ry: a, w: 512, h: 108, size: 90 }); }
  // banco con i giornali e le bustine
  box(3.2, 1.0, 1.0, verdeE, ge, 0, 0.5, 2.7);
  for (let i = 0; i < 6; i++) { const p = quadro(ge, 0.42, 0.56, -1.25 + i * 0.5, 1.15, 3.05, (gg, W, H) => { gg.fillStyle = '#f4f1e8'; gg.fillRect(0, 0, W, H); gg.fillStyle = i % 2 ? '#d8141c' : '#1b1b1b'; gg.fillRect(W * 0.08, H * 0.06, W * 0.84, H * 0.14); gg.fillStyle = '#9a978f'; for (let r = 0; r < 7; r++) gg.fillRect(W * 0.08, H * (0.3 + r * 0.09), W * (r % 3 ? 0.84 : 0.5), H * 0.04); }, { px: 128 }); p.rotation.x = -0.5; }
  for (const s of [-1, 1]) { box(0.8, 2.0, 0.12, verdeE, ge, s * 3.0, 1.0, 1.2); }
  // v17: di sera l'edicola è accesa: banco illuminato dall'interno, lanterne sotto la gronda, luce calda a terra
  quadro(ge, 2.9, 1.3, 0, 1.85, 2.55, (gg, W, H) => { const gr = gg.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#fff1d0'); gr.addColorStop(1, '#f2c27a'); gg.fillStyle = gr; gg.fillRect(0, 0, W, H); gg.fillStyle = '#c9a44a'; for (let i = 0; i < 5; i++) gg.fillRect(W * (0.05 + i * 0.19), H * 0.55, W * 0.15, H * 0.3); }, { interno: true, ei: 0.9 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; mesh(new THREE.SphereGeometry(0.13, 10, 8), MAT.lanterna, ge, Math.sin(a) * 3.05, 2.62, Math.cos(a) * 3.05, 0, false); }
  pozza(ge, 9, 9, 0, 0.07, 1.5, 0xffd8a0, 0.9, null, 'tonda');
  OST.push({ tipo: 'cer', x: ex, z: ez, r: 3.3 });
  PORTE.push({ nome: 'Edicola', sotto: 'Giornali e bustine di figurine', x: ex + (-ex) / Math.hypot(ex, ez) * 4.2, z: ez + (-ez) / Math.hypot(ex, ez) * 4.2, y: 3.2, id: 'edicola' });
}

// ------------------------------------------------------------------ ARREDO in serie (lampioni, panchine, ortensie): istanze
const LAMPIONI = [], PANCHINE = [], ORTENSIE = [], SIEPI = [];
let lampInst = null, aloneInst = null;
function libero(x, z, m = 1) {
  for (const o of OST) {
    if (o.tipo === 'cer') { if (Math.hypot(x - o.x, z - o.z) < o.r + m) return false; }
    else { const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hw + m && Math.abs(dx * s + dz * c) < o.hd + m) return false; }
  }
  return true;
}
function preparaArredo() {
  const R = P.ring;
  // lampioni sul marciapiede esterno (lato musei) e su quello interno
  const lungoEll = (A, B, off, passo, fn) => { const tab = tabellaArco(A, B, Math.PI / 2 + 0.02); for (let s = passo / 2; s < tab.tot; s += passo) { const t = tab.t(s), p = ell(A, B, t), n = normInt(A, B, t); fn(p.x - n.x * off, p.y - n.y * off, t, n); } };
  lungoEll(R.A, R.B, R.W / 2 + 1 + 0.7, 21, (x, z) => { if (Math.abs(x) > 6 || z < 0) LAMPIONI.push([x, z, 'moderno']); });
  lungoEll(R.A, R.B, -(R.W / 2 + 1 + 1.6), 26, (x, z) => { if (Math.abs(x) > 6 && Math.abs(z) > 6) LAMPIONI.push([x, z]); });
  lungoEll(P.anelloInt.A, P.anelloInt.B, P.anelloInt.W / 2 + 1 + 2.0, 19, (x, z) => { if (Math.abs(x) > 6 && Math.abs(z) > 6) LAMPIONI.push([x, z]); });
  lungoEll(P.anelloInt.A, P.anelloInt.B, -(P.anelloInt.W / 2 + 1 + 2.0), 23, (x, z) => { if (Math.abs(x) > 6 && Math.abs(z) > 6) LAMPIONI.push([x, z]); });
  // panchine lungo il marciapiede esterno, rivolte verso la pista
  lungoEll(R.A, R.B, R.W / 2 + 1 + MARC - 1.1, 42, (x, z, t, n) => { if (Math.abs(x) > 8 || z < 0) PANCHINE.push([x, z, Math.atan2(n.x, n.y)]); });
  // lungo i viali
  for (const a of VIALI) {
    const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx;
    for (let r = P.centro + 8; r < 95; r += 15) {
      for (const lato of [-1, 1]) {
        const x = dx * r + nx * lato * 4.3, z = dz * r + nz * lato * 4.3;
        if (distEll(P.anelloInt.A, P.anelloInt.B, x, z) < P.anelloInt.W / 2 + 1 + 3 || distEll(P.ring.A, P.ring.B, x, z) < P.ring.W / 2 + 1 + 1) continue;
        LAMPIONI.push([x, z]);
        const xb = dx * (r + 7.5) + nx * lato * 4.6, zb = dz * (r + 7.5) + nz * lato * 4.6;
        if (distEll(P.anelloInt.A, P.anelloInt.B, xb, zb) > P.anelloInt.W / 2 + 1 + 3.5 && distEll(P.ring.A, P.ring.B, xb, zb) > P.ring.W / 2 + 1 + 4) PANCHINE.push([xb, zb, Math.atan2(-nx * lato, -nz * lato)]);
        // ortensie ai lati dei viali
        for (let k = 0; k < 3; k++) { const rk = r + 3 + k * 2.2, ox = dx * rk + nx * lato * 5.4, oz = dz * rk + nz * lato * 5.4; ORTENSIE.push([ox, oz, rr(0.5, 0.75)]); }
      }
    }
  }
  // viale d'ingresso fuori dalla pista
  for (let z = 112; z < 172; z += 14) for (const lato of [-1, 1]) { LAMPIONI.push([lato * 5.6, z, 'doppio']); ORTENSIE.push([lato * 6.6, z + 5, 0.7], [lato * 6.8, z + 7, 0.6]); if (z % 28 === 0) PANCHINE.push([lato * 5.8, z + 7, -lato * Math.PI / 2]); }
  // lampioni intorno alla piazzetta
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; LAMPIONI.push([Math.cos(a) * (P.centro - 1.2), Math.sin(a) * (P.centro - 1.2), 'doppio']); }
  // ortensie lungo il marciapiede dei musei, nelle aiuole tra un museo e l'altro
  // pulizia: niente sopra ostacoli o acqua
  const ok = ([x, z]) => libero(x, z, 0.6) && !(Math.abs(x) < 1 && Math.abs(z) < 1) && distAcqua(x, z) > 1.5 && !PONTI.some(p => suPonteRett(p, x, z, 1.5));
  const sulVialetto = ([x, z]) => VIALETTI.some(v => { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; return Math.abs(dx * c - dz * s) < v.hw + 1.5 && Math.abs(dx * s + dz * c) < v.hd + 6; });   // v4: niente lampioni o panchine davanti all'imbocco dei vialetti
  for (const arr of [LAMPIONI, PANCHINE]) { const f = arr.filter(l => !sulVialetto(l)); arr.length = 0; arr.push(...f); }
  for (const arr of [LAMPIONI, PANCHINE, ORTENSIE]) { const f = arr.filter(ok); arr.length = 0; arr.push(...f); }
  // v17: niente cespugli sull'asfalto degli anelli (cordolo e marciapiede compresi)
  const fuoriPista = ([x, z]) => distEll(P.ring.A, P.ring.B, x, z) > P.ring.W / 2 + 1 + 2 && distEll(P.anelloInt.A, P.anelloInt.B, x, z) > P.anelloInt.W / 2 + 1 + 2;
  { const f = ORTENSIE.filter(fuoriPista); ORTENSIE.length = 0; ORTENSIE.push(...f); }
}
function costruisciArredoIstanze() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  // LAMPIONE d'epoca nero: base, palo scanalato, capitello, lanterna a 4 vetri, cappello
  const parti = [];
  const add = (geo, y) => { geo.translate(0, y, 0); parti.push(geo); };
  add(new THREE.CylinderGeometry(0.26, 0.34, 0.6, 8), 0.3); add(new THREE.CylinderGeometry(0.17, 0.22, 0.5, 8), 0.85);
  add(new THREE.CylinderGeometry(0.07, 0.09, 3.0, 8), 2.6); add(new THREE.CylinderGeometry(0.14, 0.08, 0.25, 8), 4.2);
  add(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), 4.36);
  add(new THREE.CylinderGeometry(0.3, 0.18, 0.12, 4).rotateY(Math.PI / 4), 4.42);   // base lanterna
  add(new THREE.ConeGeometry(0.42, 0.42, 4).rotateY(Math.PI / 4), 5.32);             // cappello
  add(new THREE.SphereGeometry(0.07, 6, 4), 5.6);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(new THREE.BoxGeometry(0.03, 0.7, 0.03).translate(x * 0.24, 0, z * 0.24), 4.82);
  const geoMetal = BGU.mergeGeometries(parti.map(p => p.index ? p.toNonIndexed() : p));
  const geoVetro = new THREE.CylinderGeometry(0.29, 0.2, 0.68, 4, 1, false).rotateY(Math.PI / 4).translate(0, 4.83, 0);
  // v4: lampioni diversi per zona. «doppio» (viale d'ingresso e piazzetta): due bracci con due lanterne; «moderno» (marciapiede dei musei): palo alto e sottile con testa a LED
  const nl = (g) => g.index ? g.toNonIndexed() : g;
  const dop = [new THREE.CylinderGeometry(0.3, 0.38, 0.7, 8).translate(0, 0.35, 0), new THREE.CylinderGeometry(0.09, 0.11, 4.6, 8).translate(0, 3.0, 0), new THREE.SphereGeometry(0.16, 8, 6).translate(0, 5.35, 0)];
  for (const s of [-1, 1]) { dop.push(new THREE.TorusGeometry(0.55, 0.04, 4, 12, Math.PI / 2).rotateZ(s > 0 ? 0 : Math.PI / 2).translate(s * 0.0, 4.7, 0).scale(1, 1, 1)); dop.push(new THREE.BoxGeometry(1.1, 0.06, 0.06).translate(s * 0.55, 5.2, 0)); dop.push(new THREE.CylinderGeometry(0.26, 0.16, 0.1, 4).rotateY(Math.PI / 4).translate(s * 1.1, 4.55, 0)); dop.push(new THREE.ConeGeometry(0.36, 0.36, 4).rotateY(Math.PI / 4).translate(s * 1.1, 5.32, 0)); dop.push(new THREE.CylinderGeometry(0.04, 0.04, 0.3, 4).translate(s * 1.1, 5.1, 0)); }
  const geoDopM = BGU.mergeGeometries(dop.map(nl)), geoDopV = BGU.mergeGeometries([-1, 1].map(s => nl(new THREE.CylinderGeometry(0.25, 0.17, 0.58, 4).rotateY(Math.PI / 4).translate(s * 1.1, 4.88, 0))));
  const mod = [new THREE.CylinderGeometry(0.16, 0.2, 0.5, 10).translate(0, 0.25, 0), new THREE.CylinderGeometry(0.06, 0.1, 6.4, 10).translate(0, 3.5, 0), new THREE.BoxGeometry(1.6, 0.14, 0.34).translate(0.62, 6.72, 0)];
  const geoModM = BGU.mergeGeometries(mod.map(nl)), geoModV = new THREE.BoxGeometry(1.4, 0.04, 0.24).translate(0.66, 6.63, 0);
  const metModerno = M({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.7 });
  const tipi = { epoca: [geoMetal, geoVetro, MAT.ghisa], doppio: [geoDopM, geoDopV, MAT.ghisa], moderno: [geoModM, geoModV, metModerno] };
  const vetri = [];
  for (const [tipo, [gm, gv, mm]] of Object.entries(tipi)) {
    const lista = LAMPIONI.filter(l => (l[2] || 'epoca') === tipo); if (!lista.length) continue;
    const iM = new THREE.InstancedMesh(gm, mm, lista.length), iV = new THREE.InstancedMesh(gv, MAT.lanterna, lista.length); iM.castShadow = true; iM.receiveShadow = true;
    lista.forEach(([x, z], i) => { const y = suolo(x, z) > 0.3 ? suolo(x, z) : 0; m4.makeRotationY(tipo === 'moderno' ? Math.atan2(x / P.ring.A ** 2, z / P.ring.B ** 2) - Math.PI / 2 : 0).setPosition(x, y, z); iM.setMatrixAt(i, m4); iV.setMatrixAt(i, m4); OST.push({ tipo: 'cer', x, z, r: 0.35 }); });
    scene.add(iM, iV); vetri.push(iV);
  }
  const n = LAMPIONI.length;
  const iMet = vetri[0], iVet = vetri[0];
  lampInst = iVet;
  // aloni di luce a terra (si vedono di sera)
  const alo = tela(128, 128, (gg, W) => { const gr = gg.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(255,214,150,0.9)'); gr.addColorStop(0.5, 'rgba(255,200,130,0.35)'); gr.addColorStop(1, 'rgba(255,190,120,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, W, W); });
  const ma = new THREE.MeshBasicMaterial({ map: alo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  aloneInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), ma, n);
  LAMPIONI.forEach(([x, z], i) => { m4.makeTranslation(x, 0.09, z); aloneInst.setMatrixAt(i, m4); });
  aloneInst.visible = false; scene.add(aloneInst);
  // PANCHINA: doghe di legno e fianchi in ghisa
  const legno = [], ghisa = [];
  for (let k = 0; k < 3; k++) legno.push(new THREE.BoxGeometry(1.8, 0.05, 0.12).translate(0, 0.45, -0.18 + k * 0.15));
  for (let k = 0; k < 3; k++) legno.push(new THREE.BoxGeometry(1.8, 0.11, 0.04).rotateX(-0.25).translate(0, 0.62 + k * 0.14, -0.3 - k * 0.035));
  for (const s of [-1, 1]) { ghisa.push(new THREE.BoxGeometry(0.06, 0.45, 0.06).translate(s * 0.8, 0.22, 0.12)); ghisa.push(new THREE.BoxGeometry(0.06, 0.85, 0.06).rotateX(-0.18).translate(s * 0.8, 0.45, -0.25)); ghisa.push(new THREE.BoxGeometry(0.06, 0.06, 0.55).translate(s * 0.8, 0.42, -0.06)); ghisa.push(new THREE.BoxGeometry(0.06, 0.06, 0.45).translate(s * 0.8, 0.65, 0.0)); }
  const gl = BGU.mergeGeometries(legno.map(g => g.toNonIndexed())), gg = BGU.mergeGeometries(ghisa.map(g => g.toNonIndexed()));
  const iL = new THREE.InstancedMesh(gl, MAT.legnoPanca, PANCHINE.length), iG = new THREE.InstancedMesh(gg, MAT.ghisa, PANCHINE.length);
  if (V7.panchineFatte) { iL.count = 0; iG.count = 0; }
  PANCHINE.forEach(([x, z, r], i) => { q.setFromAxisAngle(up, r); m4.compose(new THREE.Vector3(x, 0, z), q, sc); iL.setMatrixAt(i, m4); iG.setMatrixAt(i, m4); OST.push({ tipo: 'cer', x, z, r: 0.8 }); });
  for (const im of [iL, iG]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  // ORTENSIE bianche: cespuglio verde con palle di fiori
  const gc = new THREE.IcosahedronGeometry(1, 1), gf = new THREE.IcosahedronGeometry(0.38, 1);
  const iC = new THREE.InstancedMesh(gc, MAT.cespuglio, ORTENSIE.length), iF = new THREE.InstancedMesh(gf, MAT.ortensia, ORTENSIE.length * 5);
  let k = 0;
  ORTENSIE.forEach(([x, z, r], i) => {
    const y0 = altTerreno(x, z); m4.compose(new THREE.Vector3(x, y0 + r * 0.7, z), q.setFromAxisAngle(up, rnd() * 6), new THREE.Vector3(r * 1.15, r * 0.85, r * 1.15)); iC.setMatrixAt(i, m4);
    for (let j = 0; j < 5; j++) { const a = j / 5 * Math.PI * 2 + rnd(), d = j === 4 ? 0 : r * 0.62; m4.compose(new THREE.Vector3(x + Math.cos(a) * d, y0 + r * (j === 4 ? 1.45 : 1.05), z + Math.sin(a) * d), q, new THREE.Vector3(r * 0.8, r * 0.8, r * 0.8)); iF.setMatrixAt(k++, m4); }
  });
  for (const im of [iC]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }   // v17: tolte le palle di fiori bianche (sembravano neve)
}

// ------------------------------------------------------------------ FIORI (aiuole miste) e margherite nel prato
const COL_FIORI = { rossi: [0xc8141a, 0xe02a2a, 0xa01018], gialli: [0xf5c516, 0xffd84a, 0xf0a818], blu: [0x3a5ad8, 0x5a4ac8, 0x2a6ae0], verdi: [0xf4f4ee, 0xe8f0d8], lavanda: [0x8a6ac8, 0x9a7ad8, 0x7a5ab8], rose: [0xc8141a, 0xe85a7a, 0xf4f0f0], gerani: [0xe0303a, 0xf06a8a, 0xd8141c], mista: [0xf4f4ee, 0x8a6ac8, 0xc8141a, 0xf06a8a, 0xf5c516] };
function aiuolePiazza() {
  // aiuole tonde intorno alla piazzetta, tra i viali, e ovali lungo l'anello interno
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * Math.PI / 2, r = P.centro + 7; FIORI.push({ g: null, x: Math.cos(a) * r, z: Math.sin(a) * r, w: 7, d: 7, tipo: ['mista', 'lavanda', 'rose', 'gerani'][i], tondo: true }); }
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4 + 0.12, E = P.anelloInt, r = 1 / Math.hypot(Math.cos(a) / (E.A - E.W / 2 - 7), Math.sin(a) / (E.B - E.W / 2 - 7)); const x = Math.cos(a) * r, z = Math.sin(a) * r; if (!libero(x, z, 3) || distAcqua(x, z) < 4) continue; FIORI.push({ g: null, x, z, w: 9, d: 3.5, tipo: ['mista', 'rose', 'lavanda', 'gerani'][i % 4], tondo: true, rot: a + Math.PI / 2 }); }
  // v17: pacciame di corteccia al posto della terra nuda (sembrava un lavoro lasciato a metà)
  if (!MAT.pacciame) { const t = tela(256, 256, (g, W, H) => { g.fillStyle = '#3b2519'; g.fillRect(0, 0, W, H); const cc = ['#5c3722', '#704329', '#2b1a10', '#4a2c1b', '#83532f']; for (let i = 0; i < 2600; i++) { g.save(); g.translate(rnd() * W, rnd() * H); g.rotate(rnd() * 6.3); g.fillStyle = cc[Math.floor(rnd() * cc.length)]; const l = 3 + rnd() * 9; g.fillRect(-l / 2, -1.5, l, 2 + rnd() * 2.5); g.restore(); } for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(70,96,40,0.55)'; g.beginPath(); g.arc(rnd() * W, rnd() * H, 1 + rnd() * 2, 0, 6.3); g.fill(); } }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); MAT.pacciame = M({ map: t, roughness: 0.95 }); }
  for (const f of FIORI) if (!f.g && f.tondo) { const m = mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), MAT.pacciame, null, f.x, altTerreno(f.x, f.z) + 0.05, f.z, f.rot || 0, false); m.scale.set(f.w / 2, 1, f.d / 2); OST.push({ tipo: 'cer', x: f.x, z: f.z, r: Math.min(f.w, f.d) / 2 }); }
}
function costruisciFiori() {
  const foglie = [], fiori = [], col = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const f of FIORI) {
    const n = Math.round(f.w * f.d * (f.tondo ? 3.2 : 4)), cols = COL_FIORI[f.tipo] || COL_FIORI.mista;
    const c = f.g ? Math.cos(f.g.rotation.y) : Math.cos(f.rot || 0), s = f.g ? Math.sin(f.g.rotation.y) : Math.sin(f.rot || 0), ox = f.g ? f.g.position.x : 0, oz = f.g ? f.g.position.z : 0;
    for (let i = 0; i < n; i++) {
      let lx, lz; if (f.tondo) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.92; lx = Math.cos(a) * r * f.w / 2; lz = Math.sin(a) * r * f.d / 2; } else { lx = rr(-f.w / 2 + 0.2, f.w / 2 - 0.2); lz = rr(-f.d / 2 + 0.2, f.d / 2 - 0.2); }
      const bx = f.g ? f.x + lx : f.x + lx * c + lz * s, bz = f.g ? f.z + lz : f.z - lx * s + lz * c;
      const kk = f.g ? f.g.scale.x : 1, x = f.g ? ox + (bx * c + bz * s) * kk : bx, z = f.g ? oz + (-bx * s + bz * c) * kk : bz, y = altTerreno(x, z) + 0.05;
      const hs = f.tipo === 'lavanda' ? 1 : 0, alt = rr(0.25, 0.5);
      foglie.push([x, y + alt * 0.4, z, rr(0.2, 0.32), alt * 0.6]);
      const k = hs ? 2 : 1;
      for (let j = 0; j < k; j++) fiori.push([x + rr(-0.12, 0.12), y + alt * (hs ? 1.1 : 0.85) + j * 0.12, z + rr(-0.12, 0.12), hs ? 0.06 : rr(0.07, 0.12), hs ? 3.2 : 0.8, cols[Math.floor(rnd() * cols.length)]]);
    }
  }
  // margherite e fiorellini sparsi nei prati
  for (let i = 0; i < (mobile ? 4000 : 7000); i++) {
    const t = rnd() * 6.283, r = Math.sqrt(rnd()), x = Math.cos(t) * r * 165, z = Math.sin(t) * r * 150;
    if (zonaPiatta(x, z) || distAcqua(x, z) < 1.5 || !libero(x, z, 0.3)) continue;
    const y = altTerreno(x, z); fiori.push([x, y + 0.08, z, rr(0.035, 0.055), 0.6, rnd() < 0.8 ? 0xffffff : (rnd() < 0.5 ? 0xf5d020 : 0xb08ad8)]);
  }
  // cespuglietti e fiori come «ciuffi» disegnati (tre piani incrociati con trasparenza): molto più veri delle palline
  const ciuffo = (disegna) => { const t = tela(256, 256, (g, W, H) => { g.clearRect(0, 0, W, H); disegna(g, W, H); }); const p1 = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), geo = BGU.mergeGeometries([p1, p1.clone().rotateY(Math.PI / 3), p1.clone().rotateY(-Math.PI / 3)]); const nn = geo.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); return { t, geo }; };
  const foglieC = ciuffo((g, W, H) => { for (let i = 0; i < 70; i++) { const x = W * (0.1 + Math.random() * 0.8), y = H * (0.25 + Math.random() * 0.75), r = 10 + Math.random() * 14, a = Math.random() * 6.28; g.fillStyle = ['#2f5a24', '#3c6e2c', '#4a7f34', '#27501e'][i % 4]; g.beginPath(); g.ellipse(x, y, r, r * 0.45, a, 0, 6.28); g.fill(); } });
  const fioreC = ciuffo((g, W, H) => { for (let i = 0; i < 34; i++) { const x = W * (0.12 + Math.random() * 0.76), y = H * (0.08 + Math.random() * 0.55), r = 7 + Math.random() * 7; for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28 + i; g.fillStyle = `rgba(255,255,255,${0.85 + Math.random() * 0.15})`; g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.62, r * 0.42, a, 0, 6.28); g.fill(); } g.fillStyle = 'rgba(120,90,40,0.9)'; g.beginPath(); g.arc(x, y, r * 0.3, 0, 6.28); g.fill(); g.strokeStyle = 'rgba(70,110,50,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + r); g.lineTo(x + (Math.random() - 0.5) * 8, H); g.stroke(); } });
  const mF = new THREE.MeshStandardMaterial({ map: foglieC.t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const mH = new THREE.MeshStandardMaterial({ map: fioreC.t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 });
  const iF = new THREE.InstancedMesh(foglieC.geo, mF, foglie.length);
  foglie.forEach(([x, y, z, r, h], i) => { m4.compose(v.set(x, y - h * 0.55, z), q.setFromAxisAngle(up, rnd() * 6), sc.set(r * 2.6, h * 1.9, r * 2.6)); iF.setMatrixAt(i, m4); });
  const iH = new THREE.InstancedMesh(fioreC.geo, mH, fiori.length);
  const cc = new THREE.Color();
  fiori.forEach(([x, y, z, r, sy, c], i) => { const prato = r < 0.06; const sz = prato ? r * 4 : 0.5; m4.compose(v.set(x, y - (prato ? 0.07 : 0.3), z), q.setFromAxisAngle(up, rnd() * 6), sc.set(sz, prato ? sz * 0.9 : sz * Math.min(1.6, sy * 0.6 + 0.6), sz)); iH.setMatrixAt(i, m4); iH.setColorAt(i, cc.set(c)); });
  iF.castShadow = true; iF.receiveShadow = true; iH.receiveShadow = true;
  scene.add(iF, iH);
}
// ------------------------------------------------------------------ ciuffi d'erba in 3D vicino a chi cammina
let ERBA = null;
function preparaErba() {
  const tt = tela(128, 128, (g, W, H) => { g.clearRect(0, 0, W, H); for (let i = 0; i < 26; i++) { const x = W * (0.15 + Math.random() * 0.7), h = H * (0.45 + Math.random() * 0.55), cu = (Math.random() - 0.5) * W * 0.3; const gr = g.createLinearGradient(0, H, 0, H - h); gr.addColorStop(0, '#4a6a2a'); gr.addColorStop(1, Math.random() < 0.5 ? '#7ea044' : '#6a9236'); g.strokeStyle = gr; g.lineWidth = 2.2 + Math.random() * 2; g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + cu * 0.3, H - h * 0.5, x + cu, H - h); g.stroke(); } });
  const m = new THREE.MeshStandardMaterial({ map: tt, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const g1 = new THREE.PlaneGeometry(0.6, 0.3).translate(0, 0.14, 0), g2 = g1.clone().rotateY(Math.PI / 3), g3 = g1.clone().rotateY(-Math.PI / 3);
  const geo = BGU.mergeGeometries([g1, g2, g3]);
  // le normali verso l'alto: l'erba prende la luce del prato
  const nn = geo.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
  const max = QUAL_ATT().erba;
  ERBA = new THREE.InstancedMesh(geo, m, Math.max(1, max)); ERBA.count = 0; ERBA.frustumCulled = false; ERBA.receiveShadow = true; scene.add(ERBA);
  ERBA.userData.ultima = new THREE.Vector3(1e9, 0, 0);
}
function aggiornaErba(forza) {
  if (!ERBA) return; const max = QUAL_ATT().erba; if (!max) { ERBA.count = 0; return; }
  if (!forza && ERBA.userData.ultima.distanceTo(pos) < 5) return; ERBA.userData.ultima.copy(pos);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const R = 22; let n = 0; const passo = Math.sqrt(Math.PI * R * R / max) * 1.15;
  for (let gx = Math.floor((pos.x - R) / passo); gx <= (pos.x + R) / passo && n < max; gx++) for (let gz = Math.floor((pos.z - R) / passo); gz <= (pos.z + R) / passo && n < max; gz++) {
    const x = gx * passo + (hash(gx, gz, 3) - 0.5) * passo, z = gz * passo + (hash(gx, gz, 4) - 0.5) * passo;
    if ((x - pos.x) ** 2 + (z - pos.z) ** 2 > R * R) continue;
    if (maschera(x, z) < 0.2 || distAcqua(x, z) < 0.8 || suStrada(x, z)) continue;
    const s = 0.6 + hash(gx, gz, 5) * 0.6;
    m4.compose(v.set(x, altTerreno(x, z) - 0.02, z), q.setFromAxisAngle(up, hash(gx, gz, 6) * 6.28), sc.set(s, s, s)); ERBA.setMatrixAt(n++, m4);
  }
  ERBA.count = n; ERBA.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------------ LA SERA (v3): luna, stelle, festoni di lampadine sul marciapiede dei musei
let LUNA = null, STELLE = null;
function costruisciNotte() {
  // luna: disco luminoso con un alone, alta a sud-est
  const tl = tela(256, 256, (g, W, H) => { const gr = g.createRadialGradient(W / 2, H / 2, W * 0.18, W / 2, H / 2, W / 2); gr.addColorStop(0, 'rgba(255,250,232,1)'); gr.addColorStop(0.36, 'rgba(255,250,232,1)'); gr.addColorStop(0.4, 'rgba(220,230,255,0.35)'); gr.addColorStop(1, 'rgba(160,180,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(200,196,180,0.35)'; for (const [x, y, r] of [[0.44, 0.42, 0.05], [0.56, 0.52, 0.035], [0.47, 0.58, 0.03], [0.55, 0.4, 0.025]]) { g.beginPath(); g.arc(x * W, y * H, r * W, 0, 7); g.fill(); } });
  const ml = new THREE.SpriteMaterial({ map: tl, transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false, opacity: 0 });
  LUNA = new THREE.Sprite(ml); LUNA.scale.setScalar(150); LUNA.position.set(-150, 760, -1500); LUNA.renderOrder = -1; scene.add(LUNA);
  // stelle: punti sulla volta
  const pos = []; for (let i = 0; i < 1400; i++) { const a = rnd() * Math.PI * 2, e = Math.asin(rr(0.12, 1)), r = 1900; pos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
  const gs = new THREE.BufferGeometry(); gs.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  STELLE = new THREE.Points(gs, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); scene.add(STELLE);
  // festoni: fili di lampadine tra un lampione e l'altro, sul marciapiede dei musei
  const R = P.ring, punti = []; lungoEllG(R.A, R.B, R.W / 2 + 1 + 0.7, 21, (x, z) => punti.push([x, z]));
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 }); lamp.userData.eiGiorno = 0.0001; lamp.userData.eiNotte = 3.2; VIVI.insegne.push(lamp);
  const filo = M({ color: 0x222222, roughness: 0.6 });
  const bulbi = [], fili = [];
  for (let i = 0; i < punti.length; i++) {
    const a = punti[i], b = punti[(i + 1) % punti.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L > 26 || PONTE_ANELLO.pts.some(p => Math.hypot(p[0] - a[0], p[1] - a[1]) < 14)) continue;
    const cur = []; for (let k = 0; k <= 16; k++) { const u = k / 16, x = lerp(a[0], b[0], u), z = lerp(a[1], b[1], u), y = 4.3 - Math.sin(u * Math.PI) * 1.1; cur.push(new THREE.Vector3(x, y, z)); if (k % 2 === 1) bulbi.push([x, y - 0.12, z]); }
    fili.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cur), 16, 0.015, 3));
  }
  if (fili.length) { const gm = BGU.mergeGeometries(fili); const mf = new THREE.Mesh(gm, filo); mf.castShadow = false; scene.add(mf); }
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 6, 4), lamp, bulbi.length); const m4 = new THREE.Matrix4();
  bulbi.forEach(([x, y, z], i) => { m4.makeTranslation(x, y, z); im.setMatrixAt(i, m4); }); im.castShadow = false; scene.add(im);
}
function cieloNotte(n) {
  if (!LUNA) return;
  const k = clamp((n - 0.5) * 2, 0, 1); LUNA.material.opacity = k; STELLE.material.opacity = k * 0.85; LUNA.visible = STELLE.visible = k > 0.01;
}

function lungoEllG(A, B, off, passo, fn) { const tab = tabellaArco(A, B, Math.PI / 2 + 0.02); for (let s = passo / 2; s < tab.tot; s += passo) { const t = tab.t(s), p = ell(A, B, t), n = normInt(A, B, t); fn(p.x - n.x * off, p.y - n.y * off, t, n); } }

const COLLE_MCLAREN = 3.0;

// ------------------------------------------------------------------ costruzione degli edifici
function costruisciEdifici() {
  for (const l of LOTTI) {
    const g = edificio(l.x, l.z, l.rot); l.g = g;
    if (l.id === 'arco') { arcoIngresso(g); for (const s of [-1, 1]) ostBox(g, s * 8.2, 0, 2.2, 2.2); continue; }
    g.scale.setScalar(l.sc || 1);
    if (l.id === 'mclaren') g.position.y = COLLE_MCLAREN;   // v4: la McLaren sta su una collinetta e guarda il lago dall'alto                       // facciate ingrandite (le misure dentro restano quelle del disegno)
    const TZ = TERRAZZE[l.id], SC = TZ ? TZ.h / 0.16 * 0.36 : 0;   // v10: museo su una terrazza, con scalinata davanti
    if (TZ) g.position.y = TZ.h;
    const L = l.davanti + 0.5 - SC / g.scale.x;          // vialetto del museo (personalizzato) fino al marciapiede della pista
    MUSEO_CORRENTE = l.id; MUSEI[l.id](g, l); MUSEO_CORRENTE = null;
    VIALETTO[l.id](g, l, L); segnale(g, l, L); if (l.id !== 'mclaren' && l.id !== 'muro' && l.id !== 'ruota' && l.id !== 'alfaromeo') luciFacciata(g, l);
    if (l.id === 'mclaren') { const o = l.ostacolo, [x, z] = aMondo(g, 0, o.cz), k = g.scale.x; PIANORI.push({ x, z, rot: g.rotation.y, a: o.hw * k + 3, b: o.hd * k + 3, h: COLLE_MCLAREN }); }
    if (TZ) terrazzaV10(g, l, TZ, L, SC);
    const o = l.ostacolo; if (o) ostBox(g, 0, o.cz, o.hw, o.hd); else ostBox(g, 0, -l.prof / 2, l.w / 2 + 0.2, l.prof / 2);
    if (l.id === 'ferrari') { ostBox(g, 7.8, 0.2, 1.2, 0.8); ostBox(g, -7.8, 0.2, 1.2, 0.8); }
    if (l.id === 'muro') { PORTE.push(Object.assign({ nome: l.nome, sotto: 'Le squadre mai vincitrici di un GP', y: 4.2, id: l.id }, xz(g, 0, 3))); continue; }
    const pz = l.lago ? 2.0 : l.id === 'redbull' ? 4.2 : l.id === 'ferrari' ? 4.6 : l.id === 'ruota' ? 6 : 2.6;
    PORTE.push(Object.assign({ nome: l.nome, sotto: l.sotto || SPICCHI[l.spicchio], y: (l.id === 'vincitori' ? 5 : 4.2) + (TZ ? TZ.h : 0), id: l.id }, xz(g, 0, pz)));
  }
  for (const e of INTERNI) {
    const g = edificio(e.x, e.z, e.rot); e.g = g;
    // piazzale e collegamento con l'anello interno
    rett(e.w + 2, 9.5, 0.026, MAT.cubetti, 3, g, 0, 4.4);
    INTERNI_COSTR[e.id](g, e); tettoV8(g, e); retroV9(g, e); luciFacciata(g, e);   // v5: luci a terra anche sugli edifici dell'anello interno
    const o = e.ostacolo; if (o) ostBox(g, 0, o.cz, o.hw, o.hd); else ostBox(g, 0, -e.prof / 2, e.w / 2 + 0.2, e.prof / 2);
    if (e.id === 'biblioteca') ostBox(g, 0, -2.2, e.w / 2 + 0.5, 3.0);
    if (e.id === 'cinema') { ostBox(g, 0, h0(e), 0.9, 0.3); }
    PORTE.push(Object.assign({ nome: e.nome, y: 4.0, id: e.id, sotto: e.id === 'biblioteca' ? 'Risultati, record e statistiche' : '' }, xz(g, 0, e.id === 'biblioteca' ? 3.8 : e.id === 'cinema' ? 4.2 : 2.6)));
  }
}
const h0 = () => 0.6;
function xz(g, lx, lz) { const [x, z] = aMondo(g, lx, lz); return { x, z, rot: g.rotation.y }; }

// ------------------------------------------------------------------ fusione per materiale (meno chiamate di disegno sul telefono)
function compatta() {
  statico.updateMatrixWorld(true);
  const secchi = new Map(), via = [];
  const inv = new THREE.Matrix4(), loc = new THREE.Matrix4();
  statico.traverse(o => {
    if (!o.isMesh || o.userData.nonFondere) return;
    let rad = o.parent; while (rad && !rad.userData.radice && rad !== statico) rad = rad.parent;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    const tile = o.material.userData && o.material.userData.tile;
    if (tile) {
      // trama «a scatola» calcolata nello spazio dell'edificio: i mattoni restano dritti e in scala
      inv.copy(rad && rad !== statico ? rad.matrixWorld : new THREE.Matrix4()).invert(); loc.multiplyMatrices(inv, o.matrixWorld);
      const gl = g.clone(); gl.applyMatrix4(loc);
      const p = gl.attributes.position, n = gl.attributes.normal, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v; if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); } uv.setXY(i, u / tile, v / tile); }
    }
    g.applyMatrix4(o.matrixWorld);
    const k = o.material.uuid + '|' + o.castShadow + '|' + o.receiveShadow + '|' + (o.renderOrder || 0);
    if (!secchi.has(k)) secchi.set(k, { mat: o.material, cast: o.castShadow, rec: o.receiveShadow, ro: o.renderOrder, geos: [] });
    secchi.get(k).geos.push(g); via.push(o);
  });
  for (const o of via) o.parent.remove(o);
  for (const s of secchi.values()) {
    const geo = BGU.mergeGeometries(s.geos, false); if (!geo) continue;
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, s.mat); m.castShadow = s.cast; m.receiveShadow = s.rec; m.renderOrder = s.ro; m.matrixAutoUpdate = false;
    scene.add(m);
  }
  scene.add(statico);   // restano solo le cose da non fondere
  return secchi.size;
}

// ------------------------------------------------------------------ ALBERI (EZ-Tree, licenza MIT): vicini in 3D, lontani come sagome
const TIPI_ALBERO = [{"file": "platano1", "specie": "platano", "h": 18, "hh": 78.8, "m": 39.4}, {"file": "platano2", "specie": "platano", "h": 20, "hh": 82.97, "m": 41.48}, {"file": "tiglio1", "specie": "tiglio", "h": 14, "hh": 62.53, "m": 31.27}, {"file": "tiglio2", "specie": "tiglio", "h": 15.5, "hh": 62.31, "m": 31.16}, {"file": "pino1", "specie": "pino", "h": 16, "hh": 62.88, "m": 31.44}, {"file": "pino2", "specie": "pino", "h": 18, "hh": 71.17, "m": 35.58}, {"file": "cipresso1", "specie": "cipresso", "h": 14, "hh": 49.54, "m": 24.77}, {"file": "cipresso2", "specie": "cipresso", "h": 16, "hh": 55.41, "m": 27.7}, {"file": "acero1", "specie": "acero", "h": 10, "hh": 53.36, "m": 26.68}, {"file": "acero2", "specie": "acero", "h": 11, "hh": 56.91, "m": 28.45}];
const ALBERI = [], ALBERI_FISSI = [];
function tipoDi(specie) { const l = TIPI_ALBERO.map((t, i) => [t, i]).filter(([t]) => t.specie === specie); return l[Math.floor(rnd() * l.length)][1]; }
function specieCaso(acqua) { const r = rnd(); if (acqua && r < 0.3) return 'acero'; return r < 0.42 ? 'tiglio' : r < 0.66 ? 'pino' : r < 0.82 ? 'platano' : r < 0.92 ? 'acero' : 'cipresso'; }
function inVista(x, z) { for (const v of VISTE) { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; if (Math.abs(dx * c - dz * s) < v.hw && Math.abs(dx * s + dz * c) < v.hd) return true; } return false; }
function piantaAlberi() {
  const R = P.ring, I = P.anelloInt;
  const vicini = (x, z, d) => ALBERI.some(a => !a.lontano && Math.hypot(a.x - x, a.z - z) < d);
  const ok = (x, z, m = 2.5) => !zonaPiatta(x, z) && libero(x, z, m) && distAcqua(x, z) > 2.5 && !inVista(x, z) && !PONTI.some(p => suPonteRett(p, x, z, 4)) && Math.hypot(x - RUSCELLO[0][0] - 2, z - RUSCELLO[0][1]) > 6;
  const metti = (x, z, specie, s = rr(0.88, 1.12)) => ALBERI.push({ x, z, y: altTerreno(x, z), tipo: tipoDi(specie), s, r: rnd() * 6 });
  // platani in fila lungo i viali (fuori dalla strada, a 6,5 m dall'asse)
  for (const a of VIALI) {
    const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx;
    for (let r = P.centro + 7; r < 100; r += 13) for (const lato of [-1, 1]) {
      const x = dx * r + nx * lato * 6.8, z = dz * r + nz * lato * 6.8;
      if (distEll(R.A, R.B, x, z) < R.W / 2 + 1 + 9 || distEll(I.A, I.B, x, z) < I.W / 2 + 1 + 5 || !libero(x, z, 1.5) || distAcqua(x, z) < 3 || PONTI.some(p => suPonteRett(p, x, z, 4))) continue;
      metti(x, z, 'platano', rr(0.85, 1.0));
    }
  }
  for (let z = R.B + 22; z < 205; z += 14) for (const lato of [-1, 1]) if (libero(lato * 9, z, 1)) metti(lato * 9, z, 'platano', rr(0.85, 1.0));
  // alberi «fissi» chiesti dagli edifici (cipressi della Ferrari ecc.)
  for (const [x, z, sp, s] of ALBERI_FISSI) ALBERI.push({ x, z, y: altTerreno(x, z), tipo: tipoDi(sp), s, r: rnd() * 6 });
  // prati dentro la piazza: gruppi naturali, specie mescolate
  let tent = 0, gruppi = 0;
  while (gruppi < 42 && tent++ < 4000) {
    const t = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), cx = Math.cos(t) * r * (R.A - 14), cz = Math.sin(t) * r * (R.B - 14);
    if (!ok(cx, cz, 3)) continue;
    gruppi++;
    const n = 1 + Math.floor(rnd() * 4), sp0 = specieCaso(distAcqua(cx, cz) < 12);
    for (let k = 0; k < n; k++) { const x = cx + rr(-7, 7), z = cz + rr(-7, 7); if (!ok(x, z, 2.2) || vicini(x, z, 6.5)) continue; metti(x, z, rnd() < 0.6 ? sp0 : specieCaso(false)); }
  }
  // tra un museo e l'altro e dietro (mai davanti alle facciate)
  const tab = tabellaArco(P.fac.A, P.fac.B, Math.PI / 2);
  for (let s = 0; s < tab.tot; s += 5.5) for (const off of [6, -6, -18, -30]) {
    const t = tab.t(s + rr(-2, 2)), p = ell(P.fac.A, P.fac.B, t), n = normInt(P.fac.A, P.fac.B, t), x = p.x - n.x * (off + rr(-2, 2)), z = p.y - n.y * (off + rr(-2, 2));
    if (Math.abs(x) < 16 && z > 0) continue;
    if (!libero(x, z, 3.2) || inVista(x, z) || distAcqua(x, z) < 3 || vicini(x, z, 7)) continue;
    metti(x, z, off === 6 ? (rnd() < 0.5 ? 'cipresso' : 'tiglio') : specieCaso(false));
  }
  // la cintura di bosco intorno (solo sagome)
  for (let i = 0; i < 800; i++) {
    const t = rnd() * Math.PI * 2, k = rr(1.12, 2.3), x = Math.cos(t) * P.limite.A * k, z = Math.sin(t) * P.limite.B * k;
    if (Math.abs(x) < 16 && z > 0) continue;
    ALBERI.push({ x, z, y: 0, tipo: tipoDi(rnd() < 0.5 ? 'tiglio' : rnd() < 0.5 ? 'pino' : 'platano'), s: rr(0.9, 1.3), r: rnd() * 6, lontano: true });
  }
  // v17: nessun albero sull'asfalto degli anelli (alcuni finivano in mezzo alla pista esterna)
  { const f = ALBERI.filter(a => a.lontano || (distEll(R.A, R.B, a.x, a.z) > R.W / 2 + 1 + 3 && distEll(I.A, I.B, a.x, a.z) > I.W / 2 + 1 + 2)); ALBERI.length = 0; ALBERI.push(...f); }
  for (const a of ALBERI) if (!a.lontano) OST.push({ tipo: 'cer', x: a.x, z: a.z, r: 0.6 });
}
function vicinoRuscello(x, z) { return distRuscello(x, z).d; }

const IMP = [], VICINI = [];   // sagome (per tipo) e modelli 3D (per tipo)
let VICINO = QUAL_ATT().vicino;
async function caricaAlberi(prog) {
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const tl = new THREE.TextureLoader();
  let fatti = 0;
  await Promise.all(TIPI_ALBERO.map(async (T2, ti) => {
    const [gltf, imp] = await Promise.all([loader.loadAsync('alberi/' + T2.file + '.glb'), tl.loadAsync('alberi/' + T2.file + '_imp.webp')]);
    imp.colorSpace = THREE.SRGBColorSpace;
    const scala = T2.h / T2.hh;
    const lista = ALBERI.filter(a => a.tipo === ti);
    // modelli 3D: un'istanza per ogni albero vicino (ricalcolate mentre si cammina)
    const parti = [];
    gltf.scene.traverse(o => { if (o.isMesh) parti.push(o); });
    VICINI[ti] = parti.map(p => {
      const mat = p.material; if (mat.map) mat.map.anisotropy = ANISO;
      if (mat.alphaTest) { mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }
      const im = new THREE.InstancedMesh(p.geometry, mat, lista.length); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      im.userData.scala = scala; scene.add(im); return im;
    });
    // sagome: due piani incrociati
    const lato = T2.m * 2 * scala;
    const g1 = new THREE.PlaneGeometry(lato, lato).translate(0, lato / 2 - (T2.m - T2.hh / 2) * scala * 0, 0), g2 = g1.clone().rotateY(Math.PI / 2);
    const gi = BGU.mergeGeometries([g1, g2]);
    const mi = new THREE.MeshStandardMaterial({ map: imp, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
    const ii = new THREE.InstancedMesh(gi, mi, lista.length); ii.castShadow = false; ii.receiveShadow = false;
    // la sagoma è centrata sul riquadro dell'albero: alzala perché la base tocchi terra
    ii.userData = { lista, sh: (T2.hh / 2 - T2.m) * scala };
    IMP[ti] = { inst: ii, lista, scala };
    scene.add(ii);
    fatti++; prog && prog(fatti / TIPI_ALBERO.length);
  }));
  aggiornaAlberi(true);
}
let ultimaPosAlberi = new THREE.Vector3(1e9, 0, 0);
function aggiornaAlberi(forza) {
  if (!forza && ultimaPosAlberi.distanceTo(pos) < 6) return;
  ultimaPosAlberi.copy(pos);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  IMP.forEach((I, ti) => {
    if (!I) return;
    let ni = 0, nv = 0;
    for (const a of I.lista) {
      const d = Math.hypot(a.x - pos.x, a.z - pos.z);
      q.setFromAxisAngle(up, a.r);
      if (d < VICINO && !a.lontano) {
        s.setScalar(a.s * I.scala); m4.compose(v.set(a.x, a.y - 0.1, a.z), q, s);
        for (const im of VICINI[ti]) im.setMatrixAt(nv, m4); nv++;
      } else {
        s.setScalar(a.s); m4.compose(v.set(a.x, I.inst.userData.sh * a.s + a.y, a.z), q, s); I.inst.setMatrixAt(ni++, m4);
      }
    }
    I.inst.count = ni; I.inst.instanceMatrix.needsUpdate = true;
    for (const im of VICINI[ti]) { im.count = nv; im.instanceMatrix.needsUpdate = true; }
  });
  sporco = true;
}

// ------------------------------------------------------------------ CIELO, SOLE (ora vera), NUVOLE, MONTAGNE
let sky, sole, emi, pmrem, envRT = null;
// cielo fotografico a 360° (Poly Haven, CC0): di giorno sostituisce il cielo calcolato
const CIELO_SCELTO = 'alps_field';   // v11: Alpi vere (Poly Haven, CC0) al posto delle montagne disegnate
let envHDR = null;
async function caricaRiflessi() { try { const { RGBELoader } = await import('three/addons/loaders/RGBELoader.js'); const t = await new RGBELoader().loadAsync('hdr/quarry_01_1k.hdr'); t.mapping = THREE.EquirectangularReflectionMapping; envHDR = pmrem.fromEquirectangular(t).texture; } catch (e) { envHDR = null; } }
let CIELO_TRAMONTO = false; let cieloFoto = null, cieloEnv = null, cieloInfo = null, SEGNO_ROT = 1, cieloSera = null;
async function caricaCielo() {
  try {
    const info = await (await fetch('risorse/cielo/cielo.json')).json(); cieloInfo = info[CIELO_SCELTO]; if (!cieloInfo) return;
    const W = qualIdx <= 1 ? 4096 : 2048;
    cieloFoto = await new THREE.TextureLoader().loadAsync(`risorse/cielo/${CIELO_SCELTO}_${W}.webp`);
    cieloFoto.mapping = THREE.EquirectangularReflectionMapping; cieloFoto.colorSpace = THREE.SRGBColorSpace;
    cieloEnv = pmrem.fromEquirectangular(cieloFoto);
    try { cieloSera = await new THREE.TextureLoader().loadAsync(`risorse/cielo/${CIELO_SCELTO}_notte_${W}.webp`); cieloSera.mapping = THREE.EquirectangularReflectionMapping; cieloSera.colorSpace = THREE.SRGBColorSpace; } catch (e) { cieloSera = null; }   // v13: le stesse montagne di sera, con le stelle
    if (parametri.get('segno')) SEGNO_ROT = +parametri.get('segno');
  } catch (e) { cieloFoto = null; }
}
const NUVOLE = [];
let ORA_FORZATA = null;
function oraLocale() {
  if (ORA_FORZATA !== null) return { h: ORA_FORZATA, g: 172 };
  const p = parametri.get('ora'); if (p) return { h: parseFloat(p), g: 172 };
  const d = new Date(), fmt = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d);
  const h = +fmt.find(x => x.type === 'hour').value + (+fmt.find(x => x.type === 'minute').value) / 60;
  const inizio = new Date(d.getFullYear(), 0, 0), g = Math.floor((d - inizio) / 864e5);
  return { h, g };
}
function posizioneSole() {
  const { h, g } = oraLocale(), lat = 45.5 * Math.PI / 180;
  const dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (g + 10));
  const estate = g > 88 && g < 300 ? 1 : 0;                     // ora legale (circa)
  const solare = h - estate - 0.25;                               // fuso di Roma rispetto al meridiano dell'Italia centrale
  const H = (solare - 12) * 15 * Math.PI / 180;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;   // da nord, in senso orario
  return { el, az, h };
}
function costruisciCielo() {
  sky = new Sky(); sky.scale.setScalar(4500); scene.add(sky);
  const u = sky.material.uniforms; u.turbidity.value = 2.2; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.003; u.mieDirectionalG.value = 0.82;
  sole = new THREE.DirectionalLight(0xffffff, 3); sole.castShadow = true;
  const S = QUAL_ATT().ombra; sole.shadow.mapSize.set(S, S); renderer.shadowMap.enabled = QUAL_ATT().ombre;
  const c = sole.shadow.camera; c.left = -75; c.right = 75; c.top = 75; c.bottom = -75; c.near = 10; c.far = 420;
  sole.shadow.bias = -0.0004; sole.shadow.normalBias = 0.04;
  scene.add(sole, sole.target);
  emi = new THREE.HemisphereLight(0xcfe3ff, 0x5a6a3a, 1.0); scene.add(emi);
  pmrem = new THREE.PMREMGenerator(renderer);
  // montagne lontane: tre file di creste, sempre più chiare con la distanza
  [[1350, 220, 0x5f7a86, 3], [1900, 380, 0x7c95a6, 7], [2600, 560, 0x9fb3c4, 11]].forEach(([r, hmax, col, seme], fila) => {
    const N = 360, pos = [], colr = [], idx = [], c0 = new THREE.Color(col), neve = new THREE.Color(0xf4f7fb);
    for (let i = 0; i <= N; i++) {
      const t = i / N * Math.PI * 2;
      // le montagne alte stanno soprattutto a nord (dietro la biblioteca), più basse a sud
      const env = 0.45 + 0.55 * Math.max(0, -Math.sin(t)) ** 0.7;
      const hh = hmax * env * (0.35 + 0.65 * fbm(t * 9 + seme, seme, seme, 5)) * (fila === 2 ? 1 : 0.9);
      const x = Math.cos(t) * r, z = Math.sin(t) * r;
      pos.push(x, -20, z, x, hh, z);
      const cc = c0.clone().multiplyScalar(0.85); colr.push(cc.r, cc.g, cc.b);
      const ct = hh > hmax * 0.62 && fila > 0 ? neve.clone().lerp(c0, 0.25) : c0; colr.push(ct.r, ct.g, ct.b);
    }
    for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })); m.renderOrder = -10 + fila; m.userData.montagna = true; scene.add(m);
    MONTAGNE.push(m);
  });
  // colline verdi vicine e un borgo con il campanile (si vedono anche con il cielo fotografico)
  {
    const N = 240, pos = [], col = [], idx = [], c0 = new THREE.Color(0x6f8a52), c1 = new THREE.Color(0x8aa06a);
    const R0 = 520, R1 = 900, colle = t => 35 + 70 * fbm(t * 6 + 3, 2, 21, 4) + 60 * Math.max(0, Math.cos(t - 4.0)) ** 3;
    for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, h = colle(t); for (const [r, y, c] of [[R0, -5, c0], [lerp(R0, R1, 0.55), h, c1], [R1, h * 0.7, c1]]) { pos.push(Math.cos(t) * r, y, Math.sin(t) * r); col.push(c.r, c.g, c.b); } }
    for (let i = 0; i < N; i++) { const k = i * 3; idx.push(k, k + 1, k + 3, k + 3, k + 1, k + 4, k + 1, k + 2, k + 4, k + 4, k + 2, k + 5); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const colli = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); colli.userData.borgo = true; scene.add(colli); MONTAGNE.push(colli);
    // borgo: case, chiesa e campanile su una collina a nord-est
    const borgo = new THREE.Group(); borgo.userData.borgo = true; MONTAGNE.push(borgo); scene.add(borgo);
    const muri = [0xe8d8b8, 0xd8b890, 0xf0e4c8, 0xd0a878, 0xe0c8a0].map(c => new THREE.MeshLambertMaterial({ color: c })), tetto = new THREE.MeshLambertMaterial({ color: 0xa8502e });
    const borghi = [[4.0, 1.0, 24], [2.3, 0.9, 12]];
    for (const [ta, scala, n] of borghi) {
      const r = lerp(R0, R1, 0.55) - 30, cx = Math.cos(ta) * r, cz = Math.sin(ta) * r, cy = colle(ta) * 0.92;
      semeR = 999 + n;
      for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 60 * scala, w = rr(8, 14) * scala, h = rr(7, 12) * scala, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d * 0.6, y = cy - d * 0.25;
        const casa = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * 0.8), muri[i % 5]); casa.position.set(x, y + h / 2, z); casa.rotation.y = rnd() * 6; borgo.add(casa);
        const t = new THREE.Mesh(new THREE.ConeGeometry(w * 0.72, h * 0.4, 4), tetto); t.position.set(x, y + h + h * 0.2, z); t.rotation.y = casa.rotation.y + Math.PI / 4; t.scale.z = 0.8; borgo.add(t); }
      const camp = new THREE.Mesh(new THREE.BoxGeometry(6 * scala, 38 * scala, 6 * scala), muri[0]); camp.position.set(cx + 10, cy + 19 * scala, cz); borgo.add(camp);
      const cu = new THREE.Mesh(new THREE.ConeGeometry(4.6 * scala, 9 * scala, 4), tetto); cu.position.set(cx + 10, cy + (38 + 4.5) * scala, cz); cu.rotation.y = Math.PI / 4; borgo.add(cu);
      const ch = new THREE.Mesh(new THREE.BoxGeometry(14 * scala, 14 * scala, 26 * scala), muri[2]); ch.position.set(cx - 4, cy + 7 * scala, cz + 4); borgo.add(ch);
      const cht = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 10 * scala, 7 * scala, 4, 1), tetto); cht.position.set(cx - 4, cy + 17.5 * scala, cz + 4); cht.rotation.y = Math.PI / 4; cht.scale.set(1, 1, 1.9); borgo.add(cht);
      // cipressi intorno al borgo
      for (let i = 0; i < 14; i++) { const a = rnd() * 6.28, d = rr(40, 90) * scala, cip = new THREE.Mesh(new THREE.ConeGeometry(2.6, 18, 6), new THREE.MeshLambertMaterial({ color: 0x2c4a2c })); cip.position.set(cx + Math.cos(a) * d, cy - d * 0.2 + 9, cz + Math.sin(a) * d * 0.6); borgo.add(cip); }
    }
  }
  // nuvole: sagome morbide disegnate
  const tex4 = [0, 1, 2, 3].map(s => { const c = cnv(256, 128), g = c.getContext('2d'); for (let i = 0; i < 26; i++) { const x = 40 + rnd() * 176, y = 70 + (rnd() - 0.5) * 30 * (1 - Math.abs(x - 128) / 128), r = 18 + rnd() * 30 * (1 - Math.abs(x - 128) / 160); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; });
  for (let i = 0; i < 34; i++) {
    const m = new THREE.SpriteMaterial({ map: tex4[i % 4], transparent: true, depthWrite: false, fog: false, opacity: rr(0.75, 0.95) });
    const sp = new THREE.Sprite(m), t = rnd() * Math.PI * 2, r = rr(500, 2400), h = rr(380, 900);
    sp.position.set(Math.cos(t) * r, h, Math.sin(t) * r); const s = rr(260, 560); sp.scale.set(s, s * 0.45, 1); sp.renderOrder = -5;
    scene.add(sp); NUVOLE.push(sp);
  }
}
const MONTAGNE = [];
let notte = 0;
function aggiornaLuce() {
  const { el, az } = posizioneSole();
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  sky.material.uniforms.sunPosition.value.copy(dir).multiplyScalar(1000);
  const alto = clamp(Math.sin(el) / 0.5, 0, 1), giorno = clamp((el + 0.1) / 0.2, 0, 1);
  notte = 1 - giorno;
  // di notte il «sole» diventa la luna: luce fredda e debole dall'alto
  const lucePos = giorno > 0.02 ? dir.clone() : new THREE.Vector3(-0.4, 0.8, 0.3).normalize();
  sole.userData.dir = lucePos;
  sole.color.setHSL(0.09, lerp(0.75, 0.12, alto), lerp(0.62, 0.97, alto)).lerp(new THREE.Color(0x9fb4e0), notte);
  sole.intensity = lerp(0.7, lerp(1.4, 3.1, alto), giorno);   // v17: la sera un po' più chiara (si vedono le facciate)
  emi.intensity = lerp(0.95, lerp(0.7, 1.15, alto), giorno);
  emi.color.set(0xcfe3ff).lerp(new THREE.Color(0x5b72a8), notte); emi.groundColor.set(0x5a6a3a).lerp(new THREE.Color(0x2a2a30), notte);
  renderer.toneMappingExposure = parseFloat(parametri.get('esp') || '0.68') * lerp(2.1, 1, giorno);
  // cielo per i riflessi del vetro
  const scSky = new THREE.Scene(), s2 = new Sky(); s2.scale.setScalar(1000); s2.material.uniforms.sunPosition.value.copy(sky.material.uniforms.sunPosition.value);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) s2.material.uniforms[k].value = sky.material.uniforms[k].value;
  scSky.add(s2);
  if (envRT) envRT.dispose(); envRT = pmrem.fromScene(scSky, 0, 0.1, 1100);
  scene.environment = envHDR && giorno > 0.3 ? envHDR : envRT.texture; scene.environmentIntensity = envHDR && giorno > 0.3 ? lerp(0.5, 0.9, alto) : lerp(0.15, 0.55, giorno);
  sky.visible = true;
  if (notte > 0.5) { scene.background = new THREE.Color(0x14223f); sky.visible = false; } else scene.background = null;
  cieloNotte(notte);
  const foto = cieloFoto && giorno > 0.35;
  if (foto) {
    // giro la foto perché il suo sole stia dove sta il sole vero adesso
    const phi = (cieloInfo.sole_u - 0.5) * Math.PI * 2, psi = Math.atan2(-Math.cos(az), Math.sin(az)), beta = (phi - psi) * SEGNO_ROT;
    scene.background = cieloFoto; scene.backgroundRotation.set(0, beta, 0); scene.environment = cieloEnv.texture; scene.environmentRotation.set(0, beta, 0);
    scene.backgroundIntensity = lerp(0.75, 1, alto) * lerp(0.3, 1, clamp((giorno - 0.35) / 0.5, 0, 1));   /* v15: verso sera la foto si scurisce */ scene.environmentIntensity = lerp(0.35, 0.6, alto); sky.visible = false;
  } else if (cieloFoto && cieloSera && !CIELO_TRAMONTO) {   // v13: di sera e di notte le stesse Alpi, scure, col cielo stellato
    const phi = (cieloInfo.sole_u - 0.5) * Math.PI * 2, psi = Math.atan2(-Math.cos(az), Math.sin(az)), beta = (phi - psi) * SEGNO_ROT;
    scene.background = cieloSera; scene.backgroundRotation.set(0, beta, 0); scene.backgroundIntensity = lerp(1, 3.2, clamp(giorno / 0.35, 0, 1)); sky.visible = false;
    scene.environmentRotation.set(0, 0, 0); if (STELLE) STELLE.visible = false;
  } else { scene.backgroundRotation.set(0, 0, 0); scene.environmentRotation.set(0, 0, 0); scene.backgroundIntensity = 1; }
  for (const m of MONTAGNE) m.visible = !cieloFoto;   // v11/v13: con la foto delle Alpi niente colline e borgo disegnati, a qualsiasi ora
  for (const n of NUVOLE) n.visible = !cieloFoto;
  const nebbia = foto && cieloInfo.nebbia ? new THREE.Color(cieloInfo.nebbia) : new THREE.Color().setHSL(0.58, 0.35, lerp(0.1, 0.8, giorno));
  scene.fog = new THREE.Fog(nebbia, 260, 3400);
  for (const m of MONTAGNE) if (m.material && !m.userData.borgo) m.material.color.setScalar(lerp(0.18, 1, giorno));
  for (const n of NUVOLE) { n.material.color.setRGB(lerp(0.07, 1, giorno), lerp(0.08, 1, giorno), lerp(0.13, 1, giorno)); n.material.opacity = lerp(0.2, 0.85, giorno); }
  for (const m of MONTAGNE) if (m.material && !m.userData.borgo) m.material.color.setScalar(lerp(0.32, 1, giorno));
  // luci della sera
  MAT.lanterna.emissiveIntensity = lerp(0.0, 2.1, notte);   // v17: teste dei lampioni meno «palla» MAT.lanterna.color.set(notte > 0.3 ? 0xffe2b0 : 0xf4f4ee);
  if (aloneInst) { aloneInst.visible = notte > 0.05; aloneInst.material.opacity = notte * 0.5; }   // v17: pozze dei lampioni più morbide
  for (const m of VIVI.interni) m.emissiveIntensity = m.userData.eiGiorno * lerp(1, 1.22, notte);   // di notte le vetrine sono accese «a giorno»
  for (const m of LUCI_NOTTE) m.opacity = notte * m.userData.notte * 0.45;   // v17
  for (const m of LETTERE_MAT) m.emissiveIntensity = lerp(m.userData.eiGiorno, m.userData.eiNotte, notte);
  regolaRitocco();
  for (const m of VIVI.insegne) m.emissiveIntensity = Math.min(2.2, (m.userData.eiGiorno || 0.6) * lerp(1, 1.9, notte) + (m.userData.eiNotte || 0) * notte * 0.75);   // v17: neon meno abbaglianti
  sporco = true;
}
function seguiOmbra() {
  const d = sole.userData.dir || new THREE.Vector3(0, 1, 0);
  const c = new THREE.Vector3(pos.x + Math.sin(yaw) * -30, 0, pos.z + Math.cos(yaw) * -30);
  sole.target.position.copy(c); sole.position.copy(c).addScaledVector(d, 200); sole.target.updateMatrixWorld();
}


// ------------------------------------------------------------------ chi cammina
const pos = new THREE.Vector3(0, OCCHI, 150);
let yaw = 0, pitch = 0.1, stato = 'carica', corsa = true;
let yawT = 0, pitchT = 0.1;   // lo sguardo segue il dito con un filo di morbidezza
const vel = new THREE.Vector2();
function dentroLimite(x, z) { return (x / 194) ** 2 + (z / 175) ** 2 < 1   /* v11: si arriva fino al bosco, colline comprese */ || (Math.abs(x) < 4.4 && z > 0 && z < 206); }
function bloccato(x, z) {
  const r = 0.35;
  for (const o of OST) {
    if (o.tipo === 'cer') { if (Math.hypot(x - o.x, z - o.z) < o.r + r) { if (o.acqua && suPonte(x, z)) continue; return true; } }
    else { if (o.hw > 1 && o.hd > 1 && suPonte(x, z)) continue;   // v17: sui ponti e sul pontile contano solo i parapetti, non gli ingombri degli edifici vicini
      const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hw + r && Math.abs(dx * s + dz * c) < o.hd + r) return true; }
  }
  return false;
}
function prova(n) { return dentroLimite(n.x, n.z) && !bloccato(n.x, n.z) && !inAcqua(n.x, n.z); }

// ------------------------------------------------------------------ comandi: joystick, tastiera, dito
const joy = { id: null, x: 0, y: 0, cx: 0, cy: 0 };
const JR = 46;
function muoviJoy(e) { let dx = e.clientX - joy.cx, dy = e.clientY - joy.cy; const L = Math.hypot(dx, dy); if (L > JR) { dx *= JR / L; dy *= JR / L; } $('pomello').style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; joy.x = dx / JR; joy.y = -dy / JR; }
$('joy').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (joy.id !== null) return; try { $('joy').setPointerCapture(e.pointerId); } catch (_) { } const r = $('joy').getBoundingClientRect(); joy.cx = r.left + r.width / 2; joy.cy = r.top + r.height / 2; joy.id = e.pointerId; $('joy').classList.add('usato'); muoviJoy(e); nascondiSugg(); });
$('joy').addEventListener('pointermove', e => { if (e.pointerId === joy.id) { e.preventDefault(); muoviJoy(e); } });
const lasciaJoy = e => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; $('pomello').style.transform = ''; $('joy').classList.remove('usato'); };
$('joy').addEventListener('pointerup', lasciaJoy); $('joy').addEventListener('pointercancel', lasciaJoy);
const tasti = new Set();
addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; tasti.add(k); if (k === 'm') apriMappa(!$('mappa').classList.contains('vis')); if (k === 'Escape') apriMappa(false); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault(); });
addEventListener('keyup', e => tasti.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
addEventListener('blur', () => tasti.clear());
const dita = new Map();
canvas.addEventListener('pointerdown', e => { e.preventDefault(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { } dita.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.style.cursor = 'grabbing'; nascondiSugg(); });
canvas.addEventListener('pointermove', e => {
  const d = dita.get(e.pointerId); if (!d || (stato !== 'libero' && stato !== 'treno')) return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
  if (dita.size > 1) return;
  const k = (camera.fov * Math.PI / 180) / innerHeight * 1.5;
  // v8: lo sguardo segue il dito (dito a sinistra = guardo a sinistra), come per su e giù
  if (stato === 'treno') { guardaTreno = clamp(guardaTreno - dx * k, -2.6, 2.6); pitchT = clamp(pitchT + dy * k, -0.6, 0.6); sporco = true; return; }
  yawT -= dx * k; pitchT = clamp(pitchT + dy * k, -0.9, 0.9); sporco = true;
});
const fineDito = e => { dita.delete(e.pointerId); if (!dita.size) canvas.style.cursor = 'grab'; };
canvas.addEventListener('pointerup', fineDito); canvas.addEventListener('pointercancel', fineDito);
canvas.addEventListener('contextmenu', e => e.preventDefault());
$('btnCorri').onclick = () => { corsa = !corsa; $('corriTesto').textContent = corsa ? 'Cammina' : 'Corri'; $('btnCorri').classList.toggle('attivo', !corsa); };

let timerSugg;
function sugg(t, ms) { const s = $('sugg'); s.textContent = t; s.classList.add('vis'); clearTimeout(timerSugg); if (ms) timerSugg = setTimeout(nascondiSugg, ms); }
function nascondiSugg() { $('sugg').classList.remove('vis'); }
function finestra(html) { $('finestraCorpo').innerHTML = html + '<button id="chiudiF">Chiudi</button>'; $('finestra').classList.add('vis'); $('chiudiF').onclick = () => $('finestra').classList.remove('vis'); }
$('btnCrediti').onclick = () => finestra('<h2>Crediti</h2><p>Persone: Microsoft Rocketbox Avatar Library, licenza MIT, Copyright (c) 2020 Microsoft. Monoposto Ferrari: modelli 3D di Dave Love («Tyler_Dave», Sketchfab) come nel Museo Ferrari. Foto nelle vetrine: archivio di Tutto F1 (crediti nel Museo Ferrari). Riflessi: HDRI «quarry_01» e cielo e montagne «alps_field» di Poly Haven, CC0. Foglie dei bossi «LeafSet024» di ambientCG, CC0. Suoni da OpenGameArt, CC0: passi di Fantozzi, Corsica_S e GboxMikeFozzy; uccelli e acqua di Thimras; vento di Some Weirdo; grilli di Wolfgang_. Campanella del trenino e musica della giostra sono create dal programma.</p><p>Piazza costruita in codice con three.js (licenza MIT). Facciate dei musei ricavate dalle tavole approvate di «Tutto F1».</p><p>Alberi generati con EZ-Tree di Daniel Greenheck (licenza MIT).</p><p>Prato, asfalto, pietre, mattoni e cielo: foto libere di Poly Haven e ambientCG (CC0). Il resto è disegnato dal programma.</p>' + creditiV7());

// ------------------------------------------------------------------ etichetta della porta più vicina
let portaVicina = null;
function cercaPorta() {
  // v24: entro 5 m la porta vale da qualunque parte si guardi (anche fermi contro la facciata, con il punto della porta alle spalle);
  // più lontano, fino a 14 m, basta guardare più o meno verso la porta
  let best = null, bd = 1e9;
  for (const p of PORTE) {
    const d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d > 14) continue;
    const vicino = d < 5, a = Math.atan2(-(p.x - pos.x), -(p.z - pos.z));
    if (!vicino && Math.abs(angDiff(yaw, a)) > 1.1) continue;
    const peso = vicino ? d - 100 : d;   // una porta vicina vince sempre su una lontana
    if (peso < bd) { bd = peso; best = p; }
  }
  return best;
}
function mostraEtichetta(p) { portaVicina = p; aggiornaEntra(p); aggiornaGuarda(); const e = $('etichetta'); if (!p) { e.classList.remove('vis'); return; } $('eNome').textContent = p.nome; $('eSotto').textContent = p.sotto || ''; $('eSotto').style.display = p.sotto ? '' : 'none'; e.classList.add('vis'); }
const vtmp = new THREE.Vector3();
function piazzaEtichetta() { if (!portaVicina) return; vtmp.set(portaVicina.x, portaVicina.y || 4, portaVicina.z).project(camera); const e = $('etichetta'); if (vtmp.z > 1) { e.style.opacity = 0; return; } e.style.opacity = ''; e.style.left = ((vtmp.x + 1) / 2 * innerWidth) + 'px'; e.style.top = ((1 - vtmp.y) / 2 * innerHeight) + 'px'; }

// ------------------------------------------------------------------ MAPPA con teletrasporto
const mappa = { s: 1, ox: 0, oy: 0, punti: [] };
function apriMappa(si) { $('mappa').classList.toggle('vis', si); if (si) disegnaMappa(); }
$('btnMappa').onclick = () => apriMappa(true);
$('chiudiMappa').onclick = () => apriMappa(false);
const COL_SPICCHIO = { C: '#d8141c', P: '#8a6a3a', A: '#d9a400', V: '#1f4fb5' };
function disegnaMappa() {
  const c = $('mappaTela'), r = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  c.width = r.width * dpr; c.height = r.height * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = r.width, H = r.height, ruota = H > W * 1.15;   // telefono in verticale: la mappa ruota di 90°
  const largM = 2 * (P.fac.A + 52), altM = 2 * (P.fac.B + 44);
  const s = ruota ? Math.min(W / altM, H / largM) : Math.min(W / largM, H / altM);
  mappa.s = s; mappa.ruota = ruota; mappa.cx = W / 2; mappa.cy = H / 2;
  const T2 = (x, z) => ruota ? [W / 2 - z * s, H / 2 + x * s] : [W / 2 + x * s, H / 2 + z * s];
  g.fillStyle = '#e9efd9'; g.fillRect(0, 0, W, H);
  const ellisse = (A, B, lw, col) => { g.beginPath(); for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2, [x, y] = T2(A * Math.cos(t), B * Math.sin(t)); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineWidth = lw * s; g.strokeStyle = col; g.stroke(); };
  g.beginPath(); for (let i = 0; i <= 120; i++) { const t = i / 120 * Math.PI * 2, [x, y] = T2(P.limite.A * Math.cos(t), P.limite.B * Math.sin(t)); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.fillStyle = '#d9e6c0'; g.fill();
  ellisse(P.ring.A, P.ring.B, 22, '#e7e1d2'); ellisse(P.ring.A, P.ring.B, P.ring.W, '#55585c');
  ellisse(P.anelloInt.A, P.anelloInt.B, P.anelloInt.W + 7, '#e7e1d2'); ellisse(P.anelloInt.A, P.anelloInt.B, P.anelloInt.W, '#55585c');
  for (const a of VIALI) { const t = a * Math.PI / 180, [x0, y0] = T2(0, 0), [x1, y1] = T2(Math.cos(t) * (a === 90 ? 160 : 95), Math.sin(t) * (a === 90 ? 160 : 82)); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = 7 * s; g.strokeStyle = '#e7e1d2'; g.stroke(); }
  { const [a0, a1] = VIALETTO_BIB, [x0, y0] = T2(...a0), [x1, y1] = T2(...a1); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = 3.4 * s; g.strokeStyle = '#e7e1d2'; g.stroke(); }
  const [cx, cy] = T2(0, 0); g.beginPath(); g.arc(cx, cy, P.centro * s, 0, 7); g.fillStyle = '#e7e1d2'; g.fill();
  g.beginPath(); g.arc(cx, cy, 7 * s, 0, 7); g.fillStyle = '#7fb3c8'; g.fill();
  // ruscello
  g.fillStyle = '#7fb3c8'; for (const [x0, z0, r] of LAGO.cerchi) { const [x, y] = T2(x0, z0); g.beginPath(); g.arc(x, y, r * s, 0, 7); g.fill(); }
  for (let i = 0; i < puntiR.length - 1; i++) { const [ax, az, aw] = puntiR[i], [bx, bz] = puntiR[i + 1]; const [x0, y0] = T2(ax, az), [x1, y1] = T2(bx, bz); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = Math.max(2, aw * 2 * s); g.strokeStyle = '#7fb3c8'; g.lineCap = 'round'; g.stroke(); }
  // edifici
  mappa.punti = [];
  const rettangolo = (gr, w, d, cz, col) => { const ps = [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]].map(([lx, lz]) => T2(...aMondo(gr, lx, lz + cz))); g.beginPath(); ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = col; g.fill(); };
  g.font = `600 ${Math.max(10, Math.min(13, 9 * s * 1.6))}px "Barlow Condensed"`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of LOTTI) {
    if (l.id === 'arco') { const [x, y] = T2(l.x, l.z); g.fillStyle = '#d8141c'; g.fillRect(x - 10 * s, y - 2 * s, 20 * s, 4 * s); continue; }
    rettangolo(l.g, l.w, l.prof, 0, COL_SPICCHIO[l.spicchio]);
    const porta = PORTE.find(p => p.nome === l.nome);
    const dd = l.prof * (l.sc || 1) + 9, [tx, ty] = T2(l.x - l.n.x * dd, l.z - l.n.y * dd);
    const corto = l.id === 'caschi' ? 'Caschi' : l.id === 'ruota' ? 'Ruota' : l.id === 'muro' ? 'Muro squadre' : l.id === 'pionieri' ? 'Pionieri' : l.id === 'vincitori' ? 'Vincitori s.t.' : l.id === 'brawn' ? 'Brawn GP' : l.nome.replace('Museo ', '');
    etichettaMappa(g, corto, tx, ty);
    mappa.punti.push({ porta, x: T2(l.x, l.z) });
  }
  for (const e of INTERNI) { rettangolo(e.g, e.w, e.prof, 0, '#3a3833'); const porta = PORTE.find(p => p.nome === e.nome); const [tx, ty] = T2(e.x - e.n.x * (e.prof / 2), e.z - e.n.y * (e.prof / 2)); etichettaMappa(g, e.nome.replace('Museo dei ', '').replace('Museo delle ', '').replace('Negozio dei ', '').replace(' della F1', ''), tx, ty, '#fff', true); mappa.punti.push({ porta, x: T2(e.x, e.z) }); }
  { const p = PORTE.find(p => p.id === 'edicola'); const [x, y] = T2(-12.5, 9.5); g.beginPath(); g.arc(x, y, 3 * s, 0, 7); g.fillStyle = '#1e4a34'; g.fill(); etichettaMappa(g, 'Edicola', x, y + 12); mappa.punti.push({ porta: p, x: [x, y] }); }
  { const p = PORTE.find(p => p.id === 'infopoint'); if (p) { const [x, y] = T2(INFO.x, INFO.z); g.fillStyle = '#2b2e33'; g.fillRect(x - 4 * s, y - 3 * s, 8 * s, 6 * s); g.fillStyle = '#d8141c'; g.fillRect(x - 4 * s, y - 3 * s, 8 * s, 1.2 * s); etichettaMappa(g, 'Info point', x, y + 12); mappa.punti.push({ porta: p, x: [x, y] }); } }
  { const [x, y] = T2(0, 118); etichettaMappa(g, 'Ingresso', x + (ruota ? 0 : 0), y + (ruota ? 0 : 12)); mappa.punti.push({ porta: { x: 0, z: 118, rot: 0, ingresso: true }, x: [x, y] }); }
  // io
  const [ix, iy] = T2(pos.x, pos.z), dirx = -Math.sin(yaw), dirz = -Math.cos(yaw), [fx, fy] = T2(pos.x + dirx * 10, pos.z + dirz * 10);
  const ang = Math.atan2(fy - iy, fx - ix);
  g.save(); g.translate(ix, iy); g.rotate(ang); g.beginPath(); g.moveTo(11, 0); g.lineTo(-7, 7); g.lineTo(-3, 0); g.lineTo(-7, -7); g.closePath(); g.fillStyle = '#d8141c'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.fill(); g.stroke(); g.restore();
}
function etichettaMappa(g, t, x, y, col = '#1b1b1b', fondoScuro = false) { const w = g.measureText(t).width + 8; g.fillStyle = fondoScuro ? 'rgba(58,56,51,.92)' : 'rgba(255,255,255,.9)'; g.fillRect(x - w / 2, y - 8, w, 16); g.fillStyle = col; g.fillText(t, x, y + 0.5); }
$('mappaTela').addEventListener('pointerup', e => {
  const r = $('mappaTela').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = null, bd = 34; for (const p of mappa.punti) { const d = Math.hypot(p.x[0] - x, p.x[1] - y); if (d < bd) { bd = d; best = p; } }
  if (best && best.porta) sceltaMappa(best.porta);
});
function teletrasporta(p) {
  apriMappa(false); $('velo').classList.add('vis');
  setTimeout(() => {
    if (p.ingresso) { pos.set(0, OCCHI, 150); yaw = 0; }
    else if (p.id === 'pontile') { pos.set(p.x, OCCHI + suolo(p.x, p.z), p.z); yaw = p.rot; }
    else if (true) {
      // ci si mette qualche metro davanti alla porta, rivolti verso l'edificio
      const dx = Math.sin(p.rot), dz = Math.cos(p.rot);
      let d = 7; let n = new THREE.Vector3(p.x + dx * d, OCCHI, p.z + dz * d); while (!prova(n) && d < 20) { d += 1; n.set(p.x + dx * d, OCCHI, p.z + dz * d); }
      pos.copy(n); yaw = Math.atan2(dx, dz);
    }
    pitch = pitchT = 0.12; yawT = yaw; vel.set(0, 0); seguiOmbra(); aggiornaAlberi(true); aggiornaErba(true); sporco = true;
    setTimeout(() => $('velo').classList.remove('vis'), 120);
  }, 380);
}

// ------------------------------------------------------------------ ciclo
let tempo = 0;
let tAuto = 0;
function aggiorna(dt) {
  tempo += dt;
  if ((tAuto += dt) > 0.7) { tAuto = 0; vicinoAuto(); }
  if (stato === 'libero') {
    let jx = joy.x, jy = joy.y; const jl = Math.hypot(jx, jy);
    if (jl < 0.14) { jx = jy = 0; } else { const f = Math.pow((jl - 0.14) / 0.86, 1.4) / jl; jx *= f; jy *= f; }
    const ky = (tasti.has('w') || tasti.has('ArrowUp') ? 1 : 0) - (tasti.has('s') || tasti.has('ArrowDown') ? 1 : 0);
    const kx = (tasti.has('d') ? 1 : 0) - (tasti.has('a') ? 1 : 0);
    const gira = (tasti.has('ArrowLeft') ? 1 : 0) - (tasti.has('ArrowRight') ? 1 : 0) + (tasti.has('q') ? 1 : 0) - (tasti.has('e') ? 1 : 0);
    if (gira) { yawT += gira * 1.6 * dt; sporco = true; }
    // il joystick gira anche un po' lo sguardo quando lo si spinge di lato (come nei musei)
    // v13: il joystick a destra/sinistra GIRA (si cammina e si sterza insieme, come al volante): niente passo di lato
    if (jx) { yawT -= jx * 1.9 * dt; sporco = true; }
    { const ks = 1 - Math.exp(-dt * 16); const dy = angDiff(yaw, yawT), dp = pitchT - pitch; if (Math.abs(dy) > 1e-4 || Math.abs(dp) > 1e-4) { yaw += dy * ks; pitch += dp * ks; sporco = true; } }
    const vm = (corsa !== tasti.has('Shift')) ? VCORSA : VCAMMINA;
    const tx = clamp(kx, -1, 1) * vm * 0.85, ty = clamp(jy + ky, -1, 1) * vm;
    const kk = 1 - Math.exp(-dt * 7);
    vel.x += (tx - vel.x) * kk; vel.y += (ty - vel.y) * kk;
    if (Math.abs(vel.x) < 0.003 && Math.abs(vel.y) < 0.003 && !tx && !ty) vel.set(0, 0);
    if (vel.x || vel.y) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const mx = (fx * vel.y + rx * vel.x) * dt, mz = (fz * vel.y + rz * vel.x) * dt;
      const n = pos.clone(); n.x += mx; n.z += mz;
      if (prova(n) || (bloccato(pos.x, pos.z) && dentroLimite(n.x, n.z) && !inAcqua(n.x, n.z))) pos.copy(n);   // v17: se si è rimasti «incastrati» (es. tornando da un museo) si può sempre uscire
      else { const a = pos.clone(); a.x += mx; if (prova(a)) pos.copy(a); else { const b = pos.clone(); b.z += mz; if (prova(b)) pos.copy(b); else vel.multiplyScalar(0.5); } }
      pos.y = OCCHI + suolo(pos.x, pos.z) + Math.sin(tempo * (vm > 2 ? 11 : 7.5)) * 0.018 * Math.min(1, Math.hypot(vel.x, vel.y));
      seguiOmbra(); aggiornaAlberi(false); aggiornaErba(false); aggiornaFrecce();
      sporco = true;
    }
    const p = cercaPorta(); if (p !== portaVicina) mostraEtichetta(p);
  }
  // acqua, fontana, nuvole, pedane che girano
  T.acquaN.offset.set(tempo * 0.055, tempo * 0.032 + Math.sin(tempo * 0.4) * 0.02);   // v17: l'acqua si muove davvero
  if (matAcquaR) { matAcquaR.normalMap.offset.set(-tempo * 0.32, Math.sin(tempo * 0.7) * 0.03); matSchiuma.map.offset.set(-tempo * 0.45, 0); }
  for (const z of ZAMPILLI) { if (z.velo) z.m.material.opacity = 0.22 + Math.sin(tempo * 3 + z.f) * 0.06; else z.m.scale.y = 1 + Math.sin(tempo * z.f * 3) * 0.08; }
  for (const n of NUVOLE) { n.position.x += dt * 2.2; if (n.position.x > 2600) n.position.x = -2600; }
  for (const v of VIVI.giranti) v.rotation.y += dt * 0.35;
  giraRuote(dt);
  aggiornaVita(dt); aggiornaV7(dt); muoviTeli(tempo); muoviBandierine(tempo);
  muoviPersone(dt);
  for (const a of ANATRE) { a.f += dt * a.v; const x = a.c[0] + Math.cos(a.f) * a.r, z = a.c[1] + Math.sin(a.f) * a.r; a.g.position.set(x, LAGO.livello + 0.06 + Math.sin(tempo * 2 + a.r) * 0.015, z); a.g.rotation.y = Math.atan2(-Math.sin(a.f) * Math.sign(a.v), Math.cos(a.f) * Math.sign(a.v)); }
  for (const b of BANDIERE) { const p = b.geometry.attributes.position; if (!b.userData.x0) b.userData.x0 = Float32Array.from(p.array); const x0 = b.userData.x0; for (let i = 0; i < p.count; i++) { const xx = x0[i * 3] + 0.65; p.setZ(i, Math.sin(xx * 3 - tempo * 4) * 0.12 * xx); } p.needsUpdate = true; }
  if (FRECCE.inst) { FRECCE.inst.material.emissiveIntensity = 0.6 + Math.sin(tempo * 4) * 0.4; }
  if (misura.attiva) misuraFps(dt);
  sporco = true;
}
const PROVA = parametri.has('prova');
let ultimo = performance.now(), frameLenti = 0, frameTot = 0;
function dimensiona() { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 68 : 60; camera.updateProjectionMatrix(); if (composer) { composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); } sporco = true; if ($('mappa').classList.contains('vis')) disegnaMappa(); }
addEventListener('resize', dimensiona);
function disegna(dt) {
  camera.position.copy(pos); camera.rotation.set(clamp(pitch, -1.2, 1.2), yaw, 0, 'YXZ'); camera.updateMatrixWorld();
  piazzaEtichetta();
  if (composer) composer.render(); else renderer.render(scene, camera);
}
function ciclo(now) {
  requestAnimationFrame(ciclo);
  const dt = Math.min(0.05, (now - ultimo) / 1000); ultimo = now;
  if (stato === 'carica' || PROVA) return;
  aggiorna(dt);
  if (!sporco) return; sporco = false;
  disegna(dt);
}
// per le prove automatiche: mettersi in un punto e scattare
window.__piazza = {
  porte: () => PORTE.map(p => ({ id: p.id, x: p.x, z: p.z })), vicina: () => portaVicina ? portaVicina.id : null, entra: () => !$("eEntra").hidden,   // v24: per provare le porte
  vai(x, z, yawDeg, pitchDeg = 3, y = null) { pos.set(x, y ?? (OCCHI + suolo(x, z)), z); yaw = yawT = yawDeg * Math.PI / 180; pitch = pitchT = pitchDeg * Math.PI / 180; seguiOmbra(); aggiornaAlberi(true); aggiornaErba(true); if (portaVicina) mostraEtichetta(cercaPorta()); },
  sonda(nx, ny) { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), camera); const h = rc.intersectObjects(scene.children, true).slice(0, 4); return h.map(i => ({ d: +i.distance.toFixed(2), tipo: i.object.material.type, col: i.object.material.color && i.object.material.color.getHexString(), em: i.object.material.emissive && i.object.material.emissive.getHexString(), ei: i.object.material.emissiveIntensity, map: !!i.object.material.map, emap: !!i.object.material.emissiveMap, side: i.object.material.side, transp: i.object.material.transparent, vis: i.object.material.visible, op: i.object.material.opacity, n: i.face && i.face.normal.toArray().map(v => +v.toFixed(2)) })); },
  porta(nome) { return PORTE.find(p => p.nome === nome || p.id === nome); },
  vaiLotto(id, off = 0, pitchDeg = 5, lat = 0, dyaw = 0, avanti = 0) { const l = LOTTI.find(q => q.id === id); const a = Math.atan2(l.z, l.x), t = tDaDirezione(P.ring.A, P.ring.B, a), p = ell(P.ring.A, P.ring.B, t), n = normInt(P.ring.A, P.ring.B, t); let x = p.x + n.x * off + n.y * lat, z = p.y + n.y * off - n.x * lat; x -= n.x * avanti; z -= n.y * avanti; const yaw = Math.atan2(-(l.x - x), -(l.z - z)) * 180 / Math.PI + dyaw; this.vai(x, z, yaw, pitchDeg); return [x, z]; },
  vaiPorta(id, d = 20, pitchDeg = 5, lat = 0, dyaw = 0) { const p = PORTE.find(q => q.id === id || q.nome === id); if (!p) return false; const s = Math.sin(p.rot), c = Math.cos(p.rot); const x = p.x + s * d + c * lat, z = p.z + c * d - s * lat; this.vai(x, z, p.rot * 180 / Math.PI + dyaw, pitchDeg); return true; },
  alberi: () => { const c = {}; for (const a of ALBERI) { if (a.lontano) continue; const k = TIPI_ALBERO[a.tipo].specie; c[k] = (c[k] || 0) + 1; } return c; },
  lago: () => ({ centro: LAGO.centro, dir: LAGO.dir, rIn: LAGO.rIn, rOut: LAGO.rOut, ponti: PONTI.map(p => [+p.x.toFixed(1), +p.z.toFixed(1), +(p.rot * 180 / Math.PI).toFixed(0), p.gobba]) }),
  scatta() { muoviPersone(0.016); disegna(0.016); return true; },
  simula(sec, passo = 1 / 30) { muoviTeli(sec); muoviBandierine(sec); for (let t = 0; t < sec; t += passo) { aggiornaVita(passo); aggiornaV7(passo); giraRuote(passo); muoviPersone(passo); } return true; },
  fuochi() { avviaFuochi(120); return true; },
  teli() { return TELI.slice(0, 3).map(T => { const v = new THREE.Vector3(); T.m.getWorldPosition(v); return [T.tipo, v.toArray().map(n => +n.toFixed(1))]; }).concat([TELI.length]); },
  vaiTreno(d = 14, lat = 9) { const T = VITA.treni, p = puntoAnello(T.s + d, T.off + lat), q = T.pezzi[1].position; pos.set(p.x, OCCHI + suolo(p.x, p.z), p.z); yaw = yawT = Math.atan2(-(q.x - p.x), -(q.z - p.z)); pitch = pitchT = -0.05; seguiOmbra(); aggiornaAlberi(true); aggiornaErba(true); return [T.s, T.modo]; },
  ai_fuochi() { vaiAiFuochi(); return true; },
  luna() { return LUNA ? { v: LUNA.visible, o: LUNA.material.opacity, p: LUNA.position.toArray(), inScena: !!LUNA.parent, cam: camera.position.toArray() } : null; },
  async auto(r = 110) { await vicinoAuto(r); await vicinoAuto(r); disegna(0.016); return POSTI_AUTO.filter(p => p.stato === 2).length; },
  lotti: () => LOTTI.map(l => ({ id: l.id, x: +l.x.toFixed(1), z: +l.z.toFixed(1), rot: +(l.rot * 180 / Math.PI).toFixed(1), n: [l.n.x, l.n.y] })),
  info: () => ({ disegni: renderer.info.render.calls, triangoli: renderer.info.render.triangles, geometrie: renderer.info.memory.geometries, trame: renderer.info.memory.textures }),
  async esporta(raggio = 160) {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
    const out = new THREE.Group(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), cc = new THREE.Color();
    scene.updateMatrixWorld(true);
    scene.traverse(o => {
      if (!o.visible) return; let p = o.parent; while (p) { if (!p.visible) return; p = p.parent; }
      if (o.isInstancedMesh) {
        const perCol = new Map();
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m4); m4.premultiply(o.matrixWorld); v.setFromMatrixPosition(m4);
          if (Math.hypot(v.x - pos.x, v.z - pos.z) > raggio) continue;
          let mat = o.material; if (o.instanceColor) { o.getColorAt(i, cc); const k = cc.getHexString(); if (!perCol.has(k)) { const mm = o.material.clone(); mm.color.copy(cc); perCol.set(k, mm); } mat = perCol.get(k); }
          const mm = new THREE.Mesh(o.geometry, mat); mm.matrixAutoUpdate = false; mm.matrix.copy(m4); out.add(mm);
        }
      } else if (o.isMesh && !(o.material && o.material.isShaderMaterial) && !o.isSky) {
        const mm = new THREE.Mesh(o.geometry, o.material); mm.matrixAutoUpdate = false; mm.matrix.copy(o.matrixWorld); out.add(mm);
      }
    });
    const glb = await new GLTFExporter().parseAsync(out, { binary: true, maxTextureSize: 2048 });
    const b = new Uint8Array(glb); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
    camera.updateMatrixWorld();
    const { el, az } = posizioneSole();
    return { glb: btoa(s), cam: camera.matrixWorld.toArray(), fov: camera.fov, aspect: camera.aspect, sole: [el, az] };
  },
  mappa: (si) => apriMappa(si), qualita: (i) => impostaQualita(i, false), strada: (id) => { const p = PORTE.find(q => q.id === id || q.nome === id); mostraStrada(p); return FRECCE.n; }, ora: (h) => { parametri.set('ora', h); aggiornaLuce(); },
};

async function avvia() {
  try {
    avanz(4, 'Caratteri…');
    await Promise.race([Promise.all(['700 40px "Barlow Condensed"', '600 40px "Barlow Condensed"', '400 20px "Barlow"', '500 20px "Barlow"', '20px "Source Serif 4"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]);
    avanz(8, 'Materiali…'); await caricaFoto(); await pausa();
    creaTrame(); creaMateriali(); trameFoglie(); v7Trame();
    avanz(16, 'La pianta…'); await pausa();
    calcolaLotti(); calcolaInterni(); controllaSovrapposizioni(); preparaVialettoBib();
    costruisciCielo(); await caricaCielo(); await caricaRiflessi();
    avanz(22, 'I musei…'); await pausa();
    costruisciEdifici(); await costruisciLettere();
    avanz(36, 'Il ruscello e il lago…'); await pausa();
    preparaAcqua(); preparaColline(); zoneV17(); preparaMaschera(); collineV10();
    await caricaV7Base();
    costruisciPonti();
    avanz(44, 'Il prato…'); await pausa();
    costruisciTerreno();
    costruisciAcqua(); costruisciVitaLago();
    avanz(54, 'La fontana e l\'edicola…'); await pausa();
    V7.fontanaVera = !!V7.mod.fontana; costruisciCentro(); costruisciInfopoint();
    avanz(58, 'Fiori, lampioni e panchine…'); await pausa();
    preparaArredo(); aiuolePiazza(); bossiDaAiuole(); v7Arredo(); costruisciArredoIstanze(); costruisciV7(); costruisciFiori(); costruisciNotte(); costruisciVita(); costruisciStriscioni(); luciIngressiV17();
    piantaAlberi();
    preparaErba(); preparaFrecce();
    avanz(64, 'Si mette in ordine…'); await pausa();
    scene.add(vivo);
    cespugliVeri();
    const nm = compatta();
    aggiornaLuce(); seguiOmbra();
    avanz(70, 'Gli alberi…');
    await caricaAlberi(k => avanz(70 + k * 26, 'Gli alberi…'));
    await caricaAutoFerrari();
    await caricaPersone([...scenarioFerrari(), ...scenarioPiazza()]); await scaldaPersone();
    await preparaRitocco();
    avanz(100, 'Pronti');
    renderer.compile(scene, camera);
    stato = 'libero'; aggiornaErba(true);
    if (AUTO_Q && !PROVA) avviaMisura();
    $('joy').hidden = false; $('btnCorri').hidden = false;
    $('carica').classList.add('via');
    setTimeout(() => sugg(mobile ? 'Pollice sul cerchio per muoverti · trascina per guardare · mappa e qualità in alto' : 'W A S D o frecce per muoverti · trascina per guardare · M per la mappa', 7000), 900);
    setInterval(aggiornaLuce, 5 * 60 * 1000);
    window.__pronto = true;
    sporco = true;
  } catch (e) {
    console.error(e);
    $('errore').style.display = 'flex'; $('errore').textContent = 'Qualcosa non è andato: ' + (e && e.message || e);
  }
}
requestAnimationFrame(ciclo);
avvia();

// ------------------------------------------------------------------ qualità grafica (menu)
function impostaQualita(i, salva = true) {
  qualIdx = i; const q = QUAL_ATT(); if (salva) { scrivi('tuttof1_piazza_qualita2', q.id); AUTO_Q = false; misura.attiva = false; }
  if (!parametri.get('pr')) pr = q.pr;
  renderer.shadowMap.enabled = q.ombre;
  if (sole.shadow.mapSize.x !== q.ombra) { sole.shadow.mapSize.set(q.ombra, q.ombra); if (sole.shadow.map) { sole.shadow.map.dispose(); sole.shadow.map = null; } }
  scene.traverse(o => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => m.needsUpdate = true); } });
  VICINO = q.vicino; aggiornaAlberi(true);
  if (ERBA && ERBA.instanceMatrix.count < q.erba) { scene.remove(ERBA); ERBA = null; preparaErba(); }
  aggiornaErba(true);
  dimensiona(); sporco = true;
}
$('btnQualita').onclick = () => {
  const righe = `<button data-i="-1" class="${AUTO_Q ? 'att' : ''}"><b>Automatica</b>Consigliata: la piazza si regola da sola su questo dispositivo${AUTO_Q ? ' (ora: ' + QUAL_ATT().nome + ')' : ''}</button>` + QUAL.map((q, i) => `<button data-i="${i}" class="${!AUTO_Q && i === qualIdx ? 'att' : ''}"><b>${q.nome}</b>${['La più bella: piena risoluzione, ombre nitide, alberi 3D anche lontano, tanta erba', 'Bellissima e fluida sui telefoni buoni', 'Molto bella, un po\' più leggera', 'Buona, per telefoni medi', 'Semplice, per telefoni vecchi', 'La più leggera: niente ombre'][i]}</button>`).join('');
  finestra(`<h2>Qualità grafica</h2><p>Scegli quanto deve essere bella la piazza. Se va a scatti, scendi di un livello. La scelta resta su questo dispositivo.</p><div class="livelli">${righe}</div>`);
  document.querySelectorAll('.livelli button').forEach(b => b.onclick = () => { if (+b.dataset.i < 0) { AUTO_Q = true; scrivi('tuttof1_piazza_qualita2', ''); impostaQualita(0, false); avviaMisura(); $('finestra').classList.remove('vis'); sugg('Qualità automatica: la piazza si regola da sola', 3000); return; } impostaQualita(+b.dataset.i); $('finestra').classList.remove('vis'); sugg('Qualità: ' + QUAL_ATT().nome, 2500); });
};
// v14 · QUALITÀ AUTOMATICA: misura la fluidità a giri di 3 secondi; se va sotto i ~30 fotogrammi al secondo
// scende di un livello e rimisura, finché va liscia (o arriva a «Leggera"). Il livello trovato resta per la volta dopo.
const misura = { attiva: false, t: 0, n: 0, giri: 0, buoni: 0, attesa: 0 };
function avviaMisura() { Object.assign(misura, { prima: 0, attiva: true, t: 0, n: 0, giri: 0, buoni: 0, attesa: 2 }); }
function misuraFps() {
  sporco = true; const ora = performance.now(), dt = (ora - (misura.prima || ora)) / 1000; misura.prima = ora;   // tempo vero tra i fotogrammi
  if (dt > 1.5 || document.hidden) return;   // scheda nascosta o pausa: non conta
  if (misura.attesa > 0) { misura.attesa -= dt; return; }
  misura.t += dt; misura.n++;
  if (misura.t < 3) return;
  const media = misura.t / misura.n; misura.t = 0; misura.n = 0; misura.giri++;
  if (media > 0.034 && qualIdx < QUAL.length - 1) {
    impostaQualita(qualIdx + 1, false); scrivi('tuttof1_piazza_auto', QUAL_ATT().id); misura.buoni = 0; misura.attesa = 1.5;
    sugg('Qualità automatica: ' + QUAL_ATT().nome, 2500);
  } else if (++misura.buoni >= 2 || misura.giri > 10) { misura.attiva = false; scrivi('tuttof1_piazza_auto', QUAL_ATT().id); }
}
// ------------------------------------------------------------------ mappa: «vai» oppure «mostrami la strada» (frecce a terra)
function sceltaMappa(p) {
  apriMappa(false);
  finestra(`<h2>${p.nome || 'Ingresso'}</h2><p>Vuoi andarci subito o preferisci che ti mostri la strada con le frecce a terra?</p><div class="scelta"><button id="scTele">Vai subito</button><button id="scStrada" class="sec">Mostrami la strada</button></div>`);
  $('chiudiF').style.display = 'none';
  $('scTele').onclick = () => { $('finestra').classList.remove('vis'); teletrasporta(p); };
  $('scStrada').onclick = () => { $('finestra').classList.remove('vis'); mostraStrada(p); sugg('Segui le frecce gialle a terra', 4000); };
}
const FRECCE = { inst: null, nodi: [], meta: null, n: 0 };
function preparaFrecce() {
  // grafo: i due anelli (marciapiedi), i viali, il viale d'ingresso
  const nodi = [], lati = new Map(); const add = (x, z) => { nodi.push([x, z]); return nodi.length - 1; }; const lega = (a, b) => { const d = Math.hypot(nodi[a][0] - nodi[b][0], nodi[a][1] - nodi[b][1]); (lati.get(a) || lati.set(a, []).get(a)).push([b, d]); (lati.get(b) || lati.set(b, []).get(b)).push([a, d]); };
  const anello = (A, B, off) => { const tab = tabellaArco(A, B, 0), n = Math.round(tab.tot / 6), ids = []; for (let i = 0; i < n; i++) { const t = tab.t(i * tab.tot / n), p = ell(A, B, t), nn = normInt(A, B, t); ids.push(add(p.x - nn.x * off, p.y - nn.y * off)); } ids.forEach((id, i) => lega(id, ids[(i + 1) % ids.length])); return ids; };
  const est = anello(P.ring.A, P.ring.B, P.ring.W / 2 + 1 + 3.5), int = anello(P.anelloInt.A, P.anelloInt.B, 0);
  const vicino = (ids, x, z) => { let b = ids[0], bd = 1e9; for (const i of ids) { const d = Math.hypot(nodi[i][0] - x, nodi[i][1] - z); if (d < bd) { bd = d; b = i; } } return b; };
  const c = add(0, 0);
  for (const a of VIALI) { const t = a * Math.PI / 180; let prev = c; for (let r = P.centro + 2; r < 100; r += 6) { const x = Math.cos(t) * r, z = Math.sin(t) * r; if (distAcqua(x, z) < 0.5 && !suPonte(x, z) && !suStrada(x, z)) continue; const id = add(x, z); lega(prev, id); prev = id; } lega(prev, vicino(est, nodi[prev][0], nodi[prev][1])); lega(vicino(int, Math.cos(t) * P.anelloInt.A, Math.sin(t) * P.anelloInt.B), vicino(nodi.map((_, i) => i).filter(i => i > c), Math.cos(t) * P.anelloInt.A, Math.sin(t) * P.anelloInt.B)); }
  { let prev = vicino(est, 0, P.ring.B + 8); for (let z = P.ring.B + 14; z < 200; z += 8) { const id = add(0, z); lega(prev, id); prev = id; } }
  FRECCE.nodi = nodi; FRECCE.lati = lati; FRECCE.est = est; FRECCE.int = int; FRECCE.c = c;
  const sh = new THREE.Shape(); sh.moveTo(0, 0.9); sh.lineTo(0.75, -0.2); sh.lineTo(0.35, -0.2); sh.lineTo(0.35, -0.9); sh.lineTo(-0.35, -0.9); sh.lineTo(-0.35, -0.2); sh.lineTo(-0.75, -0.2); sh.closePath();
  const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color: 0xffd23a, emissive: 0xffb000, emissiveIntensity: 0.8, transparent: true, opacity: 0.92, depthWrite: false });
  FRECCE.inst = new THREE.InstancedMesh(g, m, 200); FRECCE.inst.count = 0; FRECCE.inst.frustumCulled = false; FRECCE.inst.renderOrder = 4; scene.add(FRECCE.inst);
}
function dijkstra(da, a) {
  const N = FRECCE.nodi.length, dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), fatto = new Uint8Array(N); dist[da] = 0;
  for (;;) { let u = -1, ud = Infinity; for (let i = 0; i < N; i++) if (!fatto[i] && dist[i] < ud) { ud = dist[i]; u = i; } if (u < 0 || u === a) break; fatto[u] = 1; for (const [v, d] of FRECCE.lati.get(u) || []) if (dist[u] + d < dist[v]) { dist[v] = dist[u] + d; prev[v] = u; } }
  const p = []; for (let u = a; u >= 0; u = prev[u]) p.unshift(u); return p;
}
function mostraStrada(p) {
  if (!p) return; const N = FRECCE.nodi;
  const vicinoTutti = (x, z) => { let b = 0, bd = 1e9; N.forEach(([nx, nz], i) => { const d = Math.hypot(nx - x, nz - z); if (d < bd) { bd = d; b = i; } }); return b; };
  const meta = p.ingresso ? { x: 0, z: 150 } : p;
  const strada = dijkstra(vicinoTutti(pos.x, pos.z), vicinoTutti(meta.x, meta.z)).map(i => N[i]);
  strada.unshift([pos.x, pos.z]); strada.push([meta.x, meta.z]);
  FRECCE.meta = meta; FRECCE.punti = strada; disegnaFrecce();
}
function disegnaFrecce() {
  const pts = FRECCE.punti; if (!pts) return; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
  let n = 0, resto = 2.5;
  for (let i = 0; i < pts.length - 1 && n < 200; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.01) continue;
    const ang = Math.atan2(bx - ax, bz - az);
    for (let d = resto; d < L && n < 200; d += 4) { const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L; q.setFromAxisAngle(up, ang + Math.PI); m4.compose(v.set(x, suolo(x, z) + 0.08, z), q, sc); FRECCE.inst.setMatrixAt(n++, m4); }
    resto = ((resto - L) % 4 + 4) % 4;
  }
  FRECCE.inst.count = n; FRECCE.inst.instanceMatrix.needsUpdate = true; FRECCE.n = n; sporco = true;
}
function aggiornaFrecce() {
  if (!FRECCE.meta) return;
  if (Math.hypot(FRECCE.meta.x - pos.x, FRECCE.meta.z - pos.z) < 7) { FRECCE.meta = null; FRECCE.punti = null; FRECCE.inst.count = 0; sugg('Sei arrivato', 2500); return; }
  // tolgo le frecce già superate
  const pts = FRECCE.punti; while (pts.length > 2 && Math.hypot(pts[1][0] - pos.x, pts[1][1] - pos.z) < 5) pts.shift(); pts[0] = [pos.x, pos.z]; disegnaFrecce();
}


// ------------------------------------------------------------------ RITOCCO «DA FILM»: ombre di contatto (N8AO), aloni sulle luci (bloom), colore
// Si accende solo ai livelli Ultra, Massima e Ottima; sotto si disegna come prima.
let composer = null, passAO = null, passBloom = null, passColore = null;
async function preparaRitocco() {
  const q = QUAL_ATT(); if (qualIdx > 2 || parametri.get('ritocco') === '0') return;
  try {
    const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { N8AOPass }] = await Promise.all([
      import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/UnrealBloomPass.js'),
      import('three/addons/postprocessing/OutputPass.js'), import('three/addons/postprocessing/ShaderPass.js'), import('n8ao')]);
    const w = innerWidth * pr, h = innerHeight * pr;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: qualIdx === 0 ? 4 : 2 });
    composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
    passAO = new N8AOPass(scene, camera, w, h);
    passAO.configuration.aoRadius = 1.4; passAO.configuration.distanceFalloff = 0.8; passAO.configuration.intensity = 2.2; passAO.configuration.aoSamples = qualIdx === 0 ? 16 : 10; passAO.configuration.denoiseRadius = 8;
    passAO.configuration.halfRes = qualIdx > 0; passAO.configuration.gammaCorrection = false; passAO.configuration.screenSpaceRadius = false;
    const RP = (parametri.get('rp') || 'ao,bloom,col').split(',');
    if (RP.includes('ao')) composer.addPass(passAO); else { const { RenderPass } = await import('three/addons/postprocessing/RenderPass.js'); composer.addPass(new RenderPass(scene, camera)); }
    passBloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.25, 0.55, 0.9);
    // tolgo eventuali valori non validi (NaN/infiniti) prima degli aloni, altrimenti il bloom li spande in nero
    composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (!(c.r == c.r) || !(c.g == c.g) || !(c.b == c.b)) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(clamp(c.rgb, 0.0, 30.0), 1.0); }' }));
    if (RP.includes('bloom')) composer.addPass(passBloom);
    // correzione colore: contrasto morbido, un filo di calore e di saturazione, vignetta leggerissima
    passColore = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, satur: { value: 1.16 }, contrasto: { value: 1.07 }, caldo: { value: 0.01 }, vign: { value: 0.12 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float satur, contrasto, caldo, vign; varying vec2 vUv;
        void main(){ vec4 c = texture2D(tDiffuse, vUv); vec3 x = c.rgb; float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
          x = mix(vec3(l), x, satur); x = (x - 0.5) * contrasto + 0.5; x.r += caldo; x.b -= caldo * 0.7;
          vec2 d = vUv - 0.5; x *= 1.0 - vign * dot(d, d) * 2.2; gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a); }`,
    });
    composer.addPass(new OutputPass());
    if (RP.includes('col')) composer.addPass(passColore);
    regolaRitocco();
  } catch (e) { console.warn('ritocco non disponibile', e); composer = null; }
}
function regolaRitocco() {
  if (!composer) return;
  passBloom.strength = lerp(0.06, 0.3, notte); passBloom.threshold = lerp(0.98, 0.88, notte); passBloom.radius = lerp(0.35, 0.42, notte);   // v17: aloni più stretti
  passAO.configuration.intensity = lerp(1.15, 0.9, notte);
}


// ------------------------------------------------------------------ PERSONE (Microsoft Rocketbox, licenza MIT — Copyright (c) 2020 Microsoft)
// Percorsi fissi (niente assembramenti): chi cammina va avanti e indietro, chi è fermo chiacchiera o guarda le vetrine.
const PERSONE = [], MIXER = [];
function colMaglia(mat, colore) {
  mat.userData.maglia = new THREE.Color(colore);
  mat.onBeforeCompile = sh => { sh.uniforms.colMaglia = { value: mat.userData.maglia }; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 colMaglia;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat msk = texture2D(map, vMapUv).a; float lu = dot(diffuseColor.rgb, vec3(0.3,0.59,0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, colMaglia * (0.45 + 1.25 * lu), msk); diffuseColor.a = 1.0;'); };
  mat.transparent = false; mat.alphaTest = 0; mat.needsUpdate = true;
}
async function caricaPersone(scenario) {
  const { clone } = await import('three/addons/utils/SkeletonUtils.js');
  const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder);
  const cache = {};
  const prendi = n => cache[n] || (cache[n] = L.loadAsync('persone/' + n + '.glb'));
  for (const p of scenario) {
    try {
      const g = await prendi(p.chi), o = clone(g.scene);
      o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.frustumCulled = false; c.material = c.material.clone(); c.material.envMapIntensity = 0.6; if (p.maglia && c.material.name.includes('body')) colMaglia(c.material, p.maglia); } });
      const m = new THREE.AnimationMixer(o), clip = g.animations.find(a => a.name === (p.percorso ? 'cammina' : (p.anim || 'fermo')));
      if (clip) { const a = m.clipAction(clip); a.play(); a.time = Math.random() * clip.duration; }
      MIXER.push(m); scene.add(o);
      const pr = { o, m, ...p, k: p.k || 0, dir: 1 };
      if (p.percorso) { pr.lung = 0; for (let i = 1; i < p.percorso.length; i++) pr.lung += Math.hypot(p.percorso[i][0] - p.percorso[i - 1][0], p.percorso[i][1] - p.percorso[i - 1][1]); pr.s = (p.k || 0) * pr.lung; }
      else { o.position.set(p.x, suolo(p.x, p.z) + (p.anim === 'seduto' ? 0 : 0.04), p.z); o.rotation.y = p.ry || 0; }
      PERSONE.push(pr);
    } catch (e) { console.warn('persona non caricata', p.chi, e); }
  }
}
function puntoSu(perc, s) { let r = s; for (let i = 1; i < perc.length; i++) { const [ax, az] = perc[i - 1], [bx, bz] = perc[i], L = Math.hypot(bx - ax, bz - az); if (r <= L) return [ax + (bx - ax) * r / L, az + (bz - az) * r / L, Math.atan2(bx - ax, bz - az)]; r -= L; } const n = perc.length; return [perc[n - 1][0], perc[n - 1][1], 0]; }
function muoviPersone(dt) {
  for (const p of PERSONE) {
    const vicino = Math.hypot(p.o.position.x - pos.x, p.o.position.z - pos.z) < 110; p.o.visible = vicino;
    if (!vicino && dt < 0.5) continue;
    p.m.update(dt);
    if (!p.percorso) continue;
    const v = p.vel || 1.0;
    p.s += dt * v * p.dir;
    if (p.s > p.lung) { p.s = p.lung; p.dir = -1; } else if (p.s < 0) { p.s = 0; p.dir = 1; }
    const [x, z, ang] = puntoSu(p.percorso, p.s);
    p.o.position.set(x, suolo(x, z) + 0.04, z); const ry = ang + (p.dir < 0 ? Math.PI : 0); p.o.rotation.y += angDiff(p.o.rotation.y, ry) * Math.min(1, dt * 6);
  }
}
// scenario intorno al museo Ferrari (coordinate locali dell'edificio → mondo)
function scenarioFerrari() {
  const l = LOTTI.find(q => q.id === 'ferrari'), g = l.g, W = (x, z) => aMondo(g, x, z), R = l.rot;
  const L = l.davanti;
  return [
    { chi: 'tifoso_felpa', maglia: 0xd8141c, percorso: [W(-1.2, L + 2), W(-1.2, 9), W(-3.5, 6)], vel: 1.05, k: 0.2 },
    { chi: 'tifosa_top', maglia: 0xd8141c, percorso: [W(1.0, L + 2), W(1.0, 9), W(3.2, 6.2)], vel: 0.95, k: 0.65 },
    { chi: 'donna_giacca', percorso: [W(4.5, 8.5), W(-4.5, 8.5)], vel: 0.85, k: 0.4 },
    { chi: 'bambino', maglia: 0xd8141c, percorso: [W(5.2, 9.2), W(-3.8, 9.2)], vel: 0.85, k: 0.42 },
    { chi: 'uomo_camicia', x: W(-17, 2.6)[0], z: W(-17, 2.6)[1], ry: R + Math.PI, anim: 'fermo' },
    { chi: 'bambina', maglia: 0x1f4fb5, x: W(-16.2, 2.5)[0], z: W(-16.2, 2.5)[1], ry: R + Math.PI + 0.2, anim: 'fermo' },
    { chi: 'addetta_sicurezza', x: W(5.2, 1.4)[0], z: W(5.2, 1.4)[1], ry: R + 0.2, anim: 'fermo' },
    { chi: 'giardiniere', x: W(20, 3.4)[0], z: W(20, 3.4)[1], ry: R + 2.6, anim: 'fermo' },
  ];
}

// v8: preparo subito materiali, ombre e trame di tutti i passanti (prima comparivano «a freddo» e il telefono scattava)
async function scaldaPersone() {
  if (!PERSONE.length) return;
  const vis = PERSONE.map(p => p.o.visible); PERSONE.forEach(p => { p.o.visible = true; });
  for (const p of PERSONE) p.o.traverse(c => { if (c.isMesh) for (const m of [].concat(c.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) renderer.initTexture(m[k]); });
  try { await renderer.compileAsync(scene, camera); } catch (e) { renderer.compile(scene, camera); }
  const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); renderer.shadowMap.autoUpdate = sm;
  PERSONE.forEach((p, i) => { p.o.visible = vis[i]; });
}

// ------------------------------------------------------------------ v4: PERSONE IN TUTTA LA PIAZZA (Rocketbox, MIT)
// Davanti a ogni museo qualcuno guarda le vetrine e qualcuno va e viene sul vialetto; gente in piazzetta, sui viali, sul ponte, alla ruota, sulle panchine.
// Si vedono e si muovono solo quelle vicine (sul telefono restano 5-15 alla volta).
const MAGLIE = { alfaromeo: 0xb5121b, mercedes: 0x9aa3ab, mclaren: 0xff8000, williams: 0x1f3f9c, lotus: 0x0f5a2c, redbull: 0x1b2a52, renault: 0xf6c90e, brabham: 0x1b2f73, tyrrell: 0x24427e, brawn: 0xdcff1e, benetton: 0x149a48, pionieri: 0x0f5a3a, vincitori: 0xdf2a26, caschi: 0xf7d117, ruota: 0xffffff, muro: 0xf28c1a };
const CHI = ['tifoso_felpa', 'tifosa_top', 'donna_giacca', 'bambino', 'uomo_camicia', 'bambina'];
function scenarioPiazza() {
  const S = []; let n = 0; const chi = () => CHI[(n++) % CHI.length];
  for (const l of LOTTI) {
    if (l.id === 'arco' || l.id === 'ferrari') continue;
    const g = l.g, W = (x, z) => aMondo(g, x, z), L = l.davanti, col = MAGLIE[l.id];
    const fz = l.id === 'ruota' ? 9 : l.id === 'muro' ? 2.5 : 3.2;   // dove ci si ferma davanti
    // chi guarda la vetrina (fermo, rivolto all'edificio)
    const [fx, fzz] = W(rr(-4, 4), fz); S.push({ chi: chi(), maglia: col, x: fx, z: fzz, ry: l.rot + Math.PI + rr(-0.3, 0.3), anim: 'fermo' });
    // chi va e viene sul vialetto
    S.push({ chi: chi(), maglia: rnd() < 0.6 ? col : null, percorso: [W(rr(-1.5, 1.5), L + 1), W(rr(-1.5, 1.5), fz + 1.5)], vel: rr(0.8, 1.1), k: rnd() });
    if (l.id === 'ruota') for (let i = 0; i < 3; i++) { const [x, z] = W(-11 + rr(-1.5, 1.5), 1.5 + i * 0.9); S.push({ chi: chi(), x, z, ry: l.rot + Math.PI, anim: 'fermo' }); }
  }
  // piazzetta e viali
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4, r0 = P.centro + 2, r1 = 70; S.push({ chi: chi(), maglia: [0xd8141c, 0xff8000, 0x1f3f9c, 0xf6c90e][i], percorso: [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1 + 1.5, Math.sin(a) * r1]], vel: rr(0.85, 1.15), k: rnd() }); }
  for (let i = 0; i < 3; i++) { const a0 = i * 2.1, pts = []; for (let k = 0; k <= 8; k++) { const a = a0 + k * 0.2; pts.push([Math.cos(a) * (P.centro - 3), Math.sin(a) * (P.centro - 3)]); } S.push({ chi: chi(), percorso: pts, vel: 0.8, k: rnd() }); }
  // marciapiede dei musei: qualcuno che passeggia
  const R = P.ring, off = R.W / 2 + 1 + MARC / 2;
  for (let i = 0; i < 6; i++) { const t0 = i / 6 * Math.PI * 2 + 0.3, pts = []; for (let k = 0; k <= 10; k++) { const t = t0 + k * 0.035, p = ell(R.A, R.B, t), nn = normInt(R.A, R.B, t); pts.push([p.x - nn.x * off, p.y - nn.y * off]); } S.push({ chi: chi(), maglia: rnd() < 0.5 ? [0xd8141c, 0x1f3f9c, 0xff8000, 0x149a48][i % 4] : null, percorso: pts, vel: rr(0.9, 1.2), k: rnd() }); }
  // sul ponte, al parapetto a guardare il lago
  if (PONTE_ANELLO.pts.length) { const pp = PONTE_ANELLO.pts, i = Math.floor(pp.length * 0.42), a = pp[i - 1], b = pp[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), o = R.W / 2 + 1 + 0.6; S.push({ chi: 'donna_giacca', x: pp[i][0] + dz / l * o, z: pp[i][1] - dx / l * o, ry: Math.atan2(dz, -dx), anim: 'fermo' }); S.push({ chi: 'bambino', maglia: 0xff8000, x: pp[i + 3][0] + dz / l * o, z: pp[i + 3][1] - dx / l * o, ry: Math.atan2(dz, -dx), anim: 'fermo' }); }
  // al bar, seduti ai tavolini
  BAR_POSTI.slice(0, 5).forEach(([x, z, r]) => S.push({ chi: chi(), x, z, ry: r, anim: 'seduto' }));
  // sulle panchine
  PANCHINE.filter((_, i) => i % 5 === 1).slice(0, 6).forEach(([x, z, r], i) => S.push({ chi: chi(), x, z, ry: r, anim: 'seduto' }));
  return S;
}

// ------------------------------------------------------------------ v5: VITA E SPETTACOLO
// Trenino con fermate, parata delle monoposto d'epoca, bandiere, bar e gelateria, cielo vivo (aereo, elicottero, mongolfiera, uccelli),
// piccioni, monumenti (monoposto in bronzo e colonna dei campioni), cartelli d'epoca, confini del parco, suoni, fuochi d'artificio.
const VITA = { treni: null, fermate: [], parate: [], cielo: [], stormi: [], piccioni: [], fuochi: null };
let tabRing = null;
function puntoAnello(s, off) {   // s = metri lungo la pista (da sud, verso ovest), off = metri verso il centro
  const R = P.ring; if (!tabRing) tabRing = tabellaArco(R.A, R.B, Math.PI / 2);
  const t = tabRing.t(s), p = ell(R.A, R.B, t), n = normInt(R.A, R.B, t), x = p.x + n.x * off, z = p.y + n.y * off;
  const t2 = tabRing.t(s + 0.5), p2 = ell(R.A, R.B, t2);
  return { x, z, y: suolo(x, z), rot: Math.atan2(p2.x - p.x, p2.y - p.y) };
}
function sDaPunto(x, z) { const R = P.ring; if (!tabRing) tabRing = tabellaArco(R.A, R.B, Math.PI / 2); let best = 1e9, bs = 0; for (let s = 0; s < tabRing.tot; s += 2) { const p = puntoAnello(s, 0), d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; bs = s; } } return bs; }

// --- TRENINO «TUTTO F1»
function costruisciTreno() {
  const rosso = M({ color: 0xb3171c, roughness: 0.4, metalness: 0.2 }), crema = M({ color: 0xf1e8d2, roughness: 0.6 }), nero = M({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.4 }), oro = M({ color: 0xc9a23a, roughness: 0.35, metalness: 0.8 });
  const ruote = (g, L) => { for (const z of [-L / 2 + 0.6, L / 2 - 0.6]) for (const x of [-0.85, 0.85]) { const r = cil(0.42, 0.42, 0.22, nero, g, x, 0.42, z, 14); r.rotation.z = Math.PI / 2; } };
  const pezzi = [];
  // locomotiva a vapore finta (elettrica), con fumaiolo, cabina e insegna
  { const g = new THREE.Group(); ruote(g, 3.6); box(1.9, 0.4, 3.8, nero, g, 0, 0.75, 0); const cal = cil(0.75, 0.75, 2.2, rosso, g, 0, 1.6, 0.6, 18); cal.rotation.x = Math.PI / 2; cil(0.24, 0.34, 0.9, nero, g, 0, 2.55, 1.3, 10); box(1.9, 1.7, 1.3, rosso, g, 0, 1.85, -1.1); box(2.1, 0.12, 1.6, crema, g, 0, 2.76, -1.1); box(1.4, 0.5, 0.05, crema, g, 0, 2.05, -0.44); for (const s of [-1, 1]) box(0.05, 0.6, 0.9, MAT.vetro, g, s * 0.96, 2.15, -1.1); cil(0.18, 0.18, 0.1, oro, g, 0, 1.6, 1.72, 12).rotation.x = Math.PI / 2;
    const fanale = mesh(new THREE.SphereGeometry(0.16, 10, 8), MAT.lanterna, g, 0, 1.05, 1.95, 0, false); fanale.castShadow = false;
    insegna(g, 'TUTTO F1', 1.3, 0.3, 0, 2.05, -0.41, { colore: '#b3171c', font: '700 #px "Barlow Condensed"', piatta: true, senzaAlone: true }); pezzi.push(g); }
  // tre vagoni aperti con panche e tettuccio a strisce
  const tenda = new THREE.MeshStandardMaterial({ map: tela(256, 64, (gg, W, H) => { for (let i = 0; i < 8; i++) { gg.fillStyle = i % 2 ? '#f1e8d2' : '#b3171c'; gg.fillRect(i * W / 8, 0, W / 8, H); } }), roughness: 0.7, side: THREE.DoubleSide });
  for (let k = 0; k < 3; k++) { const g = new THREE.Group(); ruote(g, 3.6); box(1.9, 0.5, 3.7, crema, g, 0, 0.85, 0); box(1.9, 0.5, 0.08, rosso, g, 0, 1.35, 1.82); box(1.9, 0.5, 0.08, rosso, g, 0, 1.35, -1.82); for (const s of [-1, 1]) box(0.08, 0.35, 3.6, rosso, g, s * 0.92, 1.3, 0); for (const z of [-1.1, 0, 1.1]) box(1.6, 0.4, 0.4, M({ color: 0x7a5636, roughness: 0.8 }), g, 0, 1.3, z); for (const x of [-0.88, 0.88]) for (const z of [-1.75, 1.75]) cil(0.04, 0.04, 1.4, oro, g, x, 1.8, z, 6); const tt = mesh(new THREE.BoxGeometry(2.1, 0.08, 3.9), tenda, g, 0, 2.52, 0); tt.castShadow = true; pezzi.push(g); }
  for (const g of pezzi) { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.nonFondere = true; } }); scene.add(g); }
  VITA.treni = { pezzi, s: 40, v: 3.4, off: 2.1, modo: 'giro', meta: null };
  // fermate con pensilina: una per museo (sul marciapiede, poco dopo il vialetto) più quella del piazzale d'arrivo
  const R = P.ring, off = -(R.W / 2 + 1 + MARC * 0.55);
  const legno = M({ color: 0x5b3b22, roughness: 0.7 }), ghisa = MAT.ghisa;
  const fermata = (s, nome) => {
    const p = puntoAnello(s, off), g = edificio(p.x, p.z, p.rot); g.position.y = p.y > 0.5 ? p.y : 0;
    for (const x of [-1.6, 1.6]) for (const z of [-0.9]) cil(0.07, 0.08, 2.7, ghisa, g, z, 1.35, x, 8);
    const tet = box(1.9, 0.1, 4.0, rosso, g, -0.35, 2.75, 0); tet.rotation.z = -0.12;
    box(0.06, 1.5, 3.4, MAT.vetro, g, -1.0, 1.2, 0, 0, false);
    box(0.5, 0.08, 2.6, legno, g, -0.65, 0.48, 0); for (const z of [-1.1, 1.1]) box(0.45, 0.45, 0.06, ghisa, g, -0.65, 0.24, z);
    quadro(g, 1.6, 0.42, -0.95, 2.35, 0, (gg, W, H) => { gg.fillStyle = '#b3171c'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#f1e8d2'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, 'FERMATA · ' + nome.toUpperCase(), '700 #px "Barlow Condensed"', W * 0.92, H * 0.62); gg.fillText('FERMATA · ' + nome.toUpperCase(), W / 2, H / 2); }, { px: 128, ry: Math.PI / 2 });
    VITA.fermate.push({ s, nome, x: p.x, z: p.z });
  };
  const nomi = { arco: 'Ingresso', ferrari: 'Ferrari', mercedes: 'Mercedes', mclaren: 'McLaren', williams: 'Williams', lotus: 'Lotus', redbull: 'Red Bull', renault: 'Renault', brabham: 'Brabham', tyrrell: 'Tyrrell', brawn: 'Brawn GP', benetton: 'Benetton', pionieri: 'Pionieri', alfaromeo: 'Alfa Romeo', caschi: 'Museo dei caschi', ruota: 'Ruota panoramica', vincitori: 'Vincitori' };
  for (const l of LOTTI) { if (!nomi[l.id]) continue; const s = sDaPunto(l.x, l.z) + (l.id === 'arco' ? 14 : (l.wM || l.w) / 2 + 6); if (PONTE_ANELLO.pts.some(q => Math.hypot(q[0] - puntoAnello(s, 0).x, q[1] - puntoAnello(s, 0).z) < 12)) continue; fermata(s, nomi[l.id]); }
  VITA.fermate.sort((a, b) => a.s - b.s);
}
function muoviTreno(dt) {
  const T = VITA.treni; if (!T) return;
  const tot = tabRing.tot;
  if (T.modo === 'arriva') { const d = ((T.meta - T.s) % tot + tot) % tot; T.v = Math.min(9, Math.max(1.2, d * 0.35)); if (d < 0.4) { T.modo = 'sosta'; T.v = 0; T.attesa = 1.0; } }
  else if (T.modo === 'sosta') { T.attesa -= dt; if (T.attesa <= 0) { T.modo = 'viaggio'; } }
  else if (T.modo === 'viaggio') { const d = ((T.meta2 - T.s) % tot + tot) % tot; T.v = Math.min(9, Math.max(1.2, d * 0.3)); if (d < 0.4) { T.modo = 'giro'; T.v = 3.4; scendiDalTreno(); } }
  T.s = (T.s + T.v * dt) % tot;
  T.pezzi.forEach((g, i) => { const p = puntoAnello(T.s - i * 4.3 + tot, T.off); g.position.set(p.x, p.y, p.z); g.rotation.y = p.rot; });
  if (stato === 'treno') { const p = puntoAnello(T.s - 2 * 4.3 + tot, T.off); pos.set(p.x, p.y + 2.15, p.z); yaw = p.rot + Math.PI + guardaTreno; seguiOmbra(); aggiornaAlberi(false); aggiornaErba(false); }
}
let guardaTreno = 0, fermataScelta = null;
function fermataVicina() { for (const f of VITA.fermate) if (Math.hypot(f.x - pos.x, f.z - pos.z) < 8) return f; return null; }
function saliSulTreno(da, a) {
  const T = VITA.treni; nascondiF();
  T.s = (da.s - 45 + tabRing.tot) % tabRing.tot; T.meta = da.s - 2 * 4.3 + 2; T.meta2 = a.s + 2 * 4.3 - 2; T.modo = 'arriva'; fermataScelta = a;
  sugg('Il trenino sta arrivando…', 3500);
  const attendi = () => { if (T.modo === 'arriva') return setTimeout(attendi, 200); stato = 'treno'; guardaTreno = 0; $('btnTreno').hidden = true; sugg('Si parte! Prossima fermata: ' + a.nome, 4000); };
  attendi();
}
function scendiDalTreno() {
  if (stato !== 'treno') return; const f = fermataScelta; stato = 'libero';
  const p = puntoAnello(f.s, -(P.ring.W / 2 + 1 + MARC * 0.3)); const [lx, lz] = puntoLibero(p.x, p.z); pos.set(lx, OCCHI + suolo(lx, lz), lz); yaw = yawT = p.rot + Math.PI / 2; pitch = pitchT = 0.05;
  seguiOmbra(); aggiornaAlberi(true); aggiornaErba(true); sugg('Fermata: ' + f.nome, 3000);
}
function nascondiF() { $('finestra').classList.remove('vis'); }
function menuTreno() {
  const da = fermataVicina(); if (!da) return;
  const altre = VITA.fermate.filter(f => f !== da);
  finestra(`<h2>Il trenino Tutto F1</h2><p>Sei alla fermata <b>${da.nome}</b>. Dove vuoi andare?</p><div class="scelta" id="listaFermate">${altre.map((f, i) => `<button data-i="${i}">${f.nome}</button>`).join('')}</div>`);
  document.querySelectorAll('#listaFermate button').forEach(b => b.onclick = () => saliSulTreno(da, altre[+b.dataset.i]));
}

// --- PARATA: ogni tanto due monoposto d'epoca fanno un giro lento della pista
function costruisciParata() {
  const auto = [vettura({ c1: 0xc8141a, c2: 0xc8141a, c3: 0xffffff, epoca: 'anni50' }), vettura({ c1: 0x0f5a2c, c2: 0xf2c200, c3: 0xffffff, epoca: 'anni60' })];
  for (const a of auto) { a.traverse(o => { if (o.isMesh) { o.castShadow = true; o.userData.nonFondere = true; } }); a.visible = false; scene.add(a); }
  VITA.parate = { auto, s: 0, attiva: false, prossima: 25 };
}
function muoviParata(dt) {
  const P5 = VITA.parate; if (!P5 || true) return;   // v13: Luca non vuole più le monoposto d'epoca che girano
  if (!P5.attiva) { P5.prossima -= dt; if (P5.prossima <= 0) { P5.attiva = true; P5.s = 0; P5.auto.forEach(a => a.visible = true); } else return; }
  P5.s += dt * 13; if (P5.s > tabRing.tot + 20) { P5.attiva = false; P5.prossima = 150; P5.auto.forEach(a => a.visible = false); return; }
  P5.auto.forEach((a, i) => { const p = puntoAnello((P5.s - i * 9 + tabRing.tot) % tabRing.tot, -2.0); a.position.set(p.x, p.y + 0.02, p.z); a.rotation.y = p.rot - Math.PI / 2; });
}

// --- BANDIERE DELLE SQUADRE lungo la pista (lato prato)
function costruisciBandiere() {
  const squadre = [['FERRARI', '#c8141a', '#ffffff'], ['MERCEDES', '#9aa3ab', '#2ee6c0'], ['McLAREN', '#ff8000', '#1b1b1b'], ['WILLIAMS', '#1f3f9c', '#ffffff'], ['LOTUS', '#0f5a2c', '#f2c200'], ['RED BULL', '#1b2a52', '#d8141c'], ['RENAULT', '#f6c90e', '#1b1b1b'], ['BRABHAM', '#1b2f73', '#ffffff'], ['TYRRELL', '#24427e', '#ffffff'], ['BRAWN GP', '#ffffff', '#c8f000'], ['BENETTON', '#149a48', '#f5c516'], ['TUTTO F1', '#ffffff', '#c8141a']];
  const tex2 = squadre.map(([n, f, c]) => tela(256, 160, (gg, W, H) => { gg.fillStyle = f; gg.fillRect(0, 0, W, H); gg.fillStyle = c; gg.fillRect(0, H * 0.78, W, H * 0.1); gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, n, '700 #px "Barlow Condensed"', W * 0.86, H * 0.36); gg.fillText(n, W / 2, H * 0.44); }));
  const R = P.ring, off = R.W / 2 + 1 + 2.2; let i = 0;
  for (let s = 18; s < tabRing.tot; s += 34) {
    const p = puntoAnello(s, off); if (Math.abs(p.x) < 10 && p.z > 0 || PONTE_ANELLO.pts.some(q => Math.hypot(q[0] - p.x, q[1] - p.z) < 14) || distAcqua(p.x, p.z) < 3) continue;
    const y = altTerreno(p.x, p.z); cil(0.06, 0.08, 7, MAT.acciaio, null, p.x, y + 3.5, p.z, 8); mesh(new THREE.SphereGeometry(0.1, 8, 6), MAT.acciaio, null, p.x, y + 7.05, p.z, 0, false);
    const geo = new THREE.PlaneGeometry(1.3, 0.85, 12, 4); const m = new THREE.MeshStandardMaterial({ map: tex2[i++ % tex2.length], side: THREE.DoubleSide, roughness: 0.8 });
    const b = new THREE.Mesh(geo, m); b.position.set(p.x, y + 6.45, p.z); b.rotation.y = p.rot; b.translateX(0.7); b.castShadow = true; scene.add(b); BANDIERE.push(b);
    OST.push({ tipo: 'cer', x: p.x, z: p.z, r: 0.25 });
  }
}

// --- BAR, GELATERIA E BANCARELLA (nello spazio libero dell'anello interno, dove c'era il museo dei caschi)
const BAR_POSTI = [];
function costruisciBar() {
  const t = 208 * Math.PI / 180, pp = ell(P.intFac.A, P.intFac.B, t), d = Math.hypot(pp.x, pp.y), g = edificio(pp.x, pp.y, Math.atan2(-pp.x / d, -pp.y / d));
  rett(30, 16, 0.03, MAT.cubetti, 2.5, g, 0, -2);
  const legno = M({ color: 0x6e4a2c, roughness: 0.7 }), crema = M({ color: 0xf3ead8, roughness: 0.6 }), verde = M({ color: 0x1e4a34, roughness: 0.5 });
  // chiosco del bar (vetrine, tendone a strisce, insegna)
  box(8, 3.4, 4, crema, g, -6, 1.7, -7); box(8.4, 0.3, 4.4, verde, g, -6, 3.55, -7);
  vetrata(g, 6.4, 2.2, -6, 0.6, -4.98, 1.3); interno(box(6.2, 2.1, 0.1, matInterno({ color: 0xfff0d8, ei: 0.7 }), g, -6, 1.7, -6.2, 0, false));
  const strisce = new THREE.MeshStandardMaterial({ map: tela(256, 64, (gg, W, H) => { for (let i = 0; i < 10; i++) { gg.fillStyle = i % 2 ? '#f3ead8' : '#1e4a34'; gg.fillRect(i * W / 10, 0, W / 10, H); } }), roughness: 0.7, side: THREE.DoubleSide });
  const ten = mesh(new THREE.PlaneGeometry(8.4, 1.6), strisce, g, -6, 3.0, -4.35); ten.rotation.x = -0.9;
  insegna(g, 'BAR DELLA PIAZZA', 6, 0.55, -6, 3.55, -4.78, { colore: '#f3ead8', font: '700 #px "Barlow Condensed"', spaz: 6 });
  // tavolini con ombrelloni e sedie
  const ombr = [0xb3171c, 0x1e4a34, 0xf3ead8];
  for (let i = 0; i < 6; i++) { const x = -11 + (i % 3) * 5, z = -1 + Math.floor(i / 3) * 4.2; cil(0.45, 0.45, 0.05, crema, g, x, 0.75, z, 16); cil(0.05, 0.05, 0.75, MAT.ghisa, g, x, 0.37, z, 6); cil(0.04, 0.04, 2.4, MAT.ghisa, g, x, 1.2, z, 6); const o = mesh(new THREE.ConeGeometry(1.5, 0.6, 8, 1, true), M({ color: ombr[i % 3], roughness: 0.7 }), g, x, 2.35, z); o.material.side = THREE.DoubleSide;
    for (const a of [0, Math.PI]) { const cx = x + Math.cos(a) * 0.85, cz = z + Math.sin(a) * 0.85; box(0.42, 0.05, 0.42, legno, g, cx, 0.45, cz); box(0.42, 0.45, 0.05, legno, g, cx + Math.cos(a) * 0.2, 0.68, cz); for (const dx of [-0.18, 0.18]) for (const dz of [-0.18, 0.18]) box(0.03, 0.45, 0.03, MAT.ghisa, g, cx + dx, 0.22, cz + dz, 0, false); if (i % 2 === 0 || a === 0) { const [wx, wz] = aMondo(g, cx, cz); BAR_POSTI.push([wx, wz, g.rotation.y + (a === 0 ? -Math.PI / 2 : Math.PI / 2)]); } }
    ostBox(g, x, z, 1.2, 1.2); }
  // gelateria: carretto a pedali con ombrellone
  { const x = 7, z = -2; box(2.2, 1.0, 1.2, crema, g, x, 0.85, z); box(2.3, 0.1, 1.3, M({ color: 0xe8a0b4, roughness: 0.5 }), g, x, 1.4, z); for (const s of [-1, 1]) { const r = cil(0.4, 0.4, 0.08, MAT.ghisa, g, x + s * 0.8, 0.4, z + 0.65, 14); r.rotation.x = Math.PI / 2; } cil(0.04, 0.04, 2.0, MAT.ghisa, g, x, 2.3, z, 6); const o = mesh(new THREE.ConeGeometry(1.3, 0.5, 10, 1, true), M({ color: 0xe8a0b4, roughness: 0.6 }), g, x, 3.3, z); o.material.side = THREE.DoubleSide; insegna(g, 'GELATI', 1.8, 0.4, x, 0.95, z + 0.61, { colore: '#b3171c', font: '700 #px "Barlow Condensed"', piatta: true }); for (let k = 0; k < 4; k++) mesh(new THREE.SphereGeometry(0.12, 8, 6), M({ color: [0xf3ead8, 0x7a4a2c, 0xe8a0b4, 0x9ad08a][k], roughness: 0.8 }), g, x - 0.6 + k * 0.4, 1.5, z, 0, false); ostBox(g, x, z, 1.3, 0.8); }
  // bancarella di gadget con bandierine
  { const x = 11.5, z = -7; box(3.4, 0.9, 1.4, legno, g, x, 0.45, z); for (const s of [-1, 1]) cil(0.05, 0.05, 2.6, legno, g, x + s * 1.6, 1.3, z, 6); box(3.6, 0.08, 1.7, M({ color: 0xb3171c, roughness: 0.6 }), g, x, 2.6, z); insegna(g, 'RICORDI', 2.6, 0.45, x, 2.3, z + 0.7, { colore: '#f3ead8', font: '700 #px "Barlow Condensed"', piatta: true }); for (let k = 0; k < 7; k++) box(0.3, 0.2, 0.25, M({ color: [0xc8141a, 0xff8000, 0x1f3f9c, 0x149a48, 0xf6c90e, 0x1b2a52, 0xffffff][k], roughness: 0.6 }), g, x - 1.4 + k * 0.45, 1.0, z + 0.3, 0, false); ostBox(g, x, z, 1.8, 0.8); }
  ostBox(g, -6, -7, 4.1, 2.1);
  PORTE.push(Object.assign({ nome: 'Bar della piazza', sotto: 'Gelateria e ricordi', y: 3.8, id: 'bar' }, xz(g, -6, -3.5)));
  luciFacciata(g, { w: 14 });
}

// --- MONUMENTI all'arrivo: la monoposto in bronzo e la colonna dei campioni del mondo
const CAMPIONI = [[1950, 'Giuseppe Farina'], [1951, 'Juan Manuel Fangio'], [1952, 'Alberto Ascari'], [1953, 'Alberto Ascari'], [1954, 'Juan Manuel Fangio'], [1955, 'Juan Manuel Fangio'], [1956, 'Juan Manuel Fangio'], [1957, 'Juan Manuel Fangio'], [1958, 'Mike Hawthorn'], [1959, 'Jack Brabham'], [1960, 'Jack Brabham'], [1961, 'Phil Hill'], [1962, 'Graham Hill'], [1963, 'Jim Clark'], [1964, 'John Surtees'], [1965, 'Jim Clark'], [1966, 'Jack Brabham'], [1967, 'Denny Hulme'], [1968, 'Graham Hill'], [1969, 'Jackie Stewart'], [1970, 'Jochen Rindt'], [1971, 'Jackie Stewart'], [1972, 'Emerson Fittipaldi'], [1973, 'Jackie Stewart'], [1974, 'Emerson Fittipaldi'], [1975, 'Niki Lauda'], [1976, 'James Hunt'], [1977, 'Niki Lauda'], [1978, 'Mario Andretti'], [1979, 'Jody Scheckter'], [1980, 'Alan Jones'], [1981, 'Nelson Piquet'], [1982, 'Keke Rosberg'], [1983, 'Nelson Piquet'], [1984, 'Niki Lauda'], [1985, 'Alain Prost'], [1986, 'Alain Prost'], [1987, 'Nelson Piquet'], [1988, 'Ayrton Senna'], [1989, 'Alain Prost'], [1990, 'Ayrton Senna'], [1991, 'Ayrton Senna'], [1992, 'Nigel Mansell'], [1993, 'Alain Prost'], [1994, 'Michael Schumacher'], [1995, 'Michael Schumacher'], [1996, 'Damon Hill'], [1997, 'Jacques Villeneuve'], [1998, 'Mika Häkkinen'], [1999, 'Mika Häkkinen'], [2000, 'Michael Schumacher'], [2001, 'Michael Schumacher'], [2002, 'Michael Schumacher'], [2003, 'Michael Schumacher'], [2004, 'Michael Schumacher'], [2005, 'Fernando Alonso'], [2006, 'Fernando Alonso'], [2007, 'Kimi Räikkönen'], [2008, 'Lewis Hamilton'], [2009, 'Jenson Button'], [2010, 'Sebastian Vettel'], [2011, 'Sebastian Vettel'], [2012, 'Sebastian Vettel'], [2013, 'Sebastian Vettel'], [2014, 'Lewis Hamilton'], [2015, 'Lewis Hamilton'], [2016, 'Nico Rosberg'], [2017, 'Lewis Hamilton'], [2018, 'Lewis Hamilton'], [2019, 'Lewis Hamilton'], [2020, 'Lewis Hamilton'], [2021, 'Max Verstappen'], [2022, 'Max Verstappen'], [2023, 'Max Verstappen'], [2024, 'Max Verstappen'], [2025, 'Lando Norris']];
function costruisciMonumenti() {
  const zM = P.ring.B + P.ring.W / 2 + 1 + MARC + 14;
  const pietra = M({ color: 0xe9e3d6, map: ripeti(T.calcare, 1, 1), roughness: 0.7 }); pietra.userData.tile = 2;
  const bronzo = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.35, metalness: 0.95, envMapIntensity: 1.3 });
  // monoposto in bronzo su piedistallo (a ovest del viale d'arrivo)
  { const x = -17, z = zM, g = edificio(x, z, Math.PI / 2 + 0.5); box(6.4, 0.5, 3.2, pietra, g, 0, 0.25, 0); box(5.6, 1.3, 2.4, pietra, g, 0, 1.15, 0); box(6.0, 0.18, 2.8, pietra, g, 0, 1.89, 0);
    const v = vettura({ c1: 0, c2: 0, c3: 0, epoca: 'anni50' }); v.traverse(o => { if (o.isMesh) { o.material = bronzo; o.castShadow = true; } }); v.position.set(0, 1.98, 0); v.rotation.y = 0; v.scale.setScalar(1.15); g.add(v);
    quadro(g, 2.6, 0.6, 0, 1.15, 1.22, (gg, W, H) => { gg.fillStyle = '#6b4a24'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#e8d6a8'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, 'ALLA FORMULA 1 · DAL 1950', '700 #px "Barlow Condensed"', W * 0.9, H * 0.5); gg.fillText('ALLA FORMULA 1 · DAL 1950', W / 2, H / 2); }, { px: 128 });
    for (const s of [-1, 1]) { box(0.3, 0.12, 0.3, MAT.ghisa, g, s * 3.6, 0.06, 2.2, 0, false); pozza(g, 3, 4, s * 2.2, 1.0, 1.3, 0xffe4b8, 0.6, [0, 0, 0], 'tonda'); }
    ostBox(g, 0, 0, 3.3, 1.7); aiuola(g, 0, 3.2, 6, 1.6, 'rossi'); }
  // colonna dei campioni (a est): i 76 titoli piloti dal 1950 al 2025, incisi sul fusto
  { const x = 17, z = zM, g = edificio(x, z, -Math.PI / 2 - 0.5); box(3.6, 0.6, 3.6, pietra, g, 0, 0.3, 0); box(2.8, 1.0, 2.8, pietra, g, 0, 1.1, 0);
    const righe = CAMPIONI.map(([a, n]) => a + '  ' + n), col = 2, per = Math.ceil(righe.length / col);
    const tx = tela(2048, 2048, (gg, W, H) => { gg.fillStyle = '#ece6d8'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#3d3326'; gg.textBaseline = 'middle'; gg.font = `600 ${H / per * 0.62}px "Barlow Condensed"`; for (let c = 0; c < col; c++) for (let r = 0; r < per; r++) { const t = righe[c * per + r]; if (!t) continue; gg.fillText(t, c * W / col + W * 0.04, (r + 0.5) * H / per); } });
    const fusto = cil(1.05, 1.15, 8.5, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.75 }), g, 0, 5.85, 0, 40);
    cil(1.4, 1.2, 0.5, pietra, g, 0, 10.3, 0, 24); const glob = mesh(new THREE.SphereGeometry(0.9, 24, 16), bronzo, g, 0, 11.4, 0);
    quadro(g, 2.4, 0.55, 0, 1.1, 1.42, (gg, W, H) => { gg.fillStyle = '#6b4a24'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#e8d6a8'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, 'I CAMPIONI DEL MONDO', '700 #px "Barlow Condensed"', W * 0.9, H * 0.55); gg.fillText('I CAMPIONI DEL MONDO', W / 2, H / 2); }, { px: 128 });
    for (const a of [0, 2.1, 4.2]) pozza(g, 2.6, 9, Math.sin(a) * 1.3, 5.5, Math.cos(a) * 1.3, 0xfff0d8, 0.5, [0, a, 0], 'rett');
    ostBox(g, 0, 0, 1.9, 1.9);
    PORTE.push(Object.assign({ nome: 'La colonna dei campioni', sotto: '76 titoli mondiali piloti, 1950–2025', y: 4, id: 'colonna' }, xz(g, 0, 2.5))); }
}

// --- CARTELLI D'EPOCA (smaltati, con le frecce) agli incroci
function costruisciCartelli() {
  const cartello = (x, z, rot, voci) => {
    const g = edificio(x, z, rot), y0 = altTerreno(x, z); g.position.y = y0;
    cil(0.06, 0.07, 3.4, MAT.ghisa, g, 0, 1.7, 0, 8); mesh(new THREE.SphereGeometry(0.1, 8, 6), MAT.ghisa, g, 0, 3.45, 0, 0, false);
    voci.forEach(([t, dir], i) => quadro(g, 1.7, 0.36, dir * 0.88, 3.0 - i * 0.44, 0.05, (gg, W, H) => { gg.fillStyle = '#f1e8d2'; gg.fillRect(0, 0, W, H); gg.strokeStyle = '#1e4a34'; gg.lineWidth = 6; gg.strokeRect(5, 5, W - 10, H - 10); gg.fillStyle = '#1e4a34'; gg.textBaseline = 'middle'; gg.textAlign = 'center'; adatta(gg, t, '700 #px "Barlow Condensed"', W * 0.72, H * 0.56); gg.fillText(t, W / 2 + dir * -W * 0.04, H / 2); gg.beginPath(); const ax = dir > 0 ? W - 22 : 22; gg.moveTo(ax, H / 2); gg.lineTo(ax - dir * 18, H / 2 - 14); gg.lineTo(ax - dir * 18, H / 2 + 14); gg.fill(); }, { px: 96 }));
    OST.push({ tipo: 'cer', x, z, r: 0.25 });
  };
  const r = P.centro + 4;
  cartello(-5, r, 0, [['FONTANA', -1], ['MUSEI', 1], ['RUOTA', 1]]);
  cartello(5, -r, Math.PI, [['BIBLIOTECA', 1], ['CINEMA', -1]]);
  cartello(r, 5, -Math.PI / 2, [['SALA GIOCHI', 1], ['BAR', -1]]);
  cartello(-r, -5, Math.PI / 2, [['LAGO', -1], ['McLAREN', -1]]);
  cartello(-6, P.ring.B + P.ring.W / 2 + 1 + MARC + 3, 0, [['PIAZZA', -1], ['TRENINO', 1]]);
}

// --- CONFINI DEL PARCO: muretto in pietra con siepe e filari di cipressi e pioppi
function costruisciConfini() {
  const L = P.limite, pts = puntiEllisse(L.A - 4, L.B - 4, 720), salta = (x, z) => z > 0 && Math.abs(x) < 7;
  const pietra = MAT.pietraPonte.clone();
  const ys = (i) => altTerreno(pts[i][0], pts[i][1]);
  nastro(pts, 0.7, i => ys(i) + 1.0, pietra, 2, true, false, 0, salta);
  const parete = (off, yb, yt, mat) => { const pos = [], uv = [], idx = []; const n = pts.length; let s = 0; for (let i = 0; i <= n; i++) { const p = pts[i % n], a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), x = p[0] - dz / l * off, z = p[1] + dx / l * off, y = ys(i % n); if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); pos.push(x, y + yb, z, x, y + yt, z); uv.push(s / 2, yb / 2, s / 2, yt / 2); if (i && !salta(p[0], p[1])) { const q = (i - 1) * 2; idx.push(q, q + 2, q + 1, q + 2, q + 3, q + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.material.side = THREE.DoubleSide; m.receiveShadow = true; m.castShadow = true; statico.add(m); };
  parete(0.3, -0.3, 1.0, pietra); parete(-0.3, -0.3, 1.0, pietra);
  parete(0.9, -0.2, 1.7, MAT.siepe); parete(1.9, -0.2, 1.7, MAT.siepe); nastro(pts, 1.0, i => ys(i) + 1.7, MAT.siepe, 1.4, true, false, 1.4, salta);
  // filari: cipressi e pioppi alternati, appena fuori dal muretto
  const tab = tabellaArco(L.A + 2, L.B + 2, 0);
  for (let s = 0; s < tab.tot; s += 8.5) { const t = tab.t(s), x = (L.A + 2) * Math.cos(t), z = (L.B + 2) * Math.sin(t); if (z > 0 && Math.abs(x) < 14) continue; ALBERI_FISSI.push([x, z, Math.floor(s / 8.5) % 3 === 2 ? 'pino' : 'cipresso', rr(0.9, 1.15)]); }
}

// --- CIELO VIVO: aereo con la scia, elicottero, mongolfiera, stormi; piccioni in piazzetta
function costruisciCieloVivo() {
  const bianco = M({ color: 0xf2f4f6, roughness: 0.4, metalness: 0.3 }), grigio = M({ color: 0x6d737a, roughness: 0.4, metalness: 0.4 });
  // aereo di linea (alto, con la scia di condensa)
  { const g = new THREE.Group(); const f = new THREE.Mesh(new THREE.CapsuleGeometry(1.8, 26, 4, 10), bianco); f.rotation.x = Math.PI / 2; g.add(f); const ali = new THREE.Mesh(new THREE.BoxGeometry(34, 0.4, 5), bianco); ali.position.z = 1; g.add(ali); const coda = new THREE.Mesh(new THREE.BoxGeometry(11, 0.3, 3), bianco); coda.position.z = 13; g.add(coda); const der = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6, 3.5), bianco); der.position.set(0, 3, 13); g.add(der);
    const scia = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 600).rotateX(-Math.PI / 2).translate(0, 0, 300 + 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, fog: false, side: THREE.DoubleSide })); g.add(scia);
    g.traverse(o => o.castShadow = false); scene.add(g); VITA.cielo.push({ g, tipo: 'aereo', t: 0, periodo: 85 }); }
  // elicottero
  { const g = new THREE.Group(), rosso = M({ color: 0xc8141a, roughness: 0.4 }); const c = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), rosso); c.scale.set(1, 0.9, 1.5); g.add(c); const cd = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 5), rosso); cd.position.z = 3.6; g.add(cd); const rot = new THREE.Mesh(new THREE.BoxGeometry(10, 0.06, 0.35), grigio); rot.position.y = 1.5; g.add(rot); const rot2 = rot.clone(); rot2.rotation.y = Math.PI / 2; g.add(rot2); for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.2), grigio); p.position.set(s * 0.9, -1.4, 0); g.add(p); }
    scene.add(g); VITA.cielo.push({ g, tipo: 'elicottero', t: 40, periodo: 170, rotori: [rot, rot2] }); }
  // mongolfiera a spicchi colorati
  { const g = new THREE.Group(); const tx = tela(512, 256, (gg, W, H) => { const c = ['#c8141a', '#f6c90e', '#1f3f9c', '#ffffff', '#149a48', '#ff8000']; for (let i = 0; i < 12; i++) { gg.fillStyle = c[i % c.length]; gg.fillRect(i * W / 12, 0, W / 12, H); } });
    const pr = []; for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI; pr.push(new THREE.Vector2(Math.max(0.6, Math.sin(a) * 9 * (a > Math.PI * 0.6 ? 0.75 + 0.25 * Math.sin((a - Math.PI * 0.6) * 2) : 1)), -Math.cos(a) * 10)); }
    const pal = new THREE.Mesh(new THREE.LatheGeometry(pr, 24), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.7 })); pal.rotation.x = Math.PI; g.add(pal);
    const ces = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.6), M({ color: 0x7a5636, roughness: 0.9 })); ces.position.y = -12.5; g.add(ces);
    scene.add(g); VITA.cielo.push({ g, tipo: 'mongolfiera', t: 0 }); }
  // stormi di uccelli (a V)
  const ala = new THREE.BufferGeometry(); ala.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -0.7, 0, -0.1, 0, 0, -0.25, 0.7, 0, -0.1, 0, 0, 0.3, 0, 0, -0.25], 3)); ala.computeVertexNormals();
  const mu = new THREE.MeshBasicMaterial({ color: 0x2a2a2e, side: THREE.DoubleSide });
  for (let k = 0; k < 3; k++) { const g = new THREE.Group(), uccelli = []; const n = 5 + k * 2; for (let i = 0; i < n; i++) { const u = new THREE.Mesh(ala, mu); const r = Math.ceil(i / 2), s = i % 2 ? 1 : -1; u.position.set(s * r * 1.8, rr(-0.3, 0.3), r * 1.6); u.userData.f = rnd() * 6; g.add(u); uccelli.push(u); } scene.add(g); VITA.stormi.push({ g, uccelli, t: k * 40, periodo: 75 + k * 20, h: 45 + k * 15 }); }
  // piccioni in piazzetta
  const corpo = new THREE.SphereGeometry(0.12, 8, 6), testa = new THREE.SphereGeometry(0.06, 6, 4), pg = M({ color: 0x7c8088, roughness: 0.8 }), pt = M({ color: 0x4e6a6e, roughness: 0.7 });
  for (let i = 0; i < 12; i++) { const g = new THREE.Group(); const c = new THREE.Mesh(corpo, pg); c.scale.set(0.8, 0.8, 1.3); c.position.y = 0.12; g.add(c); const h = new THREE.Mesh(testa, pt); h.position.set(0, 0.24, 0.14); g.add(h); const a = rnd() * 6.28, r = rr(8, P.centro - 2); g.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r); g.rotation.y = rnd() * 6.28; scene.add(g); VITA.piccioni.push({ g, h, f: rnd() * 6, v: rr(0.15, 0.3) }); }
}
function muoviCielo(dt) {
  for (const c of VITA.cielo) {
    c.t += dt;
    if (c.tipo === 'aereo') { const u = (c.t % c.periodo) / c.periodo, x = lerp(-1600, 1600, u); c.g.position.set(x, 620, -500 + x * 0.25); c.g.rotation.y = Math.atan2(-1, -0.25); c.g.visible = u < 0.95; }
    else if (c.tipo === 'elicottero') { const u = (c.t % c.periodo) / c.periodo, a = u * Math.PI * 2; c.g.position.set(Math.cos(a) * 260, 140 + Math.sin(a * 2) * 10, Math.sin(a) * 200 - 40); c.g.rotation.y = -a; for (const r of c.rotori) r.rotation.y += dt * 40; }
    else if (c.tipo === 'mongolfiera') { const a = c.t * 0.004; c.g.position.set(Math.cos(a) * 240 + 60, 180 + Math.sin(c.t * 0.05) * 6, Math.sin(a) * 200 - 120); }
  }
  for (const s of VITA.stormi) { s.t += dt; const u = (s.t % s.periodo) / s.periodo, a = u * Math.PI * 2 + s.h; s.g.position.set(Math.cos(a) * 160, s.h + Math.sin(a * 3) * 4, Math.sin(a) * 140); s.g.rotation.y = -a; for (const b of s.uccelli) { b.userData.f += dt * 9; b.scale.set(1, 1, 1); b.rotation.z = Math.sin(b.userData.f) * 0.5; } }
  for (const p of VITA.piccioni) { p.f += dt * 3; p.h.position.y = 0.2 + Math.max(0, Math.sin(p.f)) * 0.04; p.h.position.z = 0.14 + Math.max(0, -Math.sin(p.f)) * 0.06; if (Math.sin(p.f * 0.13) > 0.7) { p.g.translateZ(dt * p.v); } if (Math.hypot(p.g.position.x, p.g.position.z) > P.centro - 1) p.g.rotation.y += Math.PI; }
}

// --- FUOCHI D'ARTIFICIO sul lago: ogni ora piena di sera (3 minuti) e quando si tocca «Spettacolo»
const FUOCHI = { attivi: false, fino: 0, prossimo: 0, n: 4000, avvisato: -1 };
function costruisciFuochi() {
  const N = FUOCHI.n, pos3 = new Float32Array(N * 3 * 2), col = new Float32Array(N * 3 * 2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos3, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sp = tela(64, 64, (gg, W) => { const gr = gg.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, W, W); });
  const m = new THREE.PointsMaterial({ size: 2.6, map: sp, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  FUOCHI.pts = pts; FUOCHI.p = Array.from({ length: N }, () => ({ v: 0 }));
  FUOCHI.centro = [LAGO.centro[0], LAGO.centro[1]];
}
const COLORI_FUOCHI = [[1, 0.15, 0.1], [1, 0.75, 0.15], [0.3, 0.6, 1], [0.2, 1, 0.5], [1, 0.3, 0.8], [1, 1, 1], [1, 0.5, 0]];
function sparaRazzo() {
  const F = FUOCHI, [cx, cz] = F.centro, x = cx + rr(-25, 25), z = cz + rr(-25, 25), h = innerWidth > innerHeight ? rr(18, 34) : rr(30, 56)   /* v22: sullo schermo largo del computer scoppiano più in basso, se no finiscono sopra il bordo */, c = COLORI_FUOCHI[Math.floor(rnd() * COLORI_FUOCHI.length)], c2 = rnd() < 0.3 ? COLORI_FUOCHI[Math.floor(rnd() * COLORI_FUOCHI.length)] : c;
  const lib = F.p.findIndex(q => q.v <= 0); if (lib < 0) return;
  Object.assign(F.p[lib], { v: 1, razzo: true, x, y: 1, z, vx: rr(-1, 1), vy: Math.sqrt(2 * 9.8 * h) * 0.98, vz: rr(-1, 1), c: [1, 0.85, 0.5], dur: 9, c1: c, c2 });
  suono('razzo');
}
function esplodi(q) {
  const F = FUOCHI, n = 220 + Math.floor(rnd() * 160), vel = rr(16, 26), tipo = rnd();
  for (let i = 0, k = 0; i < F.p.length && k < n; i++) { const p = F.p[i]; if (p.v > 0) continue; k++;
    const u = rnd() * 2 - 1, a = rnd() * 6.283, r = Math.sqrt(1 - u * u), s = tipo < 0.3 ? vel : vel * (0.7 + rnd() * 0.3);
    Object.assign(p, { v: 1, razzo: false, x: q.x, y: q.y, z: q.z, vx: r * Math.cos(a) * s, vy: u * s + 2, vz: r * Math.sin(a) * s, c: (k % 2 ? q.c1 : q.c2), dur: rr(1.6, 2.6) }); }
  suono('botto');
}
function muoviFuochi(dt) {
  const F = FUOCHI; if (!F.pts) return;
  const { m: min, h: ora } = (() => { const p = parametri.get('ora'); if (p) { const h = parseFloat(p); return { h: Math.floor(h), m: (h % 1) * 60 }; } const d = new Date(), f = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d); return { h: +f.find(x => x.type === 'hour').value, m: +f.find(x => x.type === 'minute').value }; })();
  if (notte > 0.8 && !F.attivi && min < 3 && F.ultimaOra !== ora) { F.ultimaOra = ora; avviaFuochi(180 - min * 60); }
  if (notte > 0.8 && min >= 55 && F.avvisato !== ora && stato === 'libero') { F.avvisato = ora; sugg(`Tra ${60 - Math.floor(min)} minuti i fuochi d'artificio sul lago!`, 6000); }
  if (F.attivi) { F.fino -= dt; F.prossimo -= dt; if (F.prossimo <= 0 && F.fino > 2) { sparaRazzo(); if (rnd() < 0.35) sparaRazzo(); F.prossimo = rr(0.35, 1.3); } }
  const pa = F.pts.geometry.attributes.position.array, ca = F.pts.geometry.attributes.color.array, N = F.n, liv = LAGO.livello; let vivi = 0;
  for (let i = 0; i < N; i++) { const p = F.p[i];
    if (p.v > 0) { vivi++;
      p.vy -= 9.8 * dt * (p.razzo ? 1 : 0.45); const att = p.razzo ? 1 : Math.pow(0.35, dt); p.vx *= att; p.vz *= att; p.vy *= p.razzo ? 1 : Math.pow(0.6, dt);
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.razzo) { if (p.vy < 2) { p.v = 0; esplodi(p); } } else p.v -= dt / p.dur;
      const k = Math.max(0, p.v) * (p.razzo ? 1 : 1.4), sc = p.razzo ? 0.8 : 1;
      pa[i * 3] = p.x; pa[i * 3 + 1] = p.y; pa[i * 3 + 2] = p.z; ca[i * 3] = p.c[0] * k * sc; ca[i * 3 + 1] = p.c[1] * k * sc; ca[i * 3 + 2] = p.c[2] * k * sc;
      // riflesso nel lago (stessa scintilla capovolta, più debole)
      const j = (i + N) * 3; pa[j] = p.x; pa[j + 1] = 2 * liv - p.y; pa[j + 2] = p.z; ca[j] = ca[i * 3] * 0.3; ca[j + 1] = ca[i * 3 + 1] * 0.3; ca[j + 2] = ca[i * 3 + 2] * 0.3;
    } else { ca[i * 3] = ca[i * 3 + 1] = ca[i * 3 + 2] = 0; const j = (i + N) * 3; ca[j] = ca[j + 1] = ca[j + 2] = 0; }
  }
  F.pts.visible = vivi > 0 || F.attivi; if (F.attivi && F.fino <= 0 && vivi === 0) F.attivi = false;
  F.pts.geometry.attributes.position.needsUpdate = true; F.pts.geometry.attributes.color.needsUpdate = true;
}
function avviaFuochi(durata = 180) { FUOCHI.attivi = true; FUOCHI.fino = durata; FUOCHI.prossimo = 0.5; sugg('Fuochi d\'artificio sul lago!', 4000); }

// --- SUONI (spenti all'inizio; si accendono dal menu «Altro»): uccelli, fontana, brusio, motore lontano, grilli la sera, botti
const AUDIO = { ctx: null, on: false };
function accendiSuoni(on) {
  AUDIO.on = on; if (!on) { if (AUDIO.ctx) AUDIO.ctx.suspend(); return; }
  if (!AUDIO.ctx) {
    const C = AUDIO.ctx = new (window.AudioContext || window.webkitAudioContext)(), out = C.createGain(); out.gain.value = 0.6; out.connect(C.destination); AUDIO.out = out;
    const rumore = C.createBuffer(1, C.sampleRate * 2, C.sampleRate), d = rumore.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = 0.98 * b + 0.02 * (Math.random() * 2 - 1); d[i] = b * 6 + (Math.random() * 2 - 1) * 0.15; }
    const sorgente = (f, q, g0) => { const s = C.createBufferSource(); s.buffer = rumore; s.loop = true; const fl = C.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; const g = C.createGain(); g.gain.value = g0; s.connect(fl).connect(g).connect(out); s.start(); return g; };
    AUDIO.fontana = sorgente(1800, 0.6, 0); AUDIO.brusio = sorgente(450, 1.2, 0.05); AUDIO.vento = sorgente(300, 0.4, 0.03);
    AUDIO.rumore = rumore;
    setInterval(() => { if (!AUDIO.on) return; if (!S12.pronto && notte < 0.5 && Math.random() < 0.55) suono('uccello'); if (!S12.pronto && notte > 0.6 && Math.random() < 0.8) suono('grillo'); if (Math.random() < 0.06) suono('motore'); }, 900);
  }
  AUDIO.ctx.resume();
  if (!S12.carica) S12.carica = caricaSuoniV12(AUDIO.ctx, AUDIO.out);
}
function suono(tipo) {
  const C = AUDIO.ctx; if (!AUDIO.on || !C) return; const t = C.currentTime, g = C.createGain(); g.connect(AUDIO.out);
  if (tipo === 'uccello') { const o = C.createOscillator(); o.type = 'sine'; const f = rr(2600, 4200); o.frequency.setValueAtTime(f, t); for (let k = 0; k < 3; k++) { o.frequency.linearRampToValueAtTime(f * rr(1.1, 1.4), t + 0.05 + k * 0.12); o.frequency.linearRampToValueAtTime(f, t + 0.1 + k * 0.12); } g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.04, t + 0.02); g.gain.linearRampToValueAtTime(0, t + 0.42); o.connect(g); o.start(t); o.stop(t + 0.45); }
  else if (tipo === 'grillo') { const o = C.createOscillator(); o.frequency.value = rr(4300, 4800); for (let k = 0; k < 4; k++) { g.gain.setValueAtTime(0.012, t + k * 0.06); g.gain.setValueAtTime(0, t + k * 0.06 + 0.03); } o.connect(g); o.start(t); o.stop(t + 0.3); }
  else if (tipo === 'motore') { const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(260, t + 2.5); o.frequency.exponentialRampToValueAtTime(120, t + 4); const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.025, t + 1.5); g.gain.linearRampToValueAtTime(0, t + 4); o.connect(f).connect(g); o.start(t); o.stop(t + 4.1); }
  else if (tipo === 'botto' || tipo === 'razzo') { const s = C.createBufferSource(); s.buffer = AUDIO.rumore; const f = C.createBiquadFilter(); f.type = tipo === 'botto' ? 'lowpass' : 'highpass'; f.frequency.value = tipo === 'botto' ? 380 : 2500; const ritardo = Math.min(0.5, Math.hypot(FUOCHI.centro[0] - pos.x, FUOCHI.centro[1] - pos.z) / 340); const v = tipo === 'botto' ? 0.5 : 0.05; g.gain.setValueAtTime(0, t + ritardo); g.gain.linearRampToValueAtTime(v, t + ritardo + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + ritardo + (tipo === 'botto' ? 1.4 : 0.9)); s.connect(f).connect(g); s.start(t + ritardo, rnd()); s.stop(t + ritardo + 1.5); }
}
function aggiornaSuoni() {
  if (!AUDIO.on || !AUDIO.ctx) return; const d = Math.hypot(pos.x, pos.z);
  AUDIO.fontana.gain.value = S12.pronto ? 0 : 0.25 * clamp(1 - d / 45, 0, 1); AUDIO.vento.gain.value = S12.pronto ? 0 : 0.03; aggiornaSuoniV12(); AUDIO.brusio.gain.value = 0.04 + 0.04 * (1 - notte);
}

// --- MENU «ALTRO»: spettacolo, suoni, trenino
function menuAltro() {
  finestra(`<h2>Altro</h2><div class="scelta">
    <button id="mFuochi">Fuochi d'artificio: guarda lo spettacolo</button>
    <button id="mSuoni" class="sec">${AUDIO.on ? 'Suoni: spegni' : 'Suoni: accendi'}</button>
    <button id="mTreno" class="sec">Il trenino: come si prende</button></div>`);
  $('mFuochi').onclick = () => { nascondiF(); if (notte < 0.6) { impostaOraFuochi(); } avviaFuochi(150); vaiAiFuochi(); };
  $('mSuoni').onclick = () => { S12.spentiApposta = AUDIO.on; accendiSuoni(!AUDIO.on); nascondiF(); sugg(AUDIO.on ? 'Suoni accesi' : 'Suoni spenti', 2000); };
  $('mTreno').onclick = () => { finestra('<h2>Il trenino Tutto F1</h2><p>Gira sulla pista intorno alla piazza. Avvicinati a una pensilina rossa con la scritta «Fermata»: compare il tasto «Sali sul trenino», scegli dove andare e il trenino arriva in pochi secondi.</p>'); };
}
function impostaOraFuochi() { ORA_FORZATA = 21.5; aggiornaLuce(); }
function vaiAiFuochi() { const [cx, cz] = FUOCHI.centro, mc = LOTTI.find(l => l.id === 'mclaren'), x = mc.x + mc.n.x * 6, z = mc.z + mc.n.y * 6; pos.set(x, OCCHI + suolo(x, z), z); yaw = yawT = Math.atan2(-(cx - x), -(cz - z)); pitch = pitchT = innerWidth > innerHeight ? 0.42 : 0.34; seguiOmbra(); aggiornaAlberi(true); aggiornaErba(true); sporco = true; }

// --- costruzione e aggiornamento
function costruisciVita() {
  costruisciTreno(); costruisciParata(); costruisciBandiere(); costruisciBar(); costruisciMonumenti(); costruisciCartelli(); costruisciConfini(); costruisciCieloVivo(); costruisciFuochi();
  $("btnTreno").onclick = menuTreno; $("btnAltro").onclick = menuAltro; muoviCielo(0); muoviTreno(0); muoviParata(0);
}
let tFerm = 0;
function aggiornaVita(dt) {
  muoviTreno(dt); muoviParata(dt); muoviCielo(dt); muoviFuochi(dt); aggiornaSuoni();
  if ((tFerm += dt) > 0.4) { tFerm = 0; const f = stato === 'libero' && fermataVicina(); $('btnTreno').hidden = !f; }
}

// v8: se un punto è bloccato (pensilina, panchina...), il punto libero più vicino a spirale
function puntoLibero(x, z) {
  if (!bloccato(x, z) && !inAcqua(x, z)) return [x, z];
  for (let r = 0.4; r < 12; r += 0.4) for (let a = 0; a < Math.PI * 2; a += 0.35 / r + 0.15) { const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r; if (dentroLimite(nx, nz) && !bloccato(nx, nz) && !inAcqua(nx, nz)) return [nx, nz]; }
  return [x, z];
}

// ------------------------------------------------------------------ PROVA: stendardi sui lampioni, striscioni sopra la strada, festoni di bandierine
const TELI = [];   // { mesh, base(Float32Array), tipo, ampiezza }
function telo(w, h, segX, segY, mat, tipo = 'stendardo', amp = 0.12) {
  const g = new THREE.PlaneGeometry(w, h, segX, segY), m = new THREE.Mesh(g, mat); m.castShadow = true; m.userData.nonFondere = true;
  TELI.push({ m, base: Float32Array.from(g.attributes.position.array), tipo, amp, w, h, f: rnd() * 6 }); return m;
}
function muoviTeli(t) {
  for (const T of TELI) {
    const p = T.m.geometry.attributes.position, b = T.base;
    for (let i = 0; i < p.count; i++) {
      const x = b[i * 3], y = b[i * 3 + 1];
      let z = 0;
      if (T.tipo === 'stendardo') { const k = (T.h / 2 - y) / T.h; z = Math.sin(y * 2.2 - t * 2.6 + T.f) * T.amp * k + Math.sin(x * 3 + t * 1.7) * 0.02; }
      else if (T.tipo === 'striscione') { const k = 1 - Math.pow(Math.abs(x) / (T.w / 2), 2); z = Math.sin(x * 0.6 - t * 1.8 + T.f) * T.amp * k + Math.sin(t * 2.3 + x) * 0.03 * k; }
      p.setZ(i, z);
    }
    p.needsUpdate = true; T.m.geometry.computeVertexNormals();
  }
}
function trama(w, h, disegna) { const t = tela(w, h, disegna); t.anisotropy = 8; return t; }
function costruisciStriscioni() {
  const squadre = [['FERRARI', '#c8141a', '#ffffff', '#f6c90e'], ['McLAREN', '#ff8000', '#1b1b1b', '#ffffff'], ['WILLIAMS', '#1f3f9c', '#ffffff', '#d8141c'], ['RED BULL', '#1b2a52', '#f2c200', '#d8141c'], ['MERCEDES', '#1b1d20', '#2ee6c0', '#c0c4c8'], ['RENAULT', '#f6c90e', '#1b1b1b', '#ffffff'], ['LOTUS', '#0f5a2c', '#f2c200', '#ffffff'], ['BENETTON', '#149a48', '#1f4fb5', '#f5c516']];
  // 1) stendardi verticali a coppie sui lampioni moderni dell'anello (colori della squadra del museo più vicino)
  const mats = squadre.map(([n, f, c1, c2]) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, map: trama(256, 640, (g, W, H) => {
    g.fillStyle = f; g.fillRect(0, 0, W, H); g.fillStyle = c1; g.fillRect(0, H * 0.06, W, H * 0.02); g.fillRect(0, H * 0.92, W, H * 0.02);
    g.fillStyle = c2; g.beginPath(); g.moveTo(0, H * 0.62); g.lineTo(W, H * 0.5); g.lineTo(W, H * 0.56); g.lineTo(0, H * 0.68); g.fill();
    g.save(); g.translate(W / 2, H * 0.32); g.rotate(-Math.PI / 2); g.fillStyle = c1; g.textAlign = 'center'; g.textBaseline = 'middle'; adatta(g, n, '700 #px "Barlow Condensed"', H * 0.42, W * 0.36); g.fillText(n, 0, 0); g.restore();
    g.fillStyle = c1; g.textAlign = 'center'; g.font = `600 ${W * 0.13}px "Barlow Condensed"`; g.fillText('TUTTO F1', W / 2, H * 0.84);
  }) }));
  const R = P.ring, ferro = M({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.7 });
  let k = 0; const tab = tabellaArco(R.A, R.B, Math.PI / 2 + 0.02);
  for (let s = 21 / 2; s < tab.tot; s += 21) {
    const t = tab.t(s), pp = ell(R.A, R.B, t), n = normInt(R.A, R.B, t), x = pp.x - n.x * (R.W / 2 + 1 + 0.7), z = pp.y - n.y * (R.W / 2 + 1 + 0.7);
    if (Math.abs(x) < 6 && z > 0) continue;
    if (PONTE_ANELLO.pts.some(q => Math.hypot(q[0] - x, q[1] - z) < 14)) continue;
    const l = LOTTI.reduce((a, b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a), idx = ({ ferrari: 0, mclaren: 1, williams: 2, redbull: 3, mercedes: 4, renault: 5, lotus: 6, benetton: 7 })[l.id] ?? (k++ % squadre.length);
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(n.x, n.y); scene.add(g);
    for (const lato of [-1, 1]) {
      const br = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), ferro); br.rotation.z = Math.PI / 2; br.position.set(lato * 0.6, 6.1, 0); g.add(br);
      br.scale.y = 1.35; const br2 = br.clone(); br2.position.y = 3.0; g.add(br2);
      const st = telo(1.0, 3.0, 6, 18, mats[idx], 'stendardo', 0.08); st.position.set(lato * 0.66, 4.55, 0); st.rotation.y = lato > 0 ? 0 : Math.PI; g.add(st);
    }
  }
  // 2) striscioni sopra la strada, tesi tra due pali
  const striscione = (s0, testo, f, c, sotto) => {
    const t = tab.t(s0), pp = ell(R.A, R.B, t), n = normInt(R.A, R.B, t), g = new THREE.Group(); g.position.set(pp.x, 0, pp.y); g.rotation.y = Math.atan2(n.x, n.y) + Math.PI / 2; scene.add(g);
    const L = R.W + 2 * (1 + 1.6);
    for (const lato of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.6, 10), ferro); p.position.set(lato * L / 2, 3.8, 0); p.castShadow = true; g.add(p); const c2 = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), ferro); c2.position.set(lato * L / 2, 7.65, 0); g.add(c2); }
    const fune = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, L, 4), M({ color: 0x222222 })); fune.rotation.z = Math.PI / 2; fune.position.y = 7.3; g.add(fune);
    const W = L - 1.6, H = 1.5;
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7, map: trama(2048, 300, (gg, Wc, Hc) => { gg.fillStyle = f; gg.fillRect(0, 0, Wc, Hc); gg.fillStyle = c; gg.fillRect(0, Hc * 0.08, Wc, Hc * 0.04); gg.fillRect(0, Hc * 0.88, Wc, Hc * 0.04); for (let i = 0; i < 24; i++) { gg.fillStyle = i % 2 ? '#111' : '#fff'; gg.fillRect(i * Hc * 0.08, Hc * 0.14, Hc * 0.08, Hc * 0.08); gg.fillRect(Wc - (i + 1) * Hc * 0.08, Hc * 0.14, Hc * 0.08, Hc * 0.08); } gg.fillStyle = c; gg.textAlign = 'center'; gg.textBaseline = 'middle'; adatta(gg, testo, '700 #px "Barlow Condensed"', Wc * 0.8, Hc * 0.46); gg.fillText(testo, Wc / 2, Hc * 0.5); if (sotto) { gg.font = `600 ${Hc * 0.13}px "Barlow"`; gg.fillText(sotto, Wc / 2, Hc * 0.78); } }) });
    m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0; m.userData.eiGiorno = 0.05; m.userData.eiNotte = 0.6; VIVI.insegne.push(m);
    m.side = THREE.FrontSide; const st = telo(W, H, 40, 3, m, 'striscione', 0.25); st.position.set(0, 6.4, 0.02); g.add(st);
    const st2 = telo(W, H, 40, 3, m, 'striscione', 0.25); st2.position.set(0, 6.4, -0.02); st2.rotation.y = Math.PI; TELI[TELI.length - 1].f = TELI[TELI.length - 2].f; g.add(st2);   // retro: la scritta si legge dritta anche dall'altra parte
    for (const lato of [-1, 1]) for (const y of [7.15, 5.65]) { const c3 = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.8, 3), M({ color: 0x222222 })); c3.rotation.z = Math.PI / 2; c3.position.set(lato * (W / 2 + 0.4), y, 0); g.add(c3); }
    for (const lato of [-1, 1]) OST.push({ tipo: 'cer', x: g.position.x + Math.cos(g.rotation.y) * lato * L / 2, z: g.position.z - Math.sin(g.rotation.y) * lato * L / 2, r: 0.3 });
  };
  striscione(28, 'BENVENUTI A TUTTO F1', '#c8141a', '#ffffff', 'IL VILLAGGIO DELLA FORMULA 1 · DAL 1950');
  const cas = LOTTI.find(l => l.id === 'caschi'); striscione(sDaPunto(cas.x, cas.z) - 20, 'BUON DIVERTIMENTO!', '#1f3f9c', '#ffffff', 'CASCHI · RUOTA PANORAMICA · MURO DELLE SQUADRE');
  const fer = LOTTI.find(l => l.id === 'ferrari'); striscione(sDaPunto(fer.x, fer.z) - 25, 'LA CASA DEI CAMPIONI', '#1b1b1b', '#f6c90e', '76 TITOLI MONDIALI PILOTI DAL 1950');
  // 3) festoni di bandierine triangolari sopra i viali della piazzetta
  const cols = ['#c8141a', '#ffffff', '#ff8000', '#1f3f9c', '#f6c90e', '#149a48', '#1b2a52', '#2ee6c0'];
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.5, 0], 3)); tri.computeVertexNormals();
  const bandierine = [];
  for (const a of VIALI) { const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx;
    for (let r = P.centro + 2; r < 46; r += 11) { const a0 = [dx * r + nx * 4.4, dz * r + nz * 4.4], a1 = [dx * r - nx * 4.4, dz * r - nz * 4.4];
      for (let i = 0; i <= 12; i++) { const u = i / 12, x = lerp(a0[0], a1[0], u), z = lerp(a0[1], a1[1], u), y = 4.6 - Math.sin(u * Math.PI) * 0.7; bandierine.push({ x, y, z, rot: Math.atan2(dz, -dx) + Math.PI / 2, c: cols[(i + r) % cols.length] }); }
      const fune = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(u => new THREE.Vector3(lerp(a0[0], a1[0], u), 4.6 - Math.sin(u * Math.PI) * 0.7, lerp(a0[1], a1[1], u)))), 12, 0.012, 3), M({ color: 0x222222 })); scene.add(fune); } }
  const perColore = {}; for (const b of bandierine) (perColore[b.c] = perColore[b.c] || []).push(b);
  for (const [c, l] of Object.entries(perColore)) { const im = new THREE.InstancedMesh(tri, new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.7 }), l.length); const m4 = new THREE.Matrix4(), e = new THREE.Euler(); l.forEach((b, i) => { e.set(0.15, b.rot, 0); m4.makeRotationFromEuler(e).setPosition(b.x, b.y, b.z); im.setMatrixAt(i, m4); }); im.userData.bandierine = l; im.frustumCulled = false; scene.add(im); BANDIERINE.push(im); }
}
const BANDIERINE = [];
function muoviBandierine(t) { const m4 = new THREE.Matrix4(), e = new THREE.Euler(); for (const im of BANDIERINE) { im.userData.bandierine.forEach((b, i) => { e.set(0.15 + Math.sin(t * 3 + i * 0.9 + b.x) * 0.35, b.rot, 0); m4.makeRotationFromEuler(e).setPosition(b.x, b.y, b.z); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; } }


// ------------------------------------------------------------------ v7: ELEMENTI IN ALTA DEFINIZIONE
// Modelli scelti da Luca (Sketchfab, licenze CC con autore nei crediti; Poly Haven CC0), alleggeriti per il telefono.
// Pochi pezzi «da guardare da vicino» a piena qualità, caricati solo quando ci si avvicina; i pezzi ripetuti (lampioni, panchine) sono istanze.
const V7 = { fontanaVera: false, ruotaVera: false, mod: {}, pezzi: [], mixer: [], farfalle: [], cigni: [], dopoFatto: false, t: 0, controllo: 0 };
let v7Loader = null;
function v7L() { if (!v7Loader) { v7Loader = new GLTFLoader(); v7Loader.setMeshoptDecoder(MeshoptDecoder); } return v7Loader; }
// sistemo i materiali dei modelli: fogliame trasparente -> ritaglio (niente errori di ordine), ombre
function v7Materiali(scena, opz = {}) {
  scena.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = opz.ombra !== false; o.receiveShadow = true;
    const lista = Array.isArray(o.material) ? o.material : [o.material];
    lista.forEach((m, i) => {
      if (!m) return;
      const nome = (m.name || '').toLowerCase();
      if (opz.vetroLuce && (nome.includes('glass') || nome.includes('lamp'))) { if (Array.isArray(o.material)) o.material[i] = MAT.lanterna; else o.material = MAT.lanterna; o.castShadow = false; return; }
      if (m.transparent && m.map && !nome.includes('glass')) { m.transparent = false; m.alphaTest = 0.45; m.depthWrite = true; m.side = THREE.DoubleSide; }
      if (m.map) m.map.anisotropy = ANISO;
      if (opz.colore !== undefined) { m.color = new THREE.Color(opz.colore); m.map = null; m.metalness = 0.35; m.roughness = 0.45; }
      m.needsUpdate = true;
    });
  });
}
async function prendiMod(nome) {
  if (V7.mod[nome] !== undefined) return V7.mod[nome];
  V7.mod[nome] = null;
  try {
    const g = await v7L().loadAsync(`risorse/modelli/${nome}.glb`);
    g.scene.updateMatrixWorld(true);
    V7.mod[nome] = { scena: g.scene, box: new THREE.Box3().setFromObject(g.scene), anim: g.animations || [] };
  } catch (e) { console.warn('modello mancante', nome); }
  return V7.mod[nome];
}
// fattore di scala per avere l'altezza (h) o la lunghezza orizzontale massima (lung) voluta
function v7Scala(box, o) { const s = box.getSize(new THREE.Vector3()); if (o.h) return o.h / s.y; if (o.lung) return o.lung / Math.max(s.x, s.z); return o.s || 1; }
// copia pronta da mettere in scena: centrata in x/z, appoggiata in basso
function v7Copia(m, o) {
  const k = v7Scala(m.box, o), c = m.box.getCenter(new THREE.Vector3());
  const dentro = (m.anim.length || o.anim) ? SkeletonUtils.clone(m.scena) : m.scena.clone(true);
  if (o.colore !== undefined || o.vetroLuce) dentro.traverse(q => { if (q.isMesh) q.material = Array.isArray(q.material) ? q.material.map(x => x.clone()) : q.material.clone(); });
  v7Materiali(dentro, o);
  dentro.position.set(-c.x * k, -m.box.min.y * k, -c.z * k); dentro.scale.setScalar(k);
  if (o.giraModello) { const p = new THREE.Group(); p.rotation.y = o.giraModello; p.add(dentro); const g = new THREE.Group(); g.add(p); return g; }
  const g = new THREE.Group(); g.add(dentro); return g;
}
// un pezzo singolo: si carica quando ci si avvicina (dist), si nasconde quando ci si allontana
function pezzo(nome, x, z, o = {}) {
  const p = Object.assign({ nome, x, z, rot: 0, dist: 170, g: null, carica: false }, o);
  if (p.ost) OST.push({ tipo: 'cer', x, z, r: p.ost });
  V7.pezzi.push(p); return p;
}
async function v7Metti(p) {
  p.carica = true;
  const m = await prendiMod(p.nome); if (!m) return;
  const g = v7Copia(m, p);
  const y = p.y ?? (p.suolo === false ? 0 : altTerreno(p.x, p.z));
  g.position.set(p.x, y + (p.dy || 0), p.z); g.rotation.y = p.rot;
  g.traverse(q => { q.userData.nonFondere = true; if (q.isMesh) for (const mt of [].concat(q.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (mt[k]) renderer.initTexture(mt[k]); });
  try { await renderer.compileAsync(g, camera, scene); } catch (e) { }
  scene.add(g); p.g = g;
  if (m.anim.length) { const mx = new THREE.AnimationMixer(g); for (const a of m.anim) mx.clipAction(a).play(); mx.update(rnd() * 3); V7.mixer.push(mx); p.mixer = mx; }
  if (p.dopo) p.dopo(g);
  sporco = true;
}
// i modelli compressi hanno coordinate in interi «normalizzati»: prima di spostarle le riporto in virgola mobile
function v7Float(geo) {
  for (const [n, a] of Object.entries(geo.attributes)) {
    if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized) continue;
    const k = a.itemSize, f = new Float32Array(a.count * k), get = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) f[i * k + j] = a[get[j]](i);
    geo.setAttribute(n, new THREE.BufferAttribute(f, k));
  }
  return geo;
}
// lontano: tolgo il pezzo e, se nessun altro lo usa, libero la memoria del modello (sul telefono conta)
function v7Togli(p) {
  scene.remove(p.g);
  if (p.mixer) { V7.mixer.splice(V7.mixer.indexOf(p.mixer), 1); p.mixer = null; }
  p.g = null; p.carica = false; p.prom = null;
  if (V7.pezzi.some(q => q.nome === p.nome && (q.g || q.carica))) return;
  const m = V7.mod[p.nome]; if (!m) return;
  m.scena.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const mt of [].concat(o.material)) { for (const k of Object.keys(mt)) if (mt[k] && mt[k].isTexture) mt[k].dispose(); mt.dispose(); } });
  delete V7.mod[p.nome]; sporco = true;
}
// tanti uguali: un'istanza per ogni pezzo del modello (lampioni, panchine, cipressi, anfore)
function v7Istanze(nome, lista, o = {}) {
  const m = V7.mod[nome]; if (!m || !lista.length) return [];
  const k = v7Scala(m.box, o), c = m.box.getCenter(new THREE.Vector3());
  const base = new THREE.Matrix4().makeTranslation(-c.x * k, -m.box.min.y * k, -c.z * k).multiply(new THREE.Matrix4().makeScale(k, k, k));
  if (o.giraModello) base.premultiply(new THREE.Matrix4().makeRotationY(o.giraModello));
  const fatti = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const copia = m.scena.clone(true); v7Materiali(copia, o); copia.updateMatrixWorld(true);
  copia.traverse(me => {
    if (!me.isMesh) return;
    { const bb = new THREE.Box3().setFromObject(me), sz = bb.getSize(new THREE.Vector3()); if (sz.y < sz.x * 0.004 && sz.y < sz.z * 0.004) return; }   // piani d'ombra finti sotto i modelli
    const geo = v7Float(me.geometry.clone()).applyMatrix4(me.matrixWorld).applyMatrix4(base);
    const im = new THREE.InstancedMesh(geo, me.material, lista.length);
    lista.forEach(([x, y, z, r, s = 1], i) => { q.setFromAxisAngle(up, r || 0); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)); im.setMatrixAt(i, m4); });
    im.castShadow = me.castShadow; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.nonFondere = true;
    scene.add(im); fatti.push(im);
  });
  (V7.ist = V7.ist || {})[nome] = fatti; return fatti;
}

// ------------------------------------------------------------------ materiali fotografici (pavimenti e prato)
function v7Trame() {
  const rip = (m, r) => { if (!m) return; for (const k of ['map', 'normalMap']) if (m[k]) { m[k] = m[k].clone(); m[k].repeat.set(r, r); m[k].needsUpdate = true; } m.needsUpdate = true; };
  if (FOTO.asfalto) { rip(MAT.asfalto, 2.6); MAT.asfalto.color.set(0xd8d8d8); }
  if (FOTO.pietra) rip(MAT.pietra, 1.7);
  if (FOTO.cubetti) rip(MAT.cubetti, 1.5);
  if (FOTO.ciottolato) { MAT.ciottolato = M({ map: ripeti(T.ciottolato, 1, 1), roughness: 0.85 }); } else MAT.ciottolato = MAT.cubetti;
  if (FOTO.sentiero) { MAT.sentiero = M({ map: ripeti(T.sentiero, 1.3, 1.3), roughness: 0.95 }); } else MAT.sentiero = MAT.pietra;
  if (FOTO.marciapiede || FOTO.pietra) { const t = FOTO.marciapiede ? T.marciapiede : T.pietra; MAT.porfido = M({ map: ripeti(t, 1.4, 1.4), roughness: 0.85 }); }
  // prato: due erbe fotografiche mescolate a chiazze larghe, più una seconda lettura in scala diversa per non vedere le ripetizioni
  if (FOTO.prato) {
    MAT.prato.map = ripeti(T.prato, 2, 2); if (MAT.prato.normalMap) MAT.prato.normalMap = ripeti(T.pratoN || T.prato, 2, 2);
    MAT.prato.color.set(0xffffff); MAT.prato.needsUpdate = true;
    const erba2 = T.prato2 || T.prato;
    MAT.prato.onBeforeCompile = (sh) => {
      sh.uniforms.macro = { value: T.macro }; sh.uniforms.erba2 = { value: erba2 };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondo = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo; uniform sampler2D macro; uniform sampler2D erba2;')
        .replace('#include <map_fragment>', `
          float mm = texture2D(macro, vMondo / 160.0).r * 0.65 + texture2D(macro, vMondo / 37.0).r * 0.35;
          float m2 = texture2D(macro, vMondo / 19.0 + 0.3).r;
          vec4 a1 = texture2D(map, vMapUv), a2 = texture2D(map, vMapUv * 0.37 + vec2(0.31, 0.17)), b1 = texture2D(erba2, vMapUv * 0.83 + vec2(0.5, 0.2));
          vec4 erba = mix(a1, a2, smoothstep(0.38, 0.62, m2));
          erba = mix(erba, b1, smoothstep(0.42, 0.68, mm));
          diffuseColor *= erba;
          diffuseColor.rgb *= mix(vec3(0.86, 0.88, 0.8), vec3(1.07, 1.06, 1.0), mm);`);
    };
  }
}

// ------------------------------------------------------------------ carico i pezzi che servono subito (fontana, lampioni, panchine, cipressi, anfore, ruota)
async function caricaV7Base() {
  fetch('risorse/modelli/crediti.json').then(r => r.json()).then(j => { V7.crediti = j; }).catch(() => {});
  await Promise.all(['fontana', 'lampione_a', 'lampione_b', 'panchina_a', 'panchina_b', 'cipresso_l', 'anfora', 'ponte_veneziano'].map(prendiMod));
  V7.ruotaVera = !!V7.mod.ruota;
}
// lotto -> punto del mondo (coordinate «del disegno» del museo, come dentro il suo gruppo)
function v7Lotto(id, lx, lz) { const l = LOTTI.find(q => q.id === id); if (!l) return null; const g = { position: { x: l.x, z: l.z }, rotation: { y: l.rot }, scale: { x: l.sc } }; const [x, z] = aMondo(g, lx, lz); return { x, z, rot: l.rot, l }; }

// la fontana vera (Zsolnay) al centro della piazzetta
function v7Fontana() { if (!V7.mod.fontana) return; pezzo('fontana', 0, 0, { lung: 15.4, dist: 9999, y: 0.03 }); }
// la ruota panoramica vera, rossa, al posto di quella disegnata
function v7Ruota(g, l, HUB, ZC) {
  const m = V7.mod.ruota; if (!m) return;
  const copia = v7Copia(m, { h: HUB + 23.5, colore: 0xa3191b });
  copia.position.set(0, 0, ZC); g.add(copia);
  copia.traverse(o => { o.userData.nonFondere = true; });
}

// lampioni e panchine: al posto di quelli disegnati («epoca» -> vittoriano nero, «doppio» -> a due teste dorato)
function v7Arredo() {
  const lA = [], lB = [];
  for (const L of LAMPIONI) { const t = L[2] || 'epoca'; if (t === 'moderno') continue; const y = suolo(L[0], L[1]) > 0.3 ? suolo(L[0], L[1]) : 0; (t === 'doppio' ? lB : lA).push([L[0], y, L[1], 0]); OST.push({ tipo: 'cer', x: L[0], z: L[1], r: 0.35 }); }
  if (V7.mod.lampione_a) { v7Istanze('lampione_a', lA, { h: 4.7, vetroLuce: true }); for (const L of LAMPIONI) if ((L[2] || 'epoca') === 'epoca') L[2] = 'v7'; }
  if (V7.mod.lampione_b) { v7Istanze('lampione_b', lB, { h: 5.0, vetroLuce: true }); for (const L of LAMPIONI) if (L[2] === 'doppio') L[2] = 'v7b'; }
  // panchine: quelle della piazzetta e del viale d'ingresso in ghisa e legno «di lusso», le altre da parco
  if (V7.mod.panchina_a && V7.mod.panchina_b) {
    const a = [], b = [];
    for (const [x, z, r] of PANCHINE) { const lusso = Math.hypot(x, z) < 16 || (Math.abs(x) < 9 && z > 105); (lusso ? b : a).push([x, 0, z, r]); }
    v7Istanze('panchina_a', a, { lung: 1.85 });
    v7Istanze('panchina_b', b, { lung: 1.95, giraModello: Math.PI / 2 });
    V7.panchineFatte = true;
  }
}
// cipressi veri (Ferrari) al posto di quelli generati
function v7Cipressi() {
  if (!V7.mod.cipresso_l) return;
  const lista = [];
  for (let i = ALBERI_FISSI.length - 1; i >= 0; i--) { const a = ALBERI_FISSI[i]; if (a[2] !== 'cipresso') continue; lista.push([a[0], altTerreno(a[0], a[1]), a[1], rnd() * 6, rr(0.92, 1.08)]); ALBERI_FISSI.splice(i, 1); }
  v7Istanze('cipresso_l', lista, { h: 10.5 });
}
// anfore fiorite lungo i viali radiali
function v7Anfore() {
  if (!V7.mod.anfora) return;
  const lista = [];
  for (const a of VIALI) { const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx; for (let r = P.centro + 4; r < P.anelloInt.B - 8; r += 12) for (const s of [-1, 1]) { const x = dx * r + nx * s * 4.1, z = dz * r + nz * s * 4.1; if (!libero(x, z, 0.5)) continue; lista.push([x, altTerreno(x, z) + 0.02, z, rnd() * 6]); OST.push({ tipo: 'cer', x, z, r: 0.5 }); } }
  v7Istanze('anfora', lista, { h: 1.35 });
}

// ------------------------------------------------------------------ pezzi singoli: statue, alberi d'autore, animali, lago, giostra
function v7Pezzi() {
  // piazzetta: fontanella «nasone», bicicletta appoggiata, due olivi
  pezzo('nasone', Math.cos(0.8) * 18.6, Math.sin(0.8) * 18.6, { h: 1.25, rot: -0.8 + Math.PI / 2, ost: 0.4 });
  pezzo('bicicletta', Math.cos(2.4) * 19.4, Math.sin(2.4) * 19.4, { lung: 1.75, rot: 2.4, ost: 0.6 });
  for (const a of [3.9, 5.5]) pezzo('olivo', Math.cos(a) * 30, Math.sin(a) * 30, { h: 5.2, rot: a, ost: 0.8 });
  // il gatto vicino all'edicola, i due cani accanto a chi è seduto sulle panchine
  pezzo('gatto', -9.6, 6.4, { lung: 0.75, rot: 0.6 });
  const sed = PANCHINE.filter((_, i) => i % 5 === 1).slice(0, 6);
  if (sed[0]) { const [x, z, r] = sed[0]; pezzo('golden', x + Math.cos(r) * 1.3 + Math.sin(r) * 0.8, z - Math.sin(r) * 1.3 + Math.cos(r) * 0.8, { lung: 1.0, rot: r + 0.4 }); }
  if (sed[2]) { const [x, z, r] = sed[2]; pezzo('cane', x - Math.cos(r) * 1.3 + Math.sin(r) * 0.9, z + Math.sin(r) * 1.3 + Math.cos(r) * 0.9, { lung: 0.95, rot: r - 0.5 }); }
  // piccioni che beccano in piazzetta
  for (let i = 0; i < 5; i++) { const a = 1.2 + i * 0.37, r = 14 + (i % 2) * 2.5; pezzo('piccione', Math.cos(a) * r, Math.sin(a) * r, { lung: 0.33, rot: rnd() * 6, y: 0.04, dist: 70 }); }
  // RENAULT: Napoleone a cavallo nel prato accanto al vialetto
  let p = v7Lotto('renault', 12.5, 0); if (p) { const l = p.l, q = v7Lotto('renault', 12.5, l.davanti * 0.55); pezzo('napoleone', q.x, q.z, { h: 6.2, rot: l.rot + Math.PI, ost: 2.2 }); }
  // FERRARI: il cavallo (statua) sul prato a lato del viale dei cipressi
  p = v7Lotto('ferrari', -15, 0); if (p) { const l = p.l, q = v7Lotto('ferrari', -15.5, l.davanti * 0.5); pezzo('ph_horse_statue_01', q.x, q.z, { h: 3.2, rot: l.rot + Math.PI / 2, ost: 1.5 }); }
  // PIONIERI («i nobili decaduti»): colonnato ai lati del vialetto, discobolo e angelo nel giardino, leone e aquila all'imbocco, valchiria in fondo
  p = v7Lotto('pionieri', 0, 0);
  if (p) {
    const l = p.l, L = l.davanti;
    for (const s of [-1, 1]) { const q = v7Lotto('pionieri', s * 4.6, L * 0.62); pezzo('colonne', q.x, q.z, { h: 4.6, rot: l.rot + Math.PI / 2, ost: 0.9, giraModello: 0 }); }
    let q = v7Lotto('pionieri', -8, L / 2); pezzo('discobolo', q.x, q.z, { h: 2.1, rot: l.rot + Math.PI, ost: 0.7, dy: 0.05 });
    q = v7Lotto('pionieri', 8, L / 2); pezzo('angelo', q.x, q.z, { h: 2.6, rot: l.rot + Math.PI, ost: 0.7, dy: 0.05 });
    q = v7Lotto('pionieri', -12.5, L - 2.5); pezzo('leone', q.x, q.z, { lung: 2.6, rot: l.rot + Math.PI, ost: 1.4 });
    q = v7Lotto('pionieri', 12.5, L - 2.5); pezzo('aquila', q.x, q.z, { h: 1.6, rot: l.rot + Math.PI, y: altTerreno(q.x, q.z) + 1.4, dopo: (g) => { const b = cil(0.55, 0.65, 1.4, MAT.pietraPonte, null, q.x, altTerreno(q.x, q.z) + 0.7, q.z, 16); scene.add(b); } });
    q = v7Lotto('pionieri', 13, L * 0.35); pezzo('valchiria', q.x, q.z, { h: 2.4, rot: l.rot + Math.PI, ost: 1.0 });
  }
  // WILLIAMS: cespugli di rose veri nelle aiuole «rose»
  p = v7Lotto('williams', 0, 0); if (p) { const L = p.l.davanti; for (const s of [-1, 1]) for (let k = 3; k < L - 2; k += 4.5) { const q = v7Lotto('williams', -1.5 + s * 9.5, k); pezzo('rosa', q.x, q.z, { h: 1.1, rot: rnd() * 6, dist: 90 }); } }
  // TYRRELL: lo scoiattolo sulla catasta
  p = v7Lotto('tyrrell', -6.5, 0); if (p) { const q = v7Lotto('tyrrell', -6.5, p.l.davanti * 0.35); pezzo('scoiattolo', q.x, q.z, { h: 0.55, rot: p.l.rot, y: altTerreno(q.x, q.z) + 1.95, dist: 60 }); }
  // alberi d'autore: pini a ombrello lungo l'anello interno, aceri rossi vicino al lago
  for (const a of [0.45, 2.2, 3.6, 4.9]) { const x = Math.cos(a) * (P.intFac.A + 9), z = Math.sin(a) * (P.intFac.B + 9); if (libero(x, z, 3) && distAcqua(x, z) > 4 && !inVista(x, z)) pezzo('pino_ombrello_a', x, z, { h: 11, rot: rnd() * 6, ost: 0.6, dist: 260 }); }
  if (LAGO.centro) {
    const [cx, cz] = LAGO.centro, [dx, dz] = LAGO.dir, tx = -dz, tz = dx, R = LAGO.rad;
    // aceri sulla riva, canne, ninfee, la barca a remi, cigni e germani
    { const x = cx + tx * (R + 7), z = cz + tz * (R + 7); if (libero(x, z, 3)) pezzo('aceri', x, z, { lung: 12, rot: Math.atan2(tx, tz), ost: 2, dist: 260 }); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3, x = cx + Math.cos(a) * (R * 0.98), z = cz + Math.sin(a) * (R * 0.98); if (distAcqua(x, z) < 0.6) pezzo('canne', x, z, { h: 1.6, rot: a, y: LAGO.livello - 0.1, dist: 120 }); }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.8, d = R * rr(0.45, 0.7), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (distAcqua(x, z) < -1) pezzo('ninfea', x, z, { lung: 2.4, rot: rnd() * 6, y: LAGO.livello - 0.02, dist: 120 }); }
    { const x = cx - tx * R * 0.35 + dx * 2, z = cz - tz * R * 0.35 + dz * 2; pezzo('barca', x, z, { lung: 3.6, rot: Math.atan2(dx, dz) + 0.4, y: LAGO.livello - 0.12, dist: 160 }); }
    for (let i = 0; i < 2; i++) V7.cigni.push(pezzo('cigno', cx, cz, { h: 0.95, y: LAGO.livello - 0.2, dist: 160, giro: i * Math.PI, raggio: R * 0.5 }));
    for (let i = 0; i < 3; i++) V7.cigni.push(pezzo('germano', cx, cz, { h: 0.42, y: LAGO.livello - 0.1, dist: 110, giro: 1 + i * 0.6, raggio: R * 0.3 + i, lento: 1.6 }));
  }
  // MCLAREN: il laghetto ai piedi della collina con le sue piante d'acqua
  p = v7Lotto('mclaren', 0, 0); if (p) { const q = v7Lotto('mclaren', 14, p.l.davanti + 6); if (q && distAcqua(q.x, q.z) > 2) pezzo('stagno', q.x, q.z, { lung: 3.2, rot: p.l.rot, dist: 90 }); }
  // giostra con i cavalli sul prato a est del viale d'ingresso; mongolfiere vere lontane nel cielo
  { const A = (P.ring.A + P.anelloInt.A) / 2 + 2, B = (P.ring.B + P.anelloInt.B) / 2 + 2;
    for (const gr of [135, 45, 160, 20, 225, 315, 112, 68]) { const t = gr * Math.PI / 180, x = A * Math.cos(t), z = B * Math.sin(t);
      if (libero(x, z, 9) && distAcqua(x, z) > 14 && !VIALI.some(a => Math.abs(((gr - a + 540) % 360) - 180) < 14)) { pezzo('giostra', x, z, { lung: 14, rot: Math.atan2(-x, -z), ost: 7.3, dist: 260 }); V7.giostra = [x, z]; break; } } }
  pezzo('mongolfiere', -420, -520, { lung: 260, y: 140, dist: 99999, suolo: false, ombra: false, cielo: true });
  // farfalle sulle aiuole dei pionieri e della Williams
  for (const id of ['pionieri', 'williams', 'benetton']) { const pp = v7Lotto(id, 0, 0); if (!pp) continue; for (let i = 0; i < 3; i++) { const q = v7Lotto(id, rr(-9, 9), pp.l.davanti * rr(0.3, 0.7)); V7.farfalle.push(pezzo('farfalla', q.x, q.z, { lung: 0.14, y: altTerreno(q.x, q.z) + 1, dist: 45, volo: { cx: q.x, cz: q.z, f: rr(0.5, 0.9), r: rr(1.2, 2.5), ph: rnd() * 6 } })); } }
  // cestini (Poly Haven) accanto ad alcune panchine
  PANCHINE.forEach(([x, z, r], i) => { if (i % 4 === 0) pezzo('ph_metal_trash_can', x + Math.cos(r) * 1.35, z - Math.sin(r) * 1.35, { h: 0.95, rot: r, ost: 0.35, dist: 70 }); });
}
// la pensilina vera sulle fermate del trenino, l'insegna al neon del bar, il carretto dei gelati: dopo che la vita è costruita
function v7Dopo() {
  V7.dopoFatto = true;
  for (const f of VITA.fermate) { const o = -(P.ring.W / 2 + 5.4), p = puntoAnello(f.s + 3, o), q = puntoAnello(f.s + 4, o); const rot = Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2; if (libero(p.x, p.z, 1)) pezzo('pensilina', p.x, p.z, { lung: 3.6, rot, ost: 0.6, dist: 140 }); }
  const t = 208 * Math.PI / 180, pp = ell(P.intFac.A, P.intFac.B, t), d = Math.hypot(pp.x, pp.y), g = { position: { x: pp.x, z: pp.y }, rotation: { y: Math.atan2(-pp.x / d, -pp.y / d) }, scale: { x: 1 } };
  const w = (lx, lz) => aMondo(g, lx, lz);
  let [x, z] = w(-6, -4.9); pezzo('neon_bar', x, z, { lung: 2.6, rot: g.rotation.y, y: altTerreno(x, z) + 4.3, suolo: false, dist: 150, ombra: false });
  [x, z] = w(3.5, -6.5); pezzo('carretto_gelati', x, z, { h: 2.6, rot: g.rotation.y + Math.PI, ost: 1.3, dist: 120 });
  [x, z] = w(-12.5, 4.5); pezzo('ph_potted_plant_02', x, z, { h: 1.4, dist: 90 });
  [x, z] = w(0.5, 4.5); pezzo('ph_potted_plant_02', x, z, { h: 1.4, dist: 90 });
}
function costruisciV7() { v7Cipressi(); v9Cipressi(); cabinatoNews(); v7Anfore(); v7Fontana(); v7Pezzi(); costruisciBossi(); }
// a ogni fotogramma: carico/nascondo per distanza, animazioni, cigni e farfalle
function aggiornaV7(dt) {
  if (!window.__pronto && !PROVA) return;
  if (!V7.dopoFatto && VITA.fermate) v7Dopo();
  V7.t += dt; V7.controllo -= dt;
  if (V7.controllo <= 0) {
    V7.controllo = 0.4;
    for (const p of V7.pezzi) {
      const dd = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (!p.carica && dd < p.dist) p.prom = v7Metti(p);
      else if (p.g) { if (dd > p.dist * 1.8) { v7Togli(p); continue; } const v = dd < p.dist * 1.25; if (p.g.visible !== v) { p.g.visible = v; sporco = true; } }
    }
  }
  for (const mx of V7.mixer) mx.update(dt);
  for (const c of V7.cigni) if (c.g) { const a = V7.t * 0.05 / (c.lento || 1) + c.giro, [cx, cz] = LAGO.centro; c.g.position.x = cx + Math.cos(a) * c.raggio; c.g.position.z = cz + Math.sin(a) * c.raggio * 0.8; c.g.rotation.y = -a; }
  for (const f of V7.farfalle) if (f.g && f.g.visible) { const v = f.volo, a = V7.t * v.f + v.ph; f.g.position.set(v.cx + Math.cos(a) * v.r, f.y + 0.4 + Math.sin(a * 2.3) * 0.35, v.cz + Math.sin(a * 1.3) * v.r); f.g.rotation.y = -a; }
  const mg = V7.pezzi.find(p => p.cielo); if (mg && mg.g) { mg.g.position.x = -420 + Math.sin(V7.t * 0.01) * 160; mg.g.position.y = 140 + Math.sin(V7.t * 0.05) * 6; }
  if (V7.mixer.length || V7.cigni.length) sporco = true;
}

// per le prove: carica subito quello che c'è vicino e aspetta
window.__v7 = async () => { V7.controllo = 0; aggiornaV7(0.01); await Promise.all(V7.pezzi.filter(p => p.prom).map(p => p.prom)); aggiornaV7(0.3); sporco = true; return V7.pezzi.filter(p => p.g).length; };
window.__lago = () => [LAGO.centro[0], LAGO.centro[1], LAGO.rad, LAGO.dir[0], LAGO.dir[1]];
window.__giostra = () => V7.giostra;
function creditiV7() {
  if (!V7.crediti) return '';
  const r = V7.crediti.map(c => `«${c.nome}» di <a href="${c.url}" target="_blank" rel="noopener">${c.autore}</a> (${c.licenza})`).join(' · ');
  return `<p><b>Modelli 3D</b> (alleggeriti per il telefono; colori della ruota cambiati): ${r}.</p>`;
}
window.__provaFermate = () => { aggiornaV7(0.01); return VITA.fermate.map(f => { const p = puntoAnello(f.s, -(P.ring.W / 2 + 1 + MARC * 0.3)); const [x, z] = puntoLibero(p.x, p.z); return [f.nome, bloccato(p.x, p.z), bloccato(x, z), +Math.hypot(x - p.x, z - p.z).toFixed(2)]; }); };


// ------------------------------------------------------------------ v8: TETTI VERI per gli edifici dell'anello interno (dall'alto della ruota si vedevano blocchi vuoti)
// tetto piano in ghiaia con cornicione, lucernari, macchine del clima e camini; la bottega dei poster ha il tetto a falde in ardesia
const TETTI = { biblioteca: { h: 10, z0: -5, dz: -5, ad: 5 }, cinema: { h: 9.5, z0: -0.5, dz: -0.5 }, giochi: { h: 7, z0: -4, dz: -4 }, poster: { h: 5.6, z0: 0, dz: 0, falde: true }, gomme: { h: 7.5, z0: -4, dz: -4 } };
function tettoV8(g, e) {
  const t = TETTI[e.id]; if (!t) return;
  const w = e.w, d = e.prof + t.dz, zc = t.z0 - d / 2, h = t.h;
  const grigio = M({ color: 0x9a968f, roughness: 0.85 }), metallo = M({ color: 0xb9bdc2, roughness: 0.4, metalness: 0.6 }), vetroT = M({ color: 0x6f8696, roughness: 0.15, metalness: 0.3 });
  if (t.falde) {
    // v9: tetto a due falde in coppi rossi, colmo parallelo alla facciata, centrato sull'edificio e con lo sporto su tutti i lati
    const coppi = M({ map: ripeti(T.ardesia, 4, 2), color: 0xc4603e, roughness: 0.75 }), L = w + 0.9, P = d + 0.9;
    const tt = prisma(g, P, 2.3, L, coppi, L / 2, h, zc); tt.rotation.y = Math.PI / 2;
    box(L, 0.18, P, M({ color: 0x6b4a30, roughness: 0.8 }), g, 0, h + 0.09, zc);   // gronda in legno
    cil(0.32, 0.32, 1.7, M({ color: 0x9c5a3c, roughness: 0.85 }), g, w * 0.28, h + 1.9, zc - d * 0.15, 8);
    return;
  }
  const ghiaiaT = T.ghiaia ? M({ map: ripeti(T.ghiaia, 1, 1), color: 0xb0aca4, roughness: 0.95 }) : grigio;
  rett(w - 0.6, d - 0.6, h + 0.06, ghiaiaT, 4, g, 0, zc);
  for (const s of [-1, 1]) { box(w, 0.7, 0.35, grigio, g, 0, h + 0.35, zc + s * (d / 2 - 0.17)); box(0.35, 0.7, d, grigio, g, s * (w / 2 - 0.17), h + 0.35, zc); }
  // lucernari a shed e macchine del clima (disposti con un seme fisso per edificio)
  const n = Math.max(2, Math.round(w / 9));
  for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n; prisma(g, 2.4, 0.9, 3.2, vetroT, x, h + 0.5, zc - d * 0.15); box(2.6, 0.12, 3.4, metallo, g, x, h + 0.08, zc - d * 0.15); }
  for (let i = 0; i < 3; i++) { const x = -w / 2 + 2 + (hash(i, e.w | 0, 7) * (w - 4)), z = zc + d * 0.22 + (i % 2) * 1.6; box(1.6, 1.1, 1.1, metallo, g, x, h + 0.6, z); cil(0.45, 0.45, 0.12, M({ color: 0x3a3d42, roughness: 0.5 }), g, x, h + 1.2, z, 12); }
  box(0.6, 1.8, 0.6, grigio, g, w / 2 - 1.5, h + 0.9, zc + d / 2 - 1.5);
}

// ------------------------------------------------------------------ v8: FILMATO DELLA RUOTA (serve solo per girare il video, la piazza non cambia)
// Si sale su una cabina e si fa un giro completo; la telecamera guarda verso la piazza, un po' più in basso quando si è in cima.
window.__film = {
  prepara(ora) {
    const st = document.createElement('style'); st.textContent = 'body.film > *:not(canvas) { display: none !important; }'; document.head.appendChild(st);
    document.body.classList.add('film'); cieloFoto = null; window.__piazza.ora(ora);   // al tramonto il cielo «vero» è quello calcolato col sole basso camera.near = 0.08; camera.updateProjectionMatrix();
    return !!RUOTE[0];
  },
  // t: secondi dall'inizio; durata: secondi per un giro; si parte con la cabina in basso
  quadro(t, durata = 90, dt = 1 / 30, n = 0) {
    window.__piazza.simula(dt, dt);
    const r = RUOTE[0], l = LOTTI.find(q => q.id === 'ruota'), u = t / durata;
    r.ruota.rotation.z = -Math.PI / 2 + 0.16 + u * Math.PI * 2;   // si parte appena staccati dalla pedana giraRuote(0);
    r.ruota.updateMatrixWorld(true);
    const [x, y] = r.inst[0].posti[0], cab = new THREE.Vector3(x, y, 0); r.ruota.localToWorld(cab);
    const avanti = new THREE.Vector3(0, 0, 1).transformDirection(l.g.matrixWorld); avanti.y = 0; avanti.normalize();
    // «balconcino» davanti alla cabina: sempre un metro e mezzo davanti ai cavalletti, così i tubi non coprono la vista
    const yl = cab.y - 1.0 - l.g.position.y, gamba = Math.max(2.2, 6.0 - 3.8 * Math.min(yl, 25) / 25), dav = gamba + 1.6;
    pos.set(cab.x + avanti.x * dav, cab.y - 1.0, cab.z + avanti.z * dav);
    const alto = (Math.sin(u * Math.PI * 2 + 0.16 - Math.PI / 2) + 1) / 2;   // 0 in basso, 1 in cima
    const giro = (window.__filmGiro ?? -0.5) * Math.sin(u * Math.PI * 2 + 0.16);                   // lo sguardo si sposta piano a destra e a sinistra
    yaw = yawT = Math.atan2(-avanti.x, -avanti.z) + giro;
    pitch = pitchT = -(0.03 + alto * 0.22);
    if (n % 6 === 0) { aggiornaAlberi(true); aggiornaErba(true); }
    seguiOmbra(); muoviPersone(dt); disegna(dt);
    return [+pos.x.toFixed(1), +pos.y.toFixed(1), +pos.z.toFixed(1)];
  },
};


// ------------------------------------------------------------------ v9: RETRO VESTITI degli edifici dell'anello interno
// Dall'anello esterno si vedeva il dietro: pareti piatte. Ora c'è una seconda facciata semplice (zoccolo, finestre, porta di servizio,
// cornicione, applique), un dettaglio per edificio, rampicanti agli angoli e un'aiuola lungo il muro.
const V9 = { cipressi: [] };
const RETRI = {
  biblioteca: { h: 10, col: 0xf0e6cf, fin: 'alte' },
  cinema: { h: 9.5, col: 0xf5efe2, fin: 'normali', extra: 'locandine' },
  giochi: { h: 7, col: 0x24262b, fin: 'oblo', extra: 'murale' },
  poster: { h: 5.6, col: 0xece3cf, fin: 'normali' },
  gomme: { h: 7.5, col: 0x3a3d42, fin: 'normali', extra: 'vetrinaGomme' },
};
function retroV9(g, e) {
  const r = RETRI[e.id]; if (!r) return;
  const w = e.w, h = r.h, chiaro = new THREE.Color(r.col).getHSL({}).l > 0.4;
  const gb = new THREE.Group(); gb.position.set(0, 0, -e.prof - 0.02); gb.rotation.y = Math.PI; g.add(gb);
  const pietra = M({ color: chiaro ? 0xb9b0a0 : 0x5a5d63, roughness: 0.8 }), cornice = M({ color: chiaro ? 0xe4dccb : 0x46494f, roughness: 0.6 });
  const telaio = M({ color: chiaro ? 0x5b4632 : 0x202226, roughness: 0.5 }), vetroR = M({ color: 0x2a3644, roughness: 0.12, metalness: 0.4 });
  box(w + 0.1, 0.9, 0.25, pietra, gb, 0, 0.45, 0.12);                       // zoccolo
  box(w + 0.3, 0.45, 0.45, cornice, gb, 0, h - 0.25, 0.2);                   // cornicione
  for (const s of [-1, 1]) box(0.5, h, 0.3, cornice, gb, s * (w / 2 - 0.25), h / 2, 0.15);   // lesene d'angolo
  // finestre
  const nF = Math.max(2, Math.floor((w - 6) / 4.2)), passo = (w - 6) / nF;
  for (let i = 0; i < nF; i++) {
    const x = -w / 2 + 3 + passo * (i + 0.5); if (Math.abs(x) < 2.4) continue;   // al centro c'è la porta di servizio
    if (r.fin === 'oblo') { const c = cil(0.75, 0.75, 0.2, telaio, gb, x, h * 0.55, 0.1, 20); c.rotation.x = Math.PI / 2; const v = cil(0.6, 0.6, 0.22, vetroR, gb, x, h * 0.55, 0.12, 20); v.rotation.x = Math.PI / 2; continue; }
    const fh = r.fin === 'alte' ? h * 0.52 : Math.min(2.2, h * 0.3), y0 = r.fin === 'alte' ? 1.6 : 1.4;
    box(1.6, fh + 0.3, 0.16, telaio, gb, x, y0 + fh / 2, 0.08); box(1.3, fh, 0.18, vetroR, gb, x, y0 + fh / 2, 0.1);
    box(1.9, 0.14, 0.4, cornice, gb, x, y0 - 0.07, 0.2);                       // davanzale
    if (h > 8 && r.fin !== 'alte') { box(1.6, 2.1, 0.16, telaio, gb, x, h * 0.62, 0.08); box(1.3, 1.8, 0.18, vetroR, gb, x, h * 0.62, 0.1); }
  }
  // porta di servizio con pensilina e applique
  box(1.6, 2.5, 0.2, M({ color: chiaro ? 0x6e4b33 : 0x3a3f46, roughness: 0.6 }), gb, 0, 1.25, 0.1);
  box(2.6, 0.12, 1.2, cornice, gb, 0, 2.85, 0.6);
  for (const s of [-1, 1]) { box(0.18, 0.32, 0.18, MAT.lanterna, gb, s * 1.25, 2.3, 0.18); }
  box(1.0, 0.16, 0.5, pietra, gb, 0, 0.08, 0.45);
  // dettagli per edificio
  if (r.extra === 'locandine') for (const x of [-w / 2 + 3.5, w / 2 - 3.5]) {
    box(2.1, 3.0, 0.16, M({ color: 0xb08d3c, roughness: 0.4, metalness: 0.5 }), gb, x, 2.9, 0.08);
    const t = tela(256, 360, (q, W, H) => { const gr = q.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#7a1220'); gr.addColorStop(1, '#1a0a0c'); q.fillStyle = gr; q.fillRect(0, 0, W, H); q.fillStyle = '#f1d27a'; q.textAlign = 'center'; q.font = '700 30px "Source Serif 4"'; q.fillText('PROSSIMAMENTE', W / 2, 60); q.font = '600 22px "Source Serif 4"'; q.fillText('al Cinema', W / 2, 95); q.strokeStyle = '#f1d27a'; q.lineWidth = 3; q.strokeRect(12, 12, W - 24, H - 24); q.font = '700 54px "Source Serif 4"'; q.fillText('F1', W / 2, H * 0.62); });
    mesh(new THREE.PlaneGeometry(1.85, 2.7), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }), gb, x, 2.9, 0.17, 0, false);
  }
  if (r.extra === 'murale') {
    const t = tela(1024, 256, (q, W, H) => { q.fillStyle = '#24262b'; q.fillRect(0, 0, W, H); const c = ['#ff00cc', '#00e5ff', '#ffd600', '#e10600', '#7cff4f']; for (let i = 0; i < 22; i++) { q.strokeStyle = c[i % 5]; q.lineWidth = 10 + (i % 4) * 6; q.beginPath(); q.moveTo(-50 + i * 55, H + 20); q.bezierCurveTo(i * 55 + 60, H * 0.2, i * 55 + 120, H * 0.9, i * 55 + 220, -20); q.stroke(); } q.font = '900 120px "Barlow Condensed", sans-serif'; q.textAlign = 'center'; q.lineWidth = 14; q.strokeStyle = '#111'; q.strokeText('GAME ON!', W / 2, H * 0.66); q.fillStyle = '#fff'; q.fillText('GAME ON!', W / 2, H * 0.66); });
    mesh(new THREE.PlaneGeometry(w - 3, (w - 3) / 4), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }), gb, 0, h * 0.62, 0.05, 0, false);
  }
  if (r.extra === 'vetrinaGomme') {
    // vetrina sporgente illuminata con tre gomme storiche
    const xv = -w / 2 + 5.2;
    box(6, 0.4, 1.2, telaio, gb, xv, 0.95, 0.6); box(6, 0.15, 1.2, telaio, gb, xv, 3.55, 0.6);
    box(5.8, 2.6, 0.08, M({ color: 0xe8e8e8, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.12 }), gb, xv, 2.25, 0.05);
    for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.21, 10, 24), M({ color: 0x1b1b1b, roughness: 0.85 })); t.position.set(xv - 1.7 + i * 1.7, 1.85, 0.55); gb.add(t); }
    const vv = mesh(new THREE.PlaneGeometry(5.8, 2.4), MAT.vetro, gb, xv, 2.3, 1.2, 0, false);
    insegna(gb, 'MUSEO DELLE GOMME', 6, 0.55, xv, 4.2, 0.24, { colore: '#ffd200', spaz: 4 });
  }
  // aiuola bassa lungo il muro e cipressi veri agli angoli (piantati dopo, quando i modelli sono caricati)
  box(w - 2, 0.45, 1.2, M({ color: 0x5b4a3a, roughness: 0.95 }), gb, 0, 0.22, 1.0);
  box(w - 2.4, 0.5, 0.9, MAT.cespuglio || MAT.siepe, gb, 0, 0.7, 1.0);
  const gm = { position: { x: e.x, z: e.z }, rotation: { y: e.rot }, scale: { x: 1 } };
  for (const s of [-1, 1]) for (const k of [0, 1]) { const [x, z] = aMondo(gm, s * (w / 2 - 1.2 - k * 2.4), -e.prof - 1.6 - k * 0.4); V9.cipressi.push([x, z, k ? 0.75 : 1]); OST.push({ tipo: 'cer', x, z, r: 0.6 }); }
}
window.__interni = () => INTERNI.map(e => [e.id, e.x, e.z]);
function v9Cipressi() { if (!V7.mod.cipresso_l || !V9.cipressi.length) return; v7Istanze('cipresso_l', V9.cipressi.map(([x, z, s]) => [x, altTerreno(x, z), z, rnd() * 6, s]), { h: 8.5 }); }
// ------------------------------------------------------------------ v9: CABINATO «NEWS F1» in piazzetta (per ora annuncia la ripartenza del mondiale)
function cabinatoNews() {
  const a = 225 * Math.PI / 180, r = 19.2, x = Math.cos(a) * r, z = Math.sin(a) * r;
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(-x, -z); scene.add(g);
  const blu = M({ color: 0x0d1b3d, roughness: 0.45, metalness: 0.3 }), rosso = M({ color: 0xd2141c, roughness: 0.4 }), acciaio = M({ color: 0xb9bdc2, roughness: 0.35, metalness: 0.5 });
  box(1.5, 0.12, 0.9, acciaio, g, 0, 0.06, 0);
  box(1.3, 2.5, 0.7, blu, g, 0, 1.31, 0);
  box(1.42, 0.42, 0.78, rosso, g, 0, 2.75, 0);
  const sch = tela(512, 640, (q, W, H) => {
    const gr = q.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0b1530'); gr.addColorStop(1, '#13254f'); q.fillStyle = gr; q.fillRect(0, 0, W, H);
    q.fillStyle = '#d2141c'; q.fillRect(0, 0, W, 92); q.fillStyle = '#fff'; q.textAlign = 'center';
    q.font = '800 64px "Barlow Condensed", sans-serif'; q.fillText('NEWS F1', W / 2, 68);
    q.font = '700 46px "Barlow Condensed", sans-serif'; q.fillText('Il mondiale 2027', W / 2, 190); q.fillText('riparte a marzo', W / 2, 245);
    q.fillStyle = '#ffd200'; q.font = '600 34px "Barlow Condensed", sans-serif';
    ['Calendario delle gare', 'Risultati e classifiche', 'Pronostici'].forEach((t, i) => q.fillText('• ' + t, W / 2, 350 + i * 58));
    q.fillStyle = '#9fb3d9'; q.font = '500 28px "Barlow Condensed", sans-serif'; q.fillText('Presto attivo qui', W / 2, H - 40);
  });
  const sm = new THREE.MeshStandardMaterial({ map: sch, emissive: 0xffffff, emissiveMap: sch, emissiveIntensity: 0.55, roughness: 0.3 });
  mesh(new THREE.PlaneGeometry(1.05, 1.32), sm, g, 0, 1.55, 0.36, 0, false);
  insegna(g, 'NEWS F1', 1.2, 0.3, 0, 2.75, 0.4, { colore: '#ffffff', spaz: 3 });
  OST.push({ tipo: 'cer', x, z, r: 1.0 });
}
// ------------------------------------------------------------------ v9: PONTI VERI calpestabili (veneziano sul viale ovest, di pietra sul sentiero del lago)
// il modello si allunga sulla luce del ponte; il piano su cui si cammina si «misura» sul modello stesso con raggi dall'alto
function v9PonteModello(nome, x, z, rot, L, opz = {}) {
  const m = V7.mod[nome]; if (!m) return false;
  const s = m.box.getSize(new THREE.Vector3()), lungoX = s.x >= s.z;
  const copia = v7Copia(m, { lung: L + (opz.extra ?? 1.5), giraModello: lungoX ? Math.PI / 2 : 0 });
  const g = edificio(x, 0, rot); g.position.z = z; g.add(copia); copia.position.y = opz.y ?? LAGO.livello - 0.6;
  copia.traverse(o => { o.userData.nonFondere = true; });
  g.updateMatrixWorld(true);
  const k = (L + (opz.extra ?? 1.5)) / Math.max(s.x, s.z), largo = (lungoX ? s.z : s.x) * k;
  // profilo del piano lungo l'asse del ponte
  const rc = new THREE.Raycaster(), N = 40, prof = [], mesh = []; copia.traverse(o => { if (o.isMesh) mesh.push(o); });
  for (let i = 0; i <= N; i++) {
    const lz = -L / 2 + L * i / N, p = new THREE.Vector3(0, 30, lz).applyMatrix4(g.matrixWorld);
    rc.set(p, new THREE.Vector3(0, -1, 0)); const h = rc.intersectObjects(mesh, false)[0];
    prof.push(h ? h.point.y : null);
  }
  // riempio i buchi (punti senza piano) con i vicini; agli estremi raccordo col terreno
  for (let i = 0; i <= N; i++) if (prof[i] === null) { let a = i - 1, b = i + 1; while (a >= 0 && prof[a] === null) a--; while (b <= N && prof[b] === null) b++; prof[i] = a >= 0 && b <= N ? (prof[a] + prof[b]) / 2 : (a >= 0 ? prof[a] : b <= N ? prof[b] : 0); }
  // se il ponte arriva alto sulle rive, lo abbasso finché gli estremi toccano il terreno (le arcate scendono in acqua)
  { const fuori = dz => { const p = new THREE.Vector3(0, 0, dz).applyMatrix4(g.matrixWorld); return Math.max(altTerreno(p.x, p.z), LAGO.livello); };
    const dy = Math.min(prof[0] - fuori(-L / 2 - 0.8), prof[N] - fuori(L / 2 + 0.8));
    if (dy > 0.15) { copia.position.y -= dy - 0.05; for (let i = 0; i <= N; i++) prof[i] -= dy - 0.05; g.updateMatrixWorld(true); } }
  const c = Math.cos(rot), sn = Math.sin(rot), Wp = Math.max(1.6, largo - 1.0);
  PONTI.push({ dentro: (px, pz) => {
    const dx = px - x, dz = pz - z, lx = dx * c - dz * sn, lz = dx * sn + dz * c;
    if (Math.abs(lx) > Wp / 2) return null;
    if (Math.abs(lz) > L / 2) {   // fuori dal ponte: rampa dolce di raccordo col prato, lunga 3 volte il dislivello
      const yE = lz > 0 ? prof[N] : prof[0], yT = Math.max(altTerreno(px, pz), LAGO.livello), R = Math.max(1.5, (yE - yT) * 3), t = (Math.abs(lz) - L / 2) / R;
      if (yE - yT < 0.25 || t > 1) return null; return lerp(yE, yT, t) + 0.02;
    }
    const f = (lz / L + 0.5) * N, i = Math.min(N - 1, Math.floor(f)); return lerp(prof[i], prof[i + 1], f - i) + 0.02;
  } });
  for (const lato of [-1, 1]) ostBox(g, lato * (Wp / 2 + 0.15), 0, 0.12, L / 2);
  // rampe in pietra visibili dove il ponte arriva alto sul prato
  for (const dir of [-1, 1]) {
    const yE = dir > 0 ? prof[N] : prof[0], pe = new THREE.Vector3(0, 0, dir * (L / 2 + 1)).applyMatrix4(g.matrixWorld), yT = Math.max(altTerreno(pe.x, pe.z), LAGO.livello);
    if (yE - yT < 0.25 || distAcqua(pe.x, pe.z) < 0.5) continue;
    const R = Math.max(1.5, (yE - yT) * 3), lr = Math.hypot(R, yE - yT), b = box(Wp + 0.2, 0.3, lr, MAT.pietraPonte || MAT.pietra, g, 0, (yE + yT) / 2 - 0.12, dir * (L / 2 + R / 2));
    b.rotation.x = dir * Math.atan2(yE - yT, R);
  }
  (V9.ponti = V9.ponti || []).push([nome, x, z, rot, L, Wp]);
  return true;
}
window.__ponti = () => (V9.ponti || []).map(([n, x, z, r, L, W]) => { const pr = []; for (let k = -0.6; k <= 0.61; k += 0.1) { const px = x + Math.sin(r) * k * L, pz = z + Math.cos(r) * k * L; pr.push(+suolo(px, pz).toFixed(2)); } return [n, +x.toFixed(1), +z.toFixed(1), +r.toFixed(2), +L.toFixed(1), +W.toFixed(1), pr]; });

// ------------------------------------------------------------------ v10: TERRAZZA e SCALINATA dei musei rialzati (Ferrari, Pionieri, Museo dei caschi)
function terrazzaV10(g, l, TZ, L, SC) {
  const k = g.scale.x, H = TZ.h, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
  // il terreno della terrazza: tutto il lotto fino all'inizio della scalinata
  TERRAZZE_R.push({ x: g.position.x, z: g.position.z, c, s, k, hx: l.w / 2 + 3, z0: -l.prof - 3, z1: L, h: H });
  // scalinata in pietra chiara, larga quanto il vialetto più due metri, con le guance laterali
  const gs = new THREE.Group(); gs.position.set(g.position.x, 0, g.position.z); gs.rotation.y = g.rotation.y; gs.scale.setScalar(k); scene.add(gs);
  const pietra = M({ map: ripeti(T.calcare || T.pietra, 1, 1), color: 0xe7dfcf, roughness: 0.7 }), W = Math.min(l.w - 4, 20), n = Math.round(H / 0.16), alzata = H / n / k, pedata = SC / n / k;
  for (let i = 0; i < n; i++) box(W, alzata * (n - i), pedata + 0.02, pietra, gs, 0, alzata * (n - i) / 2, L + pedata * (i + 0.5));
  for (const sd of [-1, 1]) { const gu = box(0.6, H / k + 0.5, SC / k + 0.6, pietra, gs, sd * (W / 2 + 0.3), (H / k + 0.5) / 2 - 0.25, L + SC / k / 2 - 0.3); }
  for (const sd of [-1, 1]) { mesh(new THREE.SphereGeometry(0.35, 12, 8), pietra, gs, sd * (W / 2 + 0.3), H / k + 0.6, L - 0.2); }
  // si cammina: rampa da H (in cima) a 0 (in basso)
  const [cx, cz] = aMondo(gs, 0, L + SC / k / 2);
  PONTI.push({ x: cx, z: cz, rot: g.rotation.y, L: SC, W: W * k, H: 0, rampa: [H + 0.02, 0.02], gobba: false });
  for (const sd of [-1, 1]) ostBox(gs, sd * (W / 2 + 0.3), L + SC / k / 2, 0.3, SC / k / 2 + 0.3);
}

// v12 · SUONI VERI (OpenGameArt, CC0): passi diversi per superficie, uccelli di giorno, grilli la sera,
// acqua vicino a ruscello/lago/fontana, vento più forte in collina. Campanella del trenino e musica della giostra
// sono sintetizzate qui (nessun file). Si accendono al primo tocco; si spengono dal menu «Altro».
const S12 = { pronto: false, buf: {}, loop: {}, ultimo: null, passoD: 0, trenoVicino: false, giostraT: 0, nota: 0, spentiApposta: false };
const SUP = ['asfalto', 'pietra', 'erba', 'ghiaia', 'legno'];
async function caricaSuoniV12(C, out) {
  const prendi = async n => { try { const r = await fetch(`risorse/suoni/${n}.mp3`); return await C.decodeAudioData(await r.arrayBuffer()); } catch (e) { return null; } };
  const lista = [];
  for (const s of SUP) for (let i = 1; i <= 6; i++) lista.push(prendi(`passo_${s}_${i}`).then(b => { if (b) (S12.buf[s] = S12.buf[s] || []).push(b); }));
  const amb = {}; for (const n of ['uccelli', 'acqua', 'vento', 'grilli']) lista.push(prendi('amb_' + n).then(b => { amb[n] = b; }));
  await Promise.all(lista);
  S12.passi = C.createGain(); S12.passi.gain.value = 0.55; S12.passi.connect(out);
  for (const n in amb) { if (!amb[n]) continue; const s = C.createBufferSource(); s.buffer = amb[n]; s.loop = true; const g = C.createGain(); g.gain.value = 0; s.connect(g).connect(out); s.start(0, Math.random() * amb[n].duration); S12.loop[n] = g; }
  S12.giostra = C.createGain(); S12.giostra.gain.value = 0; S12.giostra.connect(out);
  S12.pronto = true;
}
function distSegm(px, pz, a, b) { const vx = b[0] - a[0], vz = b[1] - a[1], l = vx * vx + vz * vz || 1, t = clamp(((px - a[0]) * vx + (pz - a[1]) * vz) / l, 0, 1); return Math.hypot(px - a[0] - vx * t, pz - a[1] - vz * t); }
function superficie(x, z) {
  for (const p of PONTI) {
    if (p.dentro) { if (p.dentro(x, z) !== null) return 'pietra'; continue; }
    const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx * c - dz * s) < p.W / 2 && Math.abs(dx * s + dz * c) < p.L / 2) return p.gobba || p.H > 0.1 && !p.rampa ? 'legno' : 'pietra';
  }
  const R = P.ring, I = P.anelloInt;
  if (distEll(R.A, R.B, x, z) < R.W / 2 + 0.3) return 'asfalto';
  if (suStrada(x, z) || Math.hypot(x, z) < P.centro) return 'pietra';
  for (const sent of SENTIERI) for (let i = 1; i < sent.length; i++) if (distSegm(x, z, sent[i - 1], sent[i]) < 1.6) return 'ghiaia';
  for (const v of VIALETTI) { const c = Math.cos(v.rot), s = Math.sin(v.rot), dx = x - v.x, dz = z - v.z; if (Math.abs(dx * c - dz * s) < v.hw && Math.abs(dx * s + dz * c) < v.hd) return 'pietra'; }
  return 'erba';
}
function passo(sup, forte) {
  const C = AUDIO.ctx, lista = S12.buf[sup]; if (!lista || !lista.length) return;
  let b; do { b = lista[Math.floor(Math.random() * lista.length)]; } while (lista.length > 1 && b === S12.ultimo); S12.ultimo = b;
  const s = C.createBufferSource(), g = C.createGain(); s.buffer = b; s.playbackRate.value = rr(0.93, 1.07);
  g.gain.value = (sup === 'erba' ? 0.75 : sup === 'asfalto' ? 0.55 : 0.65) * (forte ? 1.15 : 1) * rr(0.85, 1);
  s.connect(g).connect(S12.passi); s.start(); S12.n = (S12.n || 0) + 1;
}
function campanella() {   // due rintocchi di una campanella d'ottone
  const C = AUDIO.ctx; if (!C) return; const t0 = C.currentTime;
  for (const [dt, f] of [[0, 1318], [0.42, 1046]]) for (const [m, a, dec] of [[1, 0.16, 1.6], [2.76, 0.07, 0.8], [5.4, 0.035, 0.4]]) {
    const o = C.createOscillator(), g = C.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t0 + dt); g.gain.linearRampToValueAtTime(a, t0 + dt + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + dec);
    o.connect(g).connect(AUDIO.out); o.start(t0 + dt); o.stop(t0 + dt + dec + 0.05);
  }
}
// un valzerino d'organetto inventato qui (do maggiore, 3/4): basso sul primo tempo, accordo sugli altri due, melodia sopra
const VALZER = { acc: [[48, 52, 55], [53, 57, 60], [55, 59, 62], [48, 52, 55], [45, 48, 52], [53, 57, 60], [55, 59, 62], [48, 52, 55]],
  mel: [76, 79, 84, 83, 81, 79, 77, 81, 79, 77, 76, 74, 72, 76, 79, 76, 77, 81, 84, 81, 79, 83, 86, 83, 84, 79, 76, 72, 74, 76, 77, 79, 76, 74, 72, 0, 81, 79, 77, 76, 74, 72, 74, 76, 74, 72, 0, 0] };
function notaOrgano(midi, t, dur, vol, dest) {
  const C = AUDIO.ctx, f = 440 * 2 ** ((midi - 69) / 12), g = C.createGain();
  for (const [tipo, k, a] of [['square', 1, 0.5], ['triangle', 2, 0.35]]) { const o = C.createOscillator(); o.type = tipo; o.frequency.value = f * k; const gg = C.createGain(); gg.gain.value = a; o.connect(gg).connect(g); o.start(t); o.stop(t + dur + 0.05); }
  const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(lp).connect(dest);
}
function musicaGiostra() {   // programma le note di mezzo secondo in avanti
  const C = AUDIO.ctx, BEAT = 60 / 160;
  if (S12.giostraT < C.currentTime) S12.giostraT = C.currentTime + 0.05;
  while (S12.giostraT < C.currentTime + 0.6) {
    const n = S12.nota++, batt = n % 3, misura = Math.floor(n / 3) % 16, a = VALZER.acc[Math.floor(misura / 2) % 8], t = S12.giostraT;
    if (batt === 0) notaOrgano(a[0] - 12, t, BEAT * 0.9, 0.09, S12.giostra); else for (const m of a) notaOrgano(m, t, BEAT * 0.5, 0.035, S12.giostra);
    const m = VALZER.mel[n % VALZER.mel.length]; if (m) notaOrgano(m, t, BEAT * 0.85, 0.06, S12.giostra);
    S12.giostraT += BEAT;
  }
}
let s12prima = 0;
function aggiornaSuoniV12() {
  if (!S12.pronto || !AUDIO.on) return;
  const C = AUDIO.ctx, ora = performance.now() / 1000, dt = Math.min(0.1, ora - (s12prima || ora)); s12prima = ora;
  const liscio = (g, v) => g && g.gain.setTargetAtTime(v, C.currentTime, 0.4);
  // passi: solo camminando a terra
  if (stato === 'libero' && S12.pos0) {
    const d = Math.hypot(pos.x - S12.pos0[0], pos.z - S12.pos0[1]);
    if (d < 3 && d > 1e-4) { S12.fermo = 0; S12.passoD += d; const corre = corsa !== tasti.has('Shift'), L = corre ? 1.45 : 0.72; if (S12.passoD > L) { S12.passoD = 0; passo(superficie(pos.x, pos.z), corre); } }
    else if ((S12.fermo = (S12.fermo || 0) + dt) > 0.35) S12.passoD = Math.min(S12.passoD, 0.5);
  }
  S12.pos0 = [pos.x, pos.z];
  // ambienti
  const acqua = Math.min(distAcqua(pos.x, pos.z), Math.hypot(pos.x, pos.z) * 0.6);
  liscio(S12.loop.acqua, 0.55 * clamp(1 - acqua / 30, 0, 1) ** 1.5);
  liscio(S12.loop.uccelli, 0.42 * clamp(1 - notte * 1.6, 0, 1));
  liscio(S12.loop.grilli, 0.38 * clamp((notte - 0.45) * 2.5, 0, 1));
  liscio(S12.loop.vento, 0.12 + 0.3 * clamp((pos.y - 2.5) / 7, 0, 1));
  // giostra: si sente entro 45 m
  const gz = V7.giostra; if (gz) { const dg = Math.hypot(pos.x - gz[0], pos.z - gz[1]); liscio(S12.giostra, 0.9 * clamp(1 - dg / 45, 0, 1) ** 1.6); if (dg < 50) musicaGiostra(); }
  // trenino: la campanella quando ti passa vicino e quando arriva alla fermata
  const T = VITA.treni; if (T && T.pezzi) { const q = T.pezzi[0].position, vic = Math.hypot(q.x - pos.x, q.z - pos.z) < 28; if (vic && !S12.trenoVicino && stato !== 'treno') campanella(); S12.trenoVicino = vic;
    if (T.modo !== S12.trenoModo) { if (T.modo === 'sosta' || (T.modo === 'giro' && S12.trenoModo === 'viaggio')) campanella(); S12.trenoModo = T.modo; } }
}
// si accendono da soli al primo tocco (i browser non permettono suoni prima)
function primoTocco() { removeEventListener('pointerdown', primoTocco, true); removeEventListener('keydown', primoTocco, true); if (!AUDIO.on && !S12.spentiApposta) accendiSuoni(true); }
addEventListener('pointerdown', primoTocco, true); addEventListener('keydown', primoTocco, true);

// v13 · BOSSI POTATI al posto delle aiuole disegnate dentro l'anello interno: palle e siepi basse fatte di foglie vere
// (LeafSet024 di ambientCG, CC0) attorno a un nucleo verde scuro, più qualche rosa vera (modello «Rose bush»).
const BOSSI = { palle: [], siepi: [] };
function bossiDaAiuole() {
  for (let i = FIORI.length - 1; i >= 0; i--) {
    const f = FIORI[i]; if (f.g) continue; FIORI.splice(i, 1);
    const y = altTerreno(f.x, f.z) + 0.02;
    if (f.w === f.d) {   // aiuola tonda: corona di palline, palla grande al centro, rose in mezzo
      for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; BOSSI.palle.push([f.x + Math.cos(a) * 2.95, y, f.z + Math.sin(a) * 2.95, 0.42]); }
      BOSSI.palle.push([f.x, y, f.z, 0.95]); BOSSI.palle.push([f.x, y + 1.62, f.z, 0.5]);
      for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.6; V13ROSE.push([f.x + Math.cos(a) * 1.85, f.z + Math.sin(a) * 1.85]); }
    } else {   // aiuola ovale: siepe bassa squadrata nel mezzo e due palle alle punte
      const c = Math.cos(f.rot), s = Math.sin(f.rot), pt = (lx, lz) => [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
      BOSSI.siepi.push([f.x, y, f.z, f.rot, 2.6, 0.7, 0.55]);
      for (const sg of [-1, 1]) { const [x, z] = pt(sg * 3.45, 0); BOSSI.palle.push([x, y, z, 0.55]); }
      for (const sg of [-1, 1]) { const [x, z] = pt(0, sg * 1.05); V13ROSE.push([x, z]); }
    }
  }
}
const V13ROSE = [];
function geoFoglie(forma, n, D = [1, 1, 1]) {   // tante foglie piccole sulla superficie di una sfera (o di un cubo) di lato 1
  const pos = [], uv = [], nor = [], idx = []; const v = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    let p, nn;
    if (forma === 'palla') { const z = rr(-0.75, 1), a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z); nn = new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a)); p = nn.clone().multiplyScalar(rr(0.9, 1.03)); }
    else { const f = Math.floor(rnd() * 5); const u = rr(-1, 1), w = rr(-1, 1); nn = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0)][f];
      p = f < 2 ? new THREE.Vector3(nn.x * D[0], (u * 0.5 + 0.5) * D[1], w * D[2]) : f < 4 ? new THREE.Vector3(u * D[0], (w * 0.5 + 0.5) * D[1], nn.z * D[2]) : new THREE.Vector3(u * D[0], D[1], w * D[2]); p.addScaledVector(nn, rr(-0.06, 0.03)); if (f < 4) p.y = Math.max(0.02, p.y); }
    // la foglia: un quadratino inclinato verso l'esterno, ruotato a caso
    nn.x += rr(-0.5, 0.5); nn.y += rr(-0.3, 0.6); nn.z += rr(-0.5, 0.5); nn.normalize();
    t1.crossVectors(nn, Math.abs(nn.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize(); t2.crossVectors(nn, t1);
    const ang = rnd() * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang), a1 = t1.clone().multiplyScalar(ca).addScaledVector(t2, sa), a2 = t1.clone().multiplyScalar(-sa).addScaledVector(t2, ca);
    const L = forma === 'palla' ? rr(0.13, 0.19) : rr(0.075, 0.105), cell = Math.floor(rnd() * 9), cu = (cell % 3) / 3, cv = Math.floor(cell / 3) / 3, b = pos.length / 3;
    for (const [sx, sy, uu, vv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
      v.copy(p).addScaledVector(a1, sx * L).addScaledVector(a2, sy * L); pos.push(v.x, v.y, v.z); nor.push(nn.x, nn.y, nn.z); uv.push(cu + (uu * 0.96 + 0.02) / 3, cv + (vv * 0.96 + 0.02) / 3);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function costruisciBossi() {
  const tex = new THREE.TextureLoader().load('risorse/foglie_bosso.webp', () => { sporco = true; }); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mF = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75, color: 0xffffff });
  const mN = new THREE.MeshStandardMaterial({ color: 0x1f3a18, roughness: 1 });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const metti = (geo, mat, lista, scala) => { const im = new THREE.InstancedMesh(geo, mat, lista.length); lista.forEach((e, i) => { const [x, y, z, rot, sx, sy, sz] = scala(e); q.setFromAxisAngle(up, rot); m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)); im.setMatrixAt(i, m4); }); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.nonFondere = true; scene.add(im); };
  if (BOSSI.palle.length) {
    const sc = ([x, y, z, r]) => [x, y + r * 0.9, z, rnd() * 6, r, r * 0.95, r];
    metti(geoFoglie('palla', mobile ? 520 : 800), mF, BOSSI.palle, sc);
    metti(new THREE.SphereGeometry(0.9, 14, 10), mN, BOSSI.palle, sc);
  }
  if (BOSSI.siepi.length) {
    const sc = ([x, y, z, rot]) => [x, y, z, rot, 1, 1, 1], D = [2.6, 0.7, 0.55];   // tutte uguali: le costruisco già della misura giusta (foglie non stirate)
    metti(geoFoglie('siepe', mobile ? 1500 : 2400, D), mF, BOSSI.siepi, sc);
    metti(new THREE.BoxGeometry(D[0] * 1.9, D[1] * 0.95, D[2] * 1.9).translate(0, D[1] * 0.475, 0), mN, BOSSI.siepi, sc);
  }
  for (const [x, z] of V13ROSE) pezzo('rosa', x, z, { h: 1.0, rot: rnd() * 6, dist: 90 });
}

// v15 · ENTRARE NEI MUSEI (scelta A di Luca): vicino alla porta compare «Entra»; si fanno due passi dentro l'atrio,
// lo schermo sfuma, suona il campanello dell'ascensore e si apre il museo (che parte dall'ascensore). Le cartelle sono
// le ultime versioni pubblicate in tuttof1/musei: per aggiornare un museo basta cambiare qui il numero.
const MUSEI_LINK = {
  ferrari: 'ferrari-v4', mercedes: 'mercedes-v4', mclaren: 'mclaren-v4', williams: 'williams-v6', lotus: 'lotus-v3',
  redbull: 'redbull-v4', renault: 'renault-v3', brabham: 'brabham-v3', tyrrell: 'tyrrell-v4', brawn: 'brawn-v2',
  benetton: 'benetton-v8', pionieri: 'pionieri-v4', caschi: 'caschi-v7', vincitori: 'vincitrici-v5', alfaromeo: 'alfaromeo-v2', muro: 'maivincitrici-v3',   // v18: i musei con le vetture nuove
  cinema: 'cinema-v2', giochi: 'giochi-v1', poster: 'poster-v1', infopoint: 'infopoint-v2', gomme: 'gomme-v2', biblioteca: 'biblioteca-v2',   // v22: Tyrrell con 11 vetture, gli interni di Gomme e Biblioteca · v23: cinema-v2 con i video veri · v24: luce giusta in Gomme, Biblioteca e info point
  edicola: '../album-v2/',   // v16: all'edicola si apre l'album delle figurine
};
function aggiornaEntra(p) { const b = $('eEntra'); b.hidden = !(p && MUSEI_LINK[p.id]); }
function dingAscensore() {
  if (!AUDIO.on || !AUDIO.ctx) return; const C = AUDIO.ctx, t0 = C.currentTime + 0.9;
  for (const [dt, f] of [[0, 784], [0.32, 659]]) { const o = C.createOscillator(), g = C.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t0 + dt); g.gain.linearRampToValueAtTime(0.18, t0 + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 1.4); o.connect(g).connect(AUDIO.out); o.start(t0 + dt); o.stop(t0 + dt + 1.5); }
}
function entraMuseo(p) {
  const dove = MUSEI_LINK[p && p.id]; if (!dove || stato !== 'libero') return;
  stato = 'entra'; mostraEtichetta(null); joy.x = joy.y = 0;
  const x0 = pos.x, z0 = pos.z; ENTRATA = { x: x0, z: z0, yaw: yaw };   // v17: per tornare fuori dalla porta
  const dx = p.x - x0, dz = p.z - z0, L = Math.hypot(dx, dz) || 1;
  const xa = p.x + dx / L * 3, za = p.z + dz / L * 3;   // due passi oltre la soglia, dentro l'atrio
  yawT = yaw = Math.atan2(-dx, -dz); pitchT = 0;
  $('pTesto').textContent = p.id === 'edicola' ? 'Edicola · si apre l\'album delle figurine…' : p.nome + ' · ascensore in arrivo…'; $('passaggio').classList.add('vis'); dingAscensore();
  const t0 = performance.now();
  (function passo() {
    const u = Math.min(1, (performance.now() - t0) / 1500), e = u * u * (3 - 2 * u);
    pos.x = x0 + (xa - x0) * e; pos.z = z0 + (za - z0) * e; sporco = true;
    if (u < 1) requestAnimationFrame(passo); else setTimeout(() => { location.href = dove.startsWith('../') ? dove : '../../musei/' + dove + '/'; }, 700);
  })();
}
$('eEntra').onclick = (ev) => { ev.stopPropagation(); entraMuseo(portaVicina); };
$('eGuarda').onclick = (ev) => { ev.stopPropagation(); apriVoce(); };   // v23: il video in programma al cinema
$('eGuarda').addEventListener('pointerdown', ev => ev.stopPropagation());
$('eEntra').addEventListener('pointerdown', ev => ev.stopPropagation());
addEventListener('keydown', ev => { if ((ev.key === 'Enter' || ev.key === 'e' && false) && portaVicina && MUSEI_LINK[portaVicina.id]) entraMuseo(portaVicina); });
// tornando indietro dal museo col tasto «indietro» del telefono la pagina può essere ripresa dalla cache: rimettila a posto
let ENTRATA = null;
function tornaFuori() {   // v17: si riparte liberi, un passo fuori dalla porta, girati verso la piazza
  $('passaggio').classList.remove('vis'); joy.x = joy.y = 0; joy.id = null;
  if (ENTRATA) { pos.x = ENTRATA.x; pos.z = ENTRATA.z; pos.y = OCCHI + suolo(pos.x, pos.z); yaw = yawT = ENTRATA.yaw + Math.PI; pitch = pitchT = 0; ENTRATA = null; seguiOmbra && seguiOmbra(); }
  if (stato === 'entra') stato = 'libero'; sporco = true;
}
addEventListener('pageshow', ev => { if (ev.persisted || stato === 'entra') tornaFuori(); });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && stato === 'entra') setTimeout(() => { if (stato === 'entra') tornaFuori(); }, 400); });

// v16 · MUSEO ALFA ROMEO: la facciata vera la fa la chat dei musei (musei/alfaromeo-esterno-v1, .glb cifrato con la chiave
// dell'archivio). Se il telefono ha la chiave (la ricorda l'archivio o arriva dal QR) la piazza la decifra e la mostra;
// altrimenti resta una facciata semplice disegnata qui, crema e rosso, con la scritta.
const ALFA_DIR = '../../musei/alfaromeo-esterno-v1/';
function hashArchivio() {
  const m = location.hash.match(/staticrypt_pwd=([0-9a-f]{64})/); if (m) return m[1];
  try { return localStorage.getItem('staticrypt_passphrase'); } catch (e) { return null; }
}
async function decifraMusei(buf, h) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('tuttof1-musei:' + h));
  const k = await crypto.subtle.importKey('raw', d, 'AES-GCM', false, ['decrypt']);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(buf, 0, 12) }, k, new Uint8Array(buf, 12));
}
MUSEI.alfaromeo = function (g, l) {
  l.ostacolo = { cz: -9.7, hw: 15.2, hd: 10.3 };
  ostBox(g, -10, 0.75, 4.6, 0.4); ostBox(g, 10, 0.75, 4.6, 0.4); ostBox(g, -3.55, 1.42, 0.45, 0.42); ostBox(g, 3.55, 1.42, 0.45, 0.42);
  // facciata semplice (resta se la chiave manca), fuori dal gruppo statico così si può togliere
  const fb = new THREE.Group(); fb.position.copy(g.position); fb.rotation.copy(g.rotation); fb.scale.copy(g.scale); scene.add(fb);
  const crema = M({ map: ripeti(T.calcare, 1, 1), color: 0xf1e6cf, roughness: 0.8 }); crema.userData.tile = 3;
  const rosso = M({ color: 0xa3141c, roughness: 0.5 });
  box(30, 7.75, 20, crema, fb, 0, 3.875, -10); box(10, 9.8, 1.2, crema, fb, 0, 4.9, 0);
  box(30.2, 0.7, 0.3, rosso, fb, 0, 6.6, 0.05); box(6, 5.2, 0.6, rosso, fb, 0, 2.6, 0.9);
  vetrata(fb, 3.6, 4.0, 0, 0.2, 1.22, 1.8, MAT.vetro, MAT.telaio);
  for (const s of [-1, 1]) vetrata(fb, 8.4, 4.4, s * 10, 0.8, 0.02, 2.1, MAT.vetroScuro, MAT.telaio);
  insegna(fb, 'MUSEO ALFA ROMEO', 9.2, 1.1, 0, 7.9, 0.64, { colore: '#8e1219', font: '700 #px "Barlow Condensed"', spaz: 6, spenta: true });
  const h = hashArchivio(); if (!h) return;
  (async () => {
    try {
      const r = await fetch(ALFA_DIR + 'facciata.cif'); if (!r.ok) return;
      const dati = await decifraMusei(await r.arrayBuffer(), h);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const gl = await new Promise((ok, ko) => loader.parse(dati, '', ok, ko));
      const fac = new THREE.Group(); fac.position.copy(fb.position); fac.rotation.copy(fb.rotation); fac.scale.copy(fb.scale);
      gl.scene.traverse(o => {
        if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
        const m = o.material, n = (m && m.name) || '';
        if (n === 'facciata') { m.userData.eiGiorno = 0.3; m.userData.eiNotte = 2.0; LETTERE_MAT.push(m); }
        else if (n === 'luce' || n === 'insegna') { m.userData.eiGiorno = n === 'luce' ? 0.2 : 0.4; m.userData.eiNotte = n === 'luce' ? 3.0 : 1.6; LETTERE_MAT.push(m); }
      });
      fac.add(gl.scene); scene.add(fac); scene.remove(fb); sporco = true;
    } catch (e) { console.warn('facciata Alfa Romeo: resta quella semplice', e); }
  })();
};

// v17 · ZOOM: fermi, si allargano due dita sullo schermo (o si gira la rotella del mouse) per guardare lontano.
// Appena si cammina la vista torna normale.
const ZOOM = { k: 1, t: 1, d0: 0 };
function distDita() { const v = [...dita.values()]; return v.length >= 2 ? Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) : 0; }
canvas.addEventListener('pointerdown', () => { ZOOM.d0 = dita.size >= 2 ? distDita() : 0; });
canvas.addEventListener('pointermove', () => {
  if (dita.size < 2 || stato !== 'libero') return;
  const d = distDita(); if (ZOOM.d0 > 20 && d > 20) ZOOM.t = clamp(ZOOM.t * d / ZOOM.d0, 1, 5); ZOOM.d0 = d;
});
const fineZoom = () => { ZOOM.d0 = dita.size >= 2 ? distDita() : 0; };
canvas.addEventListener('pointerup', fineZoom); canvas.addEventListener('pointercancel', fineZoom);
canvas.addEventListener('wheel', e => { if (stato !== 'libero') return; e.preventDefault(); ZOOM.t = clamp(ZOOM.t * Math.exp(-e.deltaY * 0.0015), 1, 5); }, { passive: false });
(function cicloZoom() {
  requestAnimationFrame(cicloZoom);
  if (Math.abs(vel.x) > 0.05 || Math.abs(vel.y) > 0.05 || stato !== 'libero') ZOOM.t = 1;   // si cammina: vista normale
  const k = ZOOM.k + (ZOOM.t - ZOOM.k) * 0.18; if (Math.abs(k - ZOOM.k) < 1e-4 && ZOOM.k === ZOOM.t) return;
  ZOOM.k = Math.abs(k - ZOOM.t) < 1e-3 ? ZOOM.t : k;
  const base = innerWidth < innerHeight ? 68 : 60; camera.fov = base / ZOOM.k; camera.updateProjectionMatrix(); sporco = true;
})();

// v17 · LUCI agli ingressi rimasti al buio la sera (McLaren, ruota, muro delle squadre, pontile): due lanterne basse e luce calda a terra
function luciIngressiV17() {
  for (const id of ['mclaren', 'ruota', 'muro', 'pontile']) {
    const p = PORTE.find(q => q.id === id); if (!p) continue;
    const g = new THREE.Group(); g.position.set(p.x, suolo(p.x, p.z), p.z);
    const ang = Math.atan2(-p.x, -p.z); g.rotation.y = ang; scene.add(g);
    for (const lato of [-1, 1]) { const x = lato * 3.2; cil(0.07, 0.09, 1.1, MAT.ghisa, g, x, 0.55, 0, 8); mesh(new THREE.SphereGeometry(0.2, 12, 8), MAT.lanterna, g, x, 1.25, 0, 0, false); }
    pozza(g, 10, 10, 0, 0.08, 0, 0xffd8a0, 0.85, null, 'tonda');
  }
}

// v17 · PONTE DI PIETRA AD ARCO sul viale nord: schiena d'asino vera, arcata aperta sopra l'acqua, parapetti che seguono la curva,
// pilastrini con lanterne alle quattro estremità. Si cammina sopra (segue la curva).
function ponteArcoV17(x, z, rot, W, L) {
  const g = edificio(x, 0, rot); g.position.z = z;
  const pietra = MAT.pietraPonte, cop = MAT.grigioChiaro, H = 1.35, liv = LAGO.livello, fondo = LAGO.fondo;
  const Lg = L + 1.2, yS = zz => Math.sin(clamp((zz + Lg / 2) / Lg, 0, 1) * Math.PI) * H + 0.15;   // quota del piano dove si cammina
  // fronti (timpani) con l'arcata aperta
  const ra = Math.max(1.2, Math.min(L / 2 - 1.3, H + 0.15 - liv - 0.55));
  for (const lato of [-1, 1]) {
    const s = new THREE.Shape(); s.moveTo(-L / 2 - 0.6, fondo - 0.3); s.lineTo(L / 2 + 0.6, fondo - 0.3); s.lineTo(L / 2 + 0.6, 0.12);
    for (let i = 24; i >= 0; i--) { const zz = -L / 2 + i / 24 * L; s.lineTo(zz, yS(zz) + 0.02); }
    s.lineTo(-L / 2 - 0.6, 0.12); s.closePath();
    const h = new THREE.Path(); h.moveTo(ra, fondo); h.lineTo(ra, liv); h.absarc(0, liv, ra, 0, Math.PI, false); h.lineTo(-ra, fondo); h.closePath(); s.holes.push(h);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.55, bevelEnabled: false, curveSegments: 20 }); geo.translate(0, 0, -0.275); geo.rotateY(Math.PI / 2);
    const m = mesh(geo, pietra, g, lato * (W / 2 - 0.27), 0, 0); m.castShadow = true;
    // ghiera dell'arco: conci più chiari in rilievo
    const gh = new THREE.Shape(); gh.absarc(0, liv, ra + 0.45, 0, Math.PI, false); gh.lineTo(-ra, liv); gh.absarc(0, liv, ra, Math.PI, 0, true); gh.closePath();
    const gg = new THREE.ExtrudeGeometry(gh, { depth: 0.08, bevelEnabled: false, curveSegments: 20 }); gg.translate(0, 0, -0.04); gg.rotateY(Math.PI / 2);
    mesh(gg, cop, g, lato * (W / 2 + 0.03), 0, 0);
  }
  // intradosso della volta (si vede guardando sotto l'arco)
  const vol = new THREE.Mesh(new THREE.CylinderGeometry(ra, ra, W - 1.0, 20, 1, true, -Math.PI / 2, Math.PI), pietra); vol.material = pietra.clone(); vol.material.side = THREE.DoubleSide; vol.rotation.z = Math.PI / 2; vol.position.set(0, liv, 0); g.add(vol);
  // piano curvo in lastre di pietra
  const N = 18;
  for (let i = 0; i < N; i++) {
    const z0 = -L / 2 - 0.6 + i / N * (L + 1.2), z1 = -L / 2 - 0.6 + (i + 1) / N * (L + 1.2), y0 = yS(z0), y1 = yS(z1), l = Math.hypot(z1 - z0, y1 - y0);
    const d = box(W - 0.9, 0.3, l + 0.04, MAT.cubetti || pietra, g, 0, (y0 + y1) / 2 - 0.15, (z0 + z1) / 2); d.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
    for (const lato of [-1, 1]) {   // parapetto pieno che segue la curva, con copertina
      const p = box(0.45, 0.95, l + 0.04, pietra, g, lato * (W / 2 - 0.22), (y0 + y1) / 2 + 0.45, (z0 + z1) / 2); p.rotation.x = d.rotation.x;
      const c = box(0.6, 0.12, l + 0.06, cop, g, lato * (W / 2 - 0.22), (y0 + y1) / 2 + 0.98, (z0 + z1) / 2); c.rotation.x = d.rotation.x;
    }
  }
  // pilastrini con lanterna alle estremità
  for (const lato of [-1, 1]) for (const k of [-1, 1]) {
    const zz = k * (L / 2 + 0.9);
    box(0.8, 1.5, 0.8, pietra, g, lato * (W / 2 - 0.22), 0.75, zz); box(0.95, 0.15, 0.95, cop, g, lato * (W / 2 - 0.22), 1.55, zz);
    cil(0.05, 0.07, 0.9, MAT.ghisa, g, lato * (W / 2 - 0.22), 2.05, zz, 8);
    const lu = mesh(new THREE.SphereGeometry(0.2, 12, 8), MAT.lanterna, g, lato * (W / 2 - 0.22), 2.6, zz, 0, false); lu.castShadow = false;
  }
  PONTI.push({ x, z, rot, L: L + 1.2, W: W - 0.9, H, gobba: true });
  for (const lato of [-1, 1]) ostBox(g, lato * (W / 2 - 0.22), 0, 0.25, (L + 2.6) / 2);
}

// v19 · INFO POINT (v20: travi in legno che si incrociano con l'acciaio nero, soffitto e parete di fondo in legno: moderno ma caldo)
// v19 · INFO POINT (dalla tavola ChatGPT di Luca, 22/12/2026): padiglione 10 × 7 m in vetro e grafite, alto 4,5 m,
// di fronte all'edicola dall'altra parte del viale d'arrivo, con l'ingresso verso la fontana.
// Fuori: insegna «INFO POINT · TUTTO F1» con il filo rosso, striscia LED che scorre, schermo con il conto alla rovescia
// alla prima gara del 2027, totem con la mappa della piazza. Dentro (visto dalle vetrate): bancone curvo, 4 totem,
// schermo grande. L'interno vero (da visitare) lo costruisce un'altra chat: cartella musei/infopoint-v1.
// Prima gara 2027: Gran Premio del Bahrain, Sakhir, domenica 14 marzo, partenza 18:00 locali = 16:00 in Italia
// (calendario F1/FIA pubblicato il 16/09/2026, orari di partenza confermati dalla FIA).
const INFO = { ticker: null, conto: null, ultimoS: -1, x: 13.1, z: 10.0 };
const PRIMO_GP_2027 = Date.UTC(2027, 2, 14, 15, 0, 0);
function disegnaConto(gg, W, H) {
  gg.fillStyle = '#0b1530'; gg.fillRect(0, 0, W, H);
  const gr = gg.createLinearGradient(0, H * 0.7, W, H); gr.addColorStop(0, 'rgba(200,20,30,0)'); gr.addColorStop(0.6, 'rgba(230,30,40,0.9)'); gr.addColorStop(1, 'rgba(255,90,90,1)');
  gg.strokeStyle = gr; gg.lineWidth = H * 0.025; for (let k = 0; k < 3; k++) { gg.beginPath(); gg.moveTo(W * 0.05, H * (0.97 - k * 0.03)); gg.quadraticCurveTo(W * 0.55, H * (0.72 - k * 0.03), W * 1.02, H * (0.78 - k * 0.05)); gg.stroke(); }
  gg.fillStyle = '#ffffff'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
  gg.font = `700 ${H * 0.11}px "Barlow Condensed"`; gg.fillText('PROSSIMO GRAN PREMIO', W / 2, H * 0.12);
  gg.fillStyle = '#ff5a5a'; gg.font = `700 ${H * 0.085}px "Barlow Condensed"`; gg.fillText('BAHRAIN · SAKHIR · 14 MARZO 2027 · ORE 16:00', W / 2, H * 0.25);
  let d = Math.max(0, Math.floor((PRIMO_GP_2027 - Date.now()) / 1000)); gg.fillStyle = '#ffffff';
  if (d > 0) {
    const v = [Math.floor(d / 86400), Math.floor(d % 86400 / 3600), Math.floor(d % 3600 / 60), d % 60];
    gg.font = `700 ${H * 0.27}px "Barlow Condensed"`; gg.fillText(v.map((n, i) => i ? String(n).padStart(2, '0') : String(n)).join(' : '), W / 2, H * 0.49);
    gg.font = `600 ${H * 0.07}px "Barlow Condensed"`; ['GIORNI', 'ORE', 'MIN', 'SEC'].forEach((t, i) => gg.fillText(t, W * (0.2 + i * 0.2), H * 0.66));
  } else { gg.font = `700 ${H * 0.16}px "Barlow Condensed"`; gg.fillText('STAGIONE 2027 IN CORSO', W / 2, H * 0.5); }
}
function costruisciInfopoint() {
  const ix = INFO.x, iz = INFO.z, g = edificio(ix, iz, Math.atan2(-ix, -iz));   // +z locale = verso la fontana
  const W = 10, D = 7, HV = 3.3, y0 = 0.15;
  const grafite = M({ color: 0x2b2e33, roughness: 0.45, metalness: 0.55 }), grafiteS = M({ color: 0x1c1e22, roughness: 0.5, metalness: 0.4 });
  const rosso = new THREE.MeshStandardMaterial({ color: 0xd8141c, emissive: 0xff2020, emissiveIntensity: 0.9, roughness: 0.4 }); rosso.userData.eiGiorno = 0.9; VIVI.insegne.push(rosso);
  // basamento in pietra chiara e pavimento in resina
  const pietra = M({ map: ripeti(T.calcare, 1, 1), color: 0xeee8dc, roughness: 0.7 }); pietra.userData.tile = 2;
  box(W + 0.8, y0, D + 0.8, pietra, g, 0, y0 / 2, 0);
  interno(mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.2).rotateX(-Math.PI / 2), matInterno({ color: 0xece6dc, ei: 0.25 }), g, 0, y0 + 0.01, 0, 0, false));
  // montanti d'angolo e retro chiuso
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.26, HV + 1.05, 0.26, grafite, g, sx * (W / 2 - 0.13), y0 + (HV + 1.05) / 2, sz * (D / 2 - 0.13));
  box(W, HV, 0.25, grafite, g, 0, y0 + HV / 2, -D / 2 + 0.12);
  // vetrate: fronte (con le porte al centro) e fianchi
  vetrata(g, W - 0.3, HV, 0, y0, D / 2 - 0.05, 1.65);
  for (const lato of [-1, 1]) { const s = new THREE.Group(); s.position.set(lato * (W / 2 - 0.05), 0, 0); s.rotation.y = lato * Math.PI / 2; g.add(s); vetrata(s, D - 0.3, HV, 0, y0, 0, 1.75); }
  for (const sx of [-0.62, 0.62]) box(0.05, 2.2, 0.05, MAT.acciaio, g, sx, y0 + 1.15, D / 2 + 0.06);   // maniglie delle porte
  // fascia alta, tetto sottile a sbalzo
  const yF = y0 + HV;
  box(W, 1.05, D, grafiteS, g, 0, yF + 0.525, 0);
  box(W + 1.4, 0.28, D + 1.2, grafite, g, 0, yF + 1.19, 0.15);
  box(W + 1.42, 0.05, 0.05, rosso, g, 0, yF + 1.04, D / 2 + 0.76);
  insegna(g, 'INFO POINT · TUTTO F1', 7.6, 0.56, 0, yF + 0.72, D / 2 + 0.02, { colore: '#ffffff', luce: 0xffffff, eiGiorno: 0.85, spaz: 4, senzaAlone: true });
  box(W - 0.4, 0.05, 0.03, rosso, g, 0, yF + 0.4, D / 2 + 0.02);
  // striscia LED che scorre (testi veri: cosa trovi all'info point e la prima gara 2027)
  const msg = '   BENVENUTI ALL\'INFO POINT   ·   RISULTATI E CLASSIFICHE   ·   CALENDARIO 2027 CON GLI ORARI ITALIANI   ·   METEO IN PISTA   ·   BIGLIETTI ED EVENTI   ·   STAGIONE 2027: 24 GRAN PREMI E 10 SPRINT   ·   SI PARTE DAL BAHRAIN IL 14 MARZO   ·';
  const tt = tela(4096, 128, (gg, Wc, Hc) => { gg.fillStyle = '#07090c'; gg.fillRect(0, 0, Wc, Hc); gg.fillStyle = '#ffd24a'; gg.font = `600 ${Hc * 0.62}px "Barlow Condensed"`; gg.textBaseline = 'middle'; gg.fillText(msg, 0, Hc * 0.54); });
  tt.wrapS = THREE.RepeatWrapping; tt.repeat.set(0.55, 1);
  const mt = new THREE.MeshStandardMaterial({ map: tt, emissiveMap: tt, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.5 }); mt.userData.eiGiorno = 1.0; VIVI.insegne.push(mt);
  INFO.ticker = tt; mesh(new THREE.PlaneGeometry(W - 0.6, 0.3), mt, g, 0, yF + 0.2, D / 2 + 0.03, 0, false).castShadow = false;
  // v20 · LEGNO: sotto il tetto a sbalzo doghe di legno; travi lamellari che corrono da dietro fino alla punta della pensilina,
  // incrociate da due travi d'acciaio nero; parete di fondo rivestita in listelli di legno
  const legno = M({ color: 0xc08a55, map: ripeti(T.legnoP, 1, 1), roughness: 0.65 }), legnoI = matInterno({ color: 0xc08a55, map: ripeti(T.legnoP, 1, 1), ei: 0.22 });
  const legnoS = M({ color: 0xd09a62, map: ripeti(T.legnoP, 1, 1), roughness: 0.65, emissive: 0x5a3818, emissiveIntensity: 0.35 });   // sotto la pensilina, in ombra: un filo di luce propria
  const sot = mesh(new THREE.PlaneGeometry(W + 1.4, D + 1.2).rotateX(Math.PI / 2), legnoS, g, 0, yF + 1.045, 0.15, 0, false); sot.castShadow = false;
  for (let i = 0; i < 6; i++) { const x = -W / 2 + 0.55 + i * (W - 1.1) / 5; interno(box(0.2, 0.32, D - 0.5, legnoI, g, x, yF - 0.18, 0, 0, false)); }
  // fuori: travi di legno che sbucano sotto la pensilina ai lati e sul retro (davanti resta libera l'insegna)
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) box(0.75, 0.26, 0.18, legnoS, g, sx * (W / 2 + 0.33), yF + 0.92, -D / 2 + 0.9 + i * (D - 1.2) / 3);
  for (let i = 0; i < 6; i++) box(0.18, 0.26, 0.5, legnoS, g, -W / 2 + 0.55 + i * (W - 1.1) / 5, yF + 0.92, -D / 2 - 0.25);
  const acc = M({ color: 0x15171a, roughness: 0.35, metalness: 0.8 });
  for (const z of [-1.2, 1.4]) interno(box(W - 0.4, 0.26, 0.16, acc, g, 0, yF - 0.36, z, 0, false));
  for (let i = 0; i < 16; i++) interno(box(0.09, HV - 0.3, 0.06, legnoI, g, -W / 2 + 0.45 + i * 0.6, y0 + (HV - 0.3) / 2, -D / 2 + 0.29, 0, false));
  // schermo del conto alla rovescia (dietro il vetro, a destra dell'ingresso)
  const tc = tela(1024, 640, disegnaConto); INFO.conto = tc;
  const mc = new THREE.MeshStandardMaterial({ map: tc, emissiveMap: tc, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.35 }); mc.userData.eiGiorno = 1.0; VIVI.insegne.push(mc);
  box(2.95, 1.9, 0.1, grafiteS, g, 3.15, y0 + 1.75, D / 2 - 0.3, 0, false);
  mesh(new THREE.PlaneGeometry(2.8, 1.75), mc, g, 3.15, y0 + 1.75, D / 2 - 0.24, 0, false).castShadow = false;
  // DENTRO: soffitto luminoso, bancone curvo bianco con fascia rossa, 4 totem, schermo grande sul fondo, mappa a parete
  interno(mesh(new THREE.PlaneGeometry(W - 0.4, D - 0.4).rotateX(Math.PI / 2), matInterno({ color: 0xfff6ea, ei: 0.9 }), g, 0, yF - 0.02, 0, 0, false));
  const banco = interno(mesh(new THREE.CylinderGeometry(2.6, 2.6, 1.05, 40, 1, true, -1.1, 2.2), matInterno({ color: 0xf6f4f0, ei: 0.35 }), g, 0, y0 + 0.52, -0.4, 0, false)); banco.material.side = THREE.DoubleSide;
  interno(mesh(new THREE.CylinderGeometry(2.62, 2.62, 0.07, 40, 1, true, -1.1, 2.2), rosso, g, 0, y0 + 0.86, -0.4, 0, false));
  const fondo = (gg, Wc, Hc) => {
    gg.fillStyle = '#0b1530'; gg.fillRect(0, 0, Wc, Hc); gg.fillStyle = '#d8141c'; gg.fillRect(0, Hc * 0.82, Wc, Hc * 0.04);
    gg.fillStyle = '#ffffff'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
    gg.font = `700 ${Hc * 0.16}px "Barlow Condensed"`; gg.fillText('INFO POINT · TUTTO F1', Wc / 2, Hc * 0.24);
    gg.font = `600 ${Hc * 0.09}px "Barlow Condensed"`; gg.fillText('Risultati · Calendario · Meteo · Biglietti ed eventi', Wc / 2, Hc * 0.48);
    gg.fillStyle = '#9fb4d8'; gg.font = `600 ${Hc * 0.075}px "Barlow Condensed"`; gg.fillText('Stagione 2027: 24 Gran Premi e 10 Sprint', Wc / 2, Hc * 0.66);
  };
  box(4.4, 2.0, 0.08, grafiteS, g, -1.2, y0 + 2.25, -D / 2 + 0.3, 0, false);
  interno(mesh(new THREE.PlaneGeometry(4.25, 1.88), matInterno({ map: tela(1024, 448, fondo), ei: 1.1 }), g, -1.2, y0 + 2.25, -D / 2 + 0.35, 0, false));
  const nomi = ['Risultati e classifiche', 'Calendario e orari', 'Meteo in pista', 'Biglietti ed eventi'];
  nomi.forEach((t, i) => {
    const x = -3.3 + i * 1.6, z = -D / 2 + 1.5;
    box(0.5, 1.0, 0.3, grafiteS, g, x, y0 + 0.5, z, 0, false);
    const sch = interno(mesh(new THREE.PlaneGeometry(0.62, 0.46), matInterno({ map: tela(256, 190, (gg, Wc, Hc) => { gg.fillStyle = '#12306b'; gg.fillRect(0, 0, Wc, Hc); gg.fillStyle = '#d8141c'; gg.fillRect(0, Hc * 0.78, Wc, Hc * 0.06); gg.fillStyle = '#fff'; gg.textAlign = 'center'; gg.font = `700 ${Hc * 0.17}px "Barlow Condensed"`; const p = t.split(' '); gg.fillText(p.slice(0, Math.ceil(p.length / 2)).join(' '), Wc / 2, Hc * 0.36); gg.fillText(p.slice(Math.ceil(p.length / 2)).join(' '), Wc / 2, Hc * 0.58); }), ei: 1.0 }), g, x, y0 + 1.25, z + 0.12, 0, false));
    sch.rotation.x = -0.35;
  });
  // mappa luminosa sulla parete sinistra
  const mp = interno(mesh(new THREE.PlaneGeometry(3.2, 1.8), matInterno({ map: tela(640, 360, (gg, Wc, Hc) => { gg.fillStyle = '#e9e2cf'; gg.fillRect(0, 0, Wc, Hc); gg.strokeStyle = '#555'; gg.lineWidth = 6; for (const k of [0.42, 0.25]) { gg.beginPath(); gg.ellipse(Wc / 2, Hc / 2, Wc * k, Hc * k * 1.05, 0, 0, 7); gg.stroke(); } gg.fillStyle = '#4a7a35'; gg.beginPath(); gg.ellipse(Wc / 2, Hc / 2, Wc * 0.08, Hc * 0.1, 0, 0, 7); gg.fill(); gg.fillStyle = '#3a8fd0'; gg.beginPath(); gg.arc(Wc / 2, Hc / 2, Hc * 0.04, 0, 7); gg.fill(); gg.fillStyle = '#d8141c'; gg.beginPath(); gg.arc(Wc * 0.57, Hc * 0.58, Hc * 0.03, 0, 7); gg.fill(); gg.fillStyle = '#222'; gg.font = `700 ${Hc * 0.08}px "Barlow Condensed"`; gg.fillText('MAPPA DELLA PIAZZA', Wc * 0.03, Hc * 0.1); }), ei: 0.8 }), g, -W / 2 + 0.3, y0 + 2.0, -0.6, Math.PI / 2, false));
  // fuori: totem con la mappa a sinistra dell'ingresso, fioriere basse, luce calda a terra la sera
  box(0.16, 1.7, 0.12, grafite, g, -4.1, y0 + 0.85, D / 2 + 1.0);
  box(0.85, 1.35, 0.14, grafiteS, g, -4.1, y0 + 1.35, D / 2 + 1.0);
  const mapT = tela(256, 400, (gg, Wc, Hc) => { gg.fillStyle = '#e9e2cf'; gg.fillRect(0, 0, Wc, Hc); gg.fillStyle = '#1c1e22'; gg.fillRect(0, 0, Wc, Hc * 0.14); gg.fillStyle = '#fff'; gg.font = `700 ${Hc * 0.08}px "Barlow Condensed"`; gg.textAlign = 'center'; gg.fillText('MAPPA', Wc / 2, Hc * 0.1); gg.strokeStyle = '#666'; gg.lineWidth = 5; for (const k of [0.4, 0.24]) { gg.beginPath(); gg.ellipse(Wc / 2, Hc * 0.57, Wc * k, Hc * k * 0.75, 0, 0, 7); gg.stroke(); } gg.fillStyle = '#3a8fd0'; gg.beginPath(); gg.arc(Wc / 2, Hc * 0.57, 10, 0, 7); gg.fill(); gg.fillStyle = '#d8141c'; gg.beginPath(); gg.arc(Wc * 0.6, Hc * 0.64, 8, 0, 7); gg.fill(); });
  const mm = new THREE.MeshStandardMaterial({ map: mapT, emissiveMap: mapT, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.4 }); mm.userData.eiGiorno = 0.55; VIVI.insegne.push(mm);
  mesh(new THREE.PlaneGeometry(0.75, 1.2), mm, g, -4.1, y0 + 1.35, D / 2 + 1.08, 0, false).castShadow = false;
  const fiore = M({ color: 0xf7f5ee, roughness: 0.8, flatShading: true }), foglie = M({ color: 0x3f6b2e, roughness: 0.95, flatShading: true });
  for (const sx of [-1, 1]) {
    const fx = sx * 2.6 + (sx > 0 ? 1.5 : 0); box(1.8, 0.5, 0.6, pietra, g, fx, y0 + 0.25, D / 2 + 0.85);
    box(1.66, 0.14, 0.48, foglie, g, fx, y0 + 0.55, D / 2 + 0.85);
    for (let k = 0; k < 22; k++) mesh(new THREE.IcosahedronGeometry(0.07 + (k % 3) * 0.015, 1), k % 5 ? fiore : foglie, g, fx - 0.75 + (k % 11) * 0.15, y0 + 0.66 + (k % 2) * 0.04, D / 2 + 0.85 + (k < 11 ? -0.1 : 0.1), 0, false);
  }
  pozza(g, 13, 7, 0, 0.08, D / 2 + 2.5, 0xffd8a0, 0.9, null, 'tonda');
  OST.push({ tipo: 'box', x: ix, z: iz, hw: W / 2 + 0.4, hd: D / 2 + 0.4, rot: g.rotation.y });
  PORTE.push({ nome: 'Info point', sotto: 'Risultati, calendario, meteo, biglietti', x: ix + (-ix) / Math.hypot(ix, iz) * (D / 2 + 2.2), z: iz + (-iz) / Math.hypot(ix, iz) * (D / 2 + 2.2), y: 3.6, id: 'infopoint' });
}
// la striscia scorre e il conto alla rovescia si aggiorna ogni secondo (anche quando si sta fermi)
(function cicloInfo() {
  requestAnimationFrame(cicloInfo);
  if (!INFO.ticker) return;
  INFO.ticker.offset.x = (performance.now() / 1000 * 0.035) % 1; sporco = true;
  const s = Math.floor(Date.now() / 1000); if (s !== INFO.ultimoS) { INFO.ultimoS = s; const c = INFO.conto.image.getContext('2d'); disegnaConto(c, INFO.conto.image.width, INFO.conto.image.height); INFO.conto.needsUpdate = true; }
})();
