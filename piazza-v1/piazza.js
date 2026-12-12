// Tutto F1 · La piazza · v1
// three.js 0.170 · tutto costruito in codice (niente modelli esterni, tranne gli alberi EZ-Tree, MIT)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';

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
let pr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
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
function creaTrame() {
  const N = 256;
  // prato: verde vivo con chiazze
  T.prato = tex(pixel(N, N, (x, y) => { const n = tfbm(x / 16, y / 16, N / 16, 3, 4), m = hash(x, y, 9); const k = 0.72 + n * 0.36 + (m - 0.5) * 0.22, fil = hash(x, y >> 1, 10) > 0.8 ? 1.12 : 1; return [64 * k * fil + 10 * n, 112 * k * fil, 42 * k]; }), true, 1, 1);
  // asfalto
  T.asfalto = tex(pixel(N, N, (x, y) => { const n = tfbm(x / 20, y / 20, N / 20, 5, 3), m = hash(x, y, 4); const v = 58 + n * 22 + (m > 0.93 ? 30 : m < 0.05 ? -14 : 0); return [v, v, v + 3]; }));
  // pietra chiara a lastre (vialetti)
  T.pietra = tex(pixel(N, N, (x, y) => {
    const bw = 64, bh = 42, riga = Math.floor(y / bh), sx = x + (riga % 2) * 32, ix = Math.floor(sx / bw) % 4, ux = sx % bw, uy = y % bh;
    const giunto = ux < 2 || uy < 2;
    const tono = 0.93 + hash(ix, riga, 3) * 0.08, n = tfbm(x / 10, y / 10, N / 10, 8, 3);
    const v = giunto ? 128 : (178 + n * 34) * tono;
    return [v * 1.0, v * 0.96, v * 0.88];
  }));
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
}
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
function M(p) { const m = new THREE.MeshStandardMaterial(p); tuttiMat.push(m); return m; }
function creaMateriali() {
  MAT.prato = M({ map: ripeti(T.prato, 1, 1), roughness: 0.95 });
  T.macro = tex(pixel(128, 128, (x, y) => { const n = tfbm(x / 12, y / 12, 128 / 12, 91, 5); const v = 255 * n; return [v, v, v]; }), false);
  MAT.prato.onBeforeCompile = (sh) => {
    sh.uniforms.macro = { value: T.macro };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMondo = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vMondo; uniform sampler2D macro;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat mm = texture2D(macro, vMondo / 160.0).r * 0.65 + texture2D(macro, vMondo / 37.0).r * 0.35; diffuseColor.rgb *= mix(vec3(0.78, 0.8, 0.72), vec3(1.12, 1.1, 1.0), mm);');
  };
  MAT.asfalto = M({ map: ripeti(T.asfalto, 1, 1), roughness: 0.85 });
  MAT.pietra = M({ map: ripeti(T.pietra, 1, 1), roughness: 0.8 });
  MAT.cubetti = M({ map: ripeti(T.cubetti, 1, 1), roughness: 0.85 });
  MAT.bianco = M({ color: 0xf4f3ef, map: ripeti(T.intonaco, 2, 2), roughness: 0.75 });
  MAT.biancoLiscio = M({ color: 0xf6f6f4, roughness: 0.5 });
  MAT.grigioChiaro = M({ color: 0xd9d7d2, roughness: 0.6 });
  MAT.nero = M({ color: 0x1d1e20, roughness: 0.45, metalness: 0.3 });
  MAT.ghisa = M({ color: 0x1a1b1c, roughness: 0.5, metalness: 0.6 });
  MAT.telaio = M({ color: 0x2b2d30, roughness: 0.4, metalness: 0.7 });
  MAT.acciaio = M({ color: 0xd6dade, map: ripeti(T.acciaio, 1, 1), roughness: 0.28, metalness: 0.9 });
  MAT.vetro = new THREE.MeshStandardMaterial({ color: 0x9fb4c2, roughness: 0.05, metalness: 0.9, transparent: true, opacity: 0.32, depthWrite: false });
  MAT.vetroScuro = new THREE.MeshStandardMaterial({ color: 0x2a3540, roughness: 0.08, metalness: 0.9, transparent: true, opacity: 0.55, depthWrite: false });
  MAT.legnoPanca = M({ color: 0x9a6a3c, roughness: 0.7 });
  MAT.siepe = M({ color: 0x3f6b2e, roughness: 0.95 });
  MAT.cespuglio = M({ color: 0x4a7a35, roughness: 0.95, flatShading: true });
  MAT.ortensia = M({ color: 0xf6f6f2, roughness: 0.85, flatShading: true });
  MAT.fioriRossi = M({ color: 0xd52a2a, roughness: 0.85, flatShading: true });
  MAT.terra = M({ color: 0x5b4632, roughness: 1 });
  MAT.roccia = M({ color: 0x8d8a84, roughness: 0.9, flatShading: true });
  MAT.lanterna = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 });
  MAT.pietraPonte = M({ color: 0xd8d0c0, map: ripeti(T.calcare, 1, 1), roughness: 0.8 });
  MAT.legnoPonte = M({ color: 0xb08050, map: ripeti(T.legno, 1, 1), roughness: 0.75 });
  MAT.pedana = M({ color: 0xf3f3f1, roughness: 0.35 });
  MAT.cordoloR = M({ color: 0xd8141c, roughness: 0.6 });
  MAT.cordoloB = M({ color: 0xf2f2f0, roughness: 0.6 });
}


// ------------------------------------------------------------------ PIANTA (metri; x = est, z = sud, y = alto)
// L'arco d'ingresso è a sud (z positivo): entrando si guarda verso nord, verso la fontana.
const P = {
  ring: { A: 104, B: 86, W: 9 },          // anello esterno in asfalto (linea di mezzo, larghezza)
  fac: { A: 122, B: 104 },                // linea delle facciate dei musei
  anelloInt: { A: 54, B: 46, W: 5 },      // anello interno pedonale
  intFac: { A: 64, B: 56 },               // facciate degli edifici dell'anello interno
  centro: 22,                             // raggio della piazzetta centrale
  limite: { A: 158, B: 140 },             // fin dove si può camminare
};
const OCCHI = 1.65, VCAMMINA = 1.45, VCORSA = 4.6;   // 5,2 km/h a piedi; di corsa circa 16 km/h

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
const LOTTI = [
  { id: 'arco', nome: 'Ingresso «Tutto F1»', w: 30 },
  { id: 'ferrari', nome: 'Museo Ferrari', w: 44, spicchio: 'C', prof: 26 },
  { id: 'mercedes', nome: 'Museo Mercedes', w: 36, spicchio: 'C', prof: 24 },
  { id: 'mclaren', nome: 'Museo McLaren', w: 36, spicchio: 'C', prof: 22, arretra: 20 },
  { id: 'williams', nome: 'Museo Williams', w: 30, spicchio: 'C', prof: 24 },
  { id: 'lotus', nome: 'Museo Lotus', w: 30, spicchio: 'C', prof: 28 },
  { id: 'redbull', nome: 'Museo Red Bull', w: 36, spicchio: 'C', prof: 26 },
  { id: 'renault', nome: 'Museo Renault', w: 28, spicchio: 'C', prof: 20, arretra: 6 },
  { id: 'brabham', nome: 'Museo Brabham', w: 28, spicchio: 'C', prof: 26 },
  { id: 'tyrrell', nome: 'Museo Tyrrell', w: 20, spicchio: 'C', prof: 20 },
  { id: 'brawn', nome: 'Galleria Brawn GP', w: 20, spicchio: 'C', prof: 14 },
  { id: 'benetton', nome: 'Museo Benetton', w: 30, spicchio: 'C', prof: 20 },
  { id: 'pionieri', nome: 'Sala d\'onore dei pionieri', sotto: 'Vanwall · Cooper · BRM · Matra', w: 30, spicchio: 'P', prof: 20 },
  // squadre mai vincitrici di un GP (anni dalla Wikipedia inglese, «List of Formula One constructors»)
  { id: 'minardi', nome: 'Minardi', anni: '1985–2005', w: 16, spicchio: 'M', pannello: true },
  { id: 'arrows', nome: 'Arrows', anni: '1978–2002', w: 16, spicchio: 'M', pannello: true },
  { id: 'jaguar', nome: 'Jaguar', anni: '2000–2004', w: 16, spicchio: 'M', pannello: true },
  { id: 'toyota', nome: 'Toyota', anni: '2002–2009', w: 16, spicchio: 'M', pannello: true },
  { id: 'forceindia', nome: 'Force India', anni: '2008–2018', w: 16, spicchio: 'M', pannello: true },
  { id: 'haas', nome: 'Haas', anni: 'dal 2016', w: 16, spicchio: 'M', pannello: true },
  { id: 'vincitori', nome: 'Museo dei vincitori senza titolo', w: 26, spicchio: 'V', prof: 20 },
];
const SPICCHI = { C: 'Le scuderie campioni del mondo', P: 'I pionieri', M: 'Le squadre mai vincitrici', V: 'Le vincitrici senza titolo' };

function calcolaLotti() {
  const tab = tabellaArco(P.fac.A, P.fac.B, Math.PI / 2);
  const somma = LOTTI.reduce((s, l) => s + l.w, 0), gap = (tab.tot - somma) / LOTTI.length;
  let s = -LOTTI[0].w / 2;            // l'arco è centrato esattamente a sud
  for (const l of LOTTI) {
    const sc = s + l.w / 2, t = tab.t(sc), p = ell(P.fac.A, P.fac.B, t), n = normInt(P.fac.A, P.fac.B, t);
    const arr = l.arretra || 0;
    l.t = t; l.n = n;
    l.x = p.x - n.x * arr; l.z = p.y - n.y * arr;           // punto di mezzo della facciata
    l.rot = Math.atan2(n.x, n.y);                           // +z locale = verso il centro
    s += l.w + gap;
  }
}

// edifici dell'anello interno (angolo in gradi sull'ellisse; la biblioteca è di fronte al cinema)
const INTERNI = [
  { id: 'cinema', nome: 'Cinema', ang: 135, w: 26, prof: 18 },
  { id: 'biblioteca', nome: 'Biblioteca della F1', ang: 315, w: 38, prof: 22 },
  { id: 'giochi', nome: 'Sala giochi', ang: 28, w: 22, prof: 16 },
  { id: 'poster', nome: 'Negozio dei poster', ang: 62, w: 14, prof: 11 },
  { id: 'caschi', nome: 'Museo dei caschi', ang: 208, w: 22, prof: 18 },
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
// il ruscello: da uno stagno a ovest a uno a est, passando a nord della fontana
const RUSCELLO = [[-44, -12], [-36, -21], [-20, -30], [0, -32.5], [16, -29], [30, -22], [44, -12]];
const L_RUSC = 4.6;
// percorso secondario dalla piazzetta alla biblioteca (secondo ponte)
let VIALETTO_BIB = null;


// ------------------------------------------------------------------ geometrie di base
const statico = new THREE.Group(); statico.name = 'statico';   // tutto ciò che non si muove: alla fine si fonde per materiale
const vivo = new THREE.Group(); vivo.name = 'vivo';             // cose che cambiano (acqua, lanterne, nuvole)
const OST = [];     // ostacoli: { tipo:'box', x, z, hw, hd, rot } oppure { tipo:'cer', x, z, r }
const PORTE = [];   // { nome, sotto, x, z, y }  (punto davanti alla porta)
const PONTI = [];   // { x, z, rot, L, W, H }

function mesh(geo, mat, padre, x = 0, y = 0, z = 0, ry = 0, ombra = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry;
  m.castShadow = ombra; m.receiveShadow = true; (padre || statico).add(m); return m;
}
function box(w, h, d, mat, padre, x, y, z, ry = 0, ombra = true) { return mesh(new THREE.BoxGeometry(w, h, d), mat, padre, x, y, z, ry, ombra); }
function piano(w, h, mat, padre, x, y, z, rx = 0, ry = 0) { const m = mesh(new THREE.PlaneGeometry(w, h), mat, padre, x, y, z, 0, false); m.rotation.set(rx, ry, 0, 'YXZ'); return m; }
function cil(rt, rb, h, mat, padre, x, y, z, seg = 16) { return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, padre, x, y, z); }
// gruppo-edificio: le trame dei muri si calcolano nel suo spazio
function edificio(x, z, rot) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; g.userData.radice = true; statico.add(g); return g; }
function ostBox(g, lx, lz, hw, hd) {   // ostacolo rettangolare espresso nello spazio del gruppo g
  const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
  OST.push({ tipo: 'box', x: g.position.x + lx * c + lz * s, z: g.position.z - lx * s + lz * c, hw, hd, rot: g.rotation.y });
}
function aMondo(g, lx, lz) { const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y); return [g.position.x + lx * c + lz * s, g.position.z - lx * s + lz * c]; }

// nastro lungo una linea (punti 2D), con uv in metri
function nastro(punti, larg, y, mat, tile = 4, chiuso = false, ombra = false, off = 0) {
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
    const yy = typeof y === 'function' ? y(i) : y;
    pos.push(p[0] + nx * (off - larg / 2), yy, p[1] + nz * (off - larg / 2), p[0] + nx * (off + larg / 2), yy, p[1] + nz * (off + larg / 2));
    uv.push(s / tile, 0, s / tile, larg / tile);
  }
  const m = chiuso ? n : n - 1;
  for (let i = 0; i < m; i++) { const a = i * 2, b = ((i + 1) % n) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // le normali devono guardare in su
  const nn = g.attributes.normal; let su = 0; for (let i = 0; i < nn.count; i++) su += nn.getY(i);
  if (su < 0) { const ii = g.index.array; for (let i = 0; i < ii.length; i += 3) { const t = ii[i + 1]; ii[i + 1] = ii[i + 2]; ii[i + 2] = t; } g.computeVertexNormals(); }
  return mesh(g, mat, null, 0, 0, 0, 0, ombra);
}
function puntiEllisse(A, B, n = 360) { const r = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; r.push([A * Math.cos(t), B * Math.sin(t)]); } return r; }
function disco(r, y, mat, tile = 4, x = 0, z = 0, seg = 64) {
  const g = new THREE.CircleGeometry(r, seg); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + x) / tile, (p.getZ(i) + z) / tile);
  return mesh(g, mat, null, x, y, z, 0, false);
}
function rett(w, d, y, mat, tile, padre, lx, lz) {   // rettangolo a terra nello spazio di un gruppo
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tile, uv.getY(i) * d / tile);
  return mesh(g, mat, padre, lx, y, lz, 0, false);
}

// ------------------------------------------------------------------ terreno, anelli, viali
function costruisciTerreno() {
  // prato grande (arriva fino all'orizzonte, poi c'è la nebbia)
  const g = new THREE.PlaneGeometry(5000, 5000, 1, 1); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5000 / 6, uv.getY(i) * 5000 / 6);
  const prato = new THREE.Mesh(g, MAT.prato); prato.receiveShadow = true; scene.add(prato);

  const R = P.ring;
  // marciapiedi in pietra chiara ai due lati della pista
  nastro(puntiEllisse(R.A, R.B), 7, 0.02, MAT.pietra, 4, true, false, -(R.W / 2 + 1 + 3.5));   // fuori (verso i musei)
  nastro(puntiEllisse(R.A, R.B), 3.4, 0.02, MAT.pietra, 4, true, false, (R.W / 2 + 1 + 1.7));      // dentro
  // asfalto
  nastro(puntiEllisse(R.A, R.B), R.W, 0.03, MAT.asfalto, 8, true);
  // cordoli rossi e bianchi (trama a strisce)
  const strisce = tex(pixel(64, 8, (x) => (Math.floor(x / 32) % 2 ? [242, 242, 240] : [210, 22, 28])), true);
  const matCord = M({ map: strisce, roughness: 0.55 });
  for (const lato of [-1, 1]) nastro(puntiEllisse(R.A, R.B), 1.0, 0.07, matCord, 3, true, false, lato * (R.W / 2 + 0.5));
  // linee bianche a filo dei cordoli
  const matLinea = M({ color: 0xeeeeea, roughness: 0.6 });
  for (const lato of [-1, 1]) nastro(puntiEllisse(R.A, R.B), 0.18, 0.045, matLinea, 3, true, false, lato * (R.W / 2 - 0.25));

  // anello interno pedonale
  const I = P.anelloInt;
  nastro(puntiEllisse(I.A, I.B), I.W, 0.025, MAT.cubetti, 3, true);
  // bordure del vialetto interno
  for (const lato of [-1, 1]) nastro(puntiEllisse(I.A, I.B), 0.25, 0.06, MAT.grigioChiaro, 3, true, false, lato * (I.W / 2 + 0.12));

  // piazzetta centrale
  disco(P.centro, 0.035, MAT.pietra, 4);
  nastro(puntiEllisse(P.centro + 0.2, P.centro + 0.2, 96), 0.4, 0.06, MAT.grigioChiaro, 3, true);

  // viali radiali: dalla piazzetta al marciapiede della pista
  for (const a of VIALI) {
    const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t);
    // fin dove arriva: bordo interno della pista
    const re = 1 / Math.hypot(dx / (R.A - R.W / 2 - 1.2), dz / (R.B - R.W / 2 - 1.2));
    const pts = []; for (let r = P.centro - 1; r <= re; r += 2) pts.push([dx * r, dz * r]);
    nastro(pts, 7, 0.028, MAT.pietra, 4);
    for (const lato of [-1, 1]) nastro(pts, 0.25, 0.06, MAT.grigioChiaro, 3, false, false, lato * 3.62);
  }
  // il viale d'ingresso continua oltre la pista, sotto l'arco, fino all'uscita
  { const pts = []; for (let z = P.ring.B + R.W / 2 + 1; z <= 175; z += 2) pts.push([0, z]); nastro(pts, 9, 0.028, MAT.pietra, 4); for (const lato of [-1, 1]) nastro(pts, 0.25, 0.06, MAT.grigioChiaro, 3, false, false, lato * 4.62); }

  // vialetto secondario verso la biblioteca (attraversa il ruscello col secondo ponte)
  const bib = INTERNI.find(e => e.id === 'biblioteca');
  const a0 = [P.centro * 0.7, -P.centro * 0.7], a1 = [bib.x + bib.n.x * 2, bib.z + bib.n.y * 2];
  VIALETTO_BIB = [a0, a1];
  const pts = []; for (let k = 0; k <= 1.0001; k += 0.05) pts.push([lerp(a0[0], a1[0], k), lerp(a0[1], a1[1], k)]);
  nastro(pts, 3.4, 0.027, MAT.cubetti, 3);
}

// ------------------------------------------------------------------ ruscello, stagni, ponti
let matAcqua;
function curvaRuscello() { return new THREE.CatmullRomCurve3(RUSCELLO.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5); }
function costruisciRuscello() {
  matAcqua = new THREE.MeshStandardMaterial({ color: 0x2f6573, roughness: 0.08, metalness: 0.35, normalMap: T.acquaN, normalScale: new THREE.Vector2(0.5, 0.5) });
  T.acquaN.repeat.set(0.25, 0.25);
  const c = curvaRuscello(), pts = c.getSpacedPoints(120).map(v => [v.x, v.z]);
  nastro(pts, L_RUSC, 0.05, matAcqua, 6).castShadow = false;
  // sponde in pietra e sassi
  for (const lato of [-1, 1]) nastro(pts, 0.7, 0.14, MAT.cubetti, 2, false, false, lato * (L_RUSC / 2 + 0.3));
  // stagni alle due estremità
  for (const [x, z] of [RUSCELLO[0], RUSCELLO[RUSCELLO.length - 1]]) {
    disco(5.5, 0.052, matAcqua, 6, x, z, 48);
    nastro(puntiEllisse(5.8, 5.8, 48).map(([a, b]) => [a + x, b + z]), 0.8, 0.14, MAT.cubetti, 2, true);
    for (let i = 0; i < 14; i++) { const t = i / 14 * Math.PI * 2 + rr(-0.15, 0.15), r = 6.4 + rr(0, 0.8), s = rr(0.35, 0.8); const m = mesh(new THREE.DodecahedronGeometry(s, 0), MAT.roccia, null, x + Math.cos(t) * r, s * 0.45, z + Math.sin(t) * r); m.scale.y = 0.6; m.rotation.set(rnd() * 3, rnd() * 3, 0); }
    OST.push({ tipo: 'cer', x, z, r: 6.4 });
  }
  // sassi lungo il ruscello
  for (let i = 0; i < 60; i++) {
    const k = rnd(), p = c.getPointAt(k), tg = c.getTangentAt(k), lato = rnd() < 0.5 ? -1 : 1;
    const d = L_RUSC / 2 + 0.9 + rr(0, 0.6), s = rr(0.2, 0.55);
    const x = p.x - tg.z * d * lato, z = p.z + tg.x * d * lato;
    if (Math.abs(x) < 4 || Math.hypot(x - 26, z + 24) < 4) continue;   // non sui viali
    const m = mesh(new THREE.DodecahedronGeometry(s, 0), MAT.roccia, null, x, s * 0.4, z); m.scale.y = 0.6; m.rotation.set(rnd() * 3, rnd() * 3, 0);
  }
  // i due ponti: dove il viale nord e il vialetto della biblioteca incrociano il ruscello
  const incroci = [];
  // viale nord: x = 0
  for (let k = 0; k < 1; k += 0.001) { const a = c.getPointAt(k), b = c.getPointAt(Math.min(1, k + 0.001)); if ((a.x <= 0) !== (b.x <= 0)) incroci.push({ p: a, rot: 0 }); }
  // vialetto biblioteca
  { const [a0, a1] = VIALETTO_BIB, dx = a1[0] - a0[0], dz = a1[1] - a0[1], L = Math.hypot(dx, dz);
    for (let k = 0; k < 1; k += 0.001) { const a = c.getPointAt(k), b = c.getPointAt(Math.min(1, k + 0.001)), sa = ((a.x - a0[0]) * dz - (a.z - a0[1]) * dx), sb = ((b.x - a0[0]) * dz - (b.z - a0[1]) * dx); if ((sa <= 0) !== (sb <= 0)) { const t = ((a.x - a0[0]) * dx + (a.z - a0[1]) * dz) / (L * L); incroci.push({ p: new THREE.Vector3(a0[0] + dx * t, 0, a0[1] + dz * t), rot: Math.atan2(dx, dz) }); } } }
  incroci.forEach((inc, i) => ponte(inc.p.x, inc.p.z, inc.rot, i === 0 ? 6.4 : 3.6, i === 0 ? 'pietra' : 'legno'));
  // il ruscello è un ostacolo (tranne sui ponti): campionato in cerchi
  for (let k = 0; k <= 1; k += 0.004) { const p = c.getPointAt(k); OST.push({ tipo: 'cer', x: p.x, z: p.z, r: L_RUSC / 2 + 0.25, acqua: true }); }
}
function ponte(x, z, rot, W, tipo) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; g.userData.radice = true; statico.add(g);
  const L = 9, H = 0.75, N = 12;
  const matP = tipo === 'pietra' ? MAT.pietraPonte : MAT.legnoPonte;
  // impalcato ad arco: tante lastre
  for (let i = 0; i < N; i++) {
    const k0 = i / N, k1 = (i + 1) / N, z0 = -L / 2 + k0 * L, z1 = -L / 2 + k1 * L;
    const y0 = Math.sin(k0 * Math.PI) * H, y1 = Math.sin(k1 * Math.PI) * H, l = Math.hypot(z1 - z0, y1 - y0);
    const m = box(W, 0.28, l + 0.04, matP, g, 0, (y0 + y1) / 2 + 0.06, (z0 + z1) / 2); m.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
    // parapetti
    for (const lato of [-1, 1]) {
      if (tipo === 'pietra') { const p = box(0.35, 0.75, l + 0.04, matP, g, lato * (W / 2 - 0.17), (y0 + y1) / 2 + 0.5, (z0 + z1) / 2); p.rotation.x = m.rotation.x; }
      else { const p = box(0.1, 0.08, l + 0.04, MAT.ghisa, g, lato * (W / 2 - 0.08), (y0 + y1) / 2 + 1.05, (z0 + z1) / 2); p.rotation.x = m.rotation.x; if (i % 2 === 0) box(0.07, 1.0, 0.07, MAT.ghisa, g, lato * (W / 2 - 0.08), y0 + 0.55, z0); }
    }
  }
  if (tipo === 'pietra') { // arco sotto
    const a = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.35, 6, 20, Math.PI), matP); a.rotation.y = Math.PI / 2; a.position.set(0, -2.15, 0); a.scale.set(1, 1, 1); for (const lato of [-1, 1]) { const b = a.clone(); b.position.x = lato * (W / 2 - 0.3); g.add(b); }
  }
  PONTI.push({ x, z, rot, L, W, H });
}
// altezza del suolo dove si cammina (i ponti sono in salita)
function suolo(x, z) {
  for (const p of PONTI) {
    const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < p.W / 2 && Math.abs(lz) < p.L / 2) return Math.sin((lz / p.L + 0.5) * Math.PI) * p.H + 0.2;
  }
  return 0;
}
function suPonte(x, z) { for (const p of PONTI) { const c = Math.cos(p.rot), s = Math.sin(p.rot), dx = x - p.x, dz = z - p.z; if (Math.abs(dx * c - dz * s) < p.W / 2 - 0.3 && Math.abs(dx * s + dz * c) < p.L / 2 + 0.2) return true; } return false; }


// ------------------------------------------------------------------ aiuti per gli edifici
const VIVI = { insegne: [], interni: [], lanterne: [], giranti: [] };
function matInterno(p) {   // gli interni delle vetrine: sempre illuminati, di sera ancora di più
  const { ei, emissiveColor, ...resto } = p;
  const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.6 }, resto));
  if (!m.emissiveMap && m.map) m.emissiveMap = m.map;
  m.emissive = new THREE.Color(p.emissiveColor || 0xffffff); m.emissiveIntensity = ei ?? 0.42; m.userData.eiGiorno = m.emissiveIntensity;
  VIVI.interni.push(m); return m;
}
function interno(m) { m.castShadow = false; m.receiveShadow = false; return m; }
// lettere di un'insegna (piano trasparente)
function insegna(g, testo, w, h, x, y, z, o = {}) {
  const t = scritta(testo, Object.assign({ w: 2048, h: Math.round(2048 * h / w) || 256, size: Math.round(2048 * h / w * 0.78) }, o));
  const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.35, roughness: 0.4, metalness: o.metallo || 0 });
  if (o.luce) { m.emissiveMap = t; m.emissive = new THREE.Color(o.luce); m.emissiveIntensity = o.eiGiorno ?? 0.6; m.userData.eiGiorno = m.emissiveIntensity; VIVI.insegne.push(m); }
  const p = mesh(new THREE.PlaneGeometry(w, h), m, g, x, y, z, o.ry || 0, false);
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
  const mf = matInterno({ map: tela(1024, Math.round(1024 * h / w) || 256, (gg, W, H) => fondo(gg, W, H)) });
  interno(mesh(new THREE.PlaneGeometry(w, h), mf, g, x, y0 + h / 2, z - prof, 0, false));
  const ms = matInterno({ color: soffitto, ei: 0.85 });
  interno(mesh(new THREE.PlaneGeometry(w, prof).rotateX(Math.PI / 2), ms, g, x, y0 + h, zc, 0, false));
  const ml = matInterno({ color: lati, ei: 0.4 });
  for (const lato of [-1, 1]) interno(mesh(new THREE.PlaneGeometry(prof, h), ml, g, x + lato * w / 2, y0 + h / 2, zc, -lato * Math.PI / 2, false));
  // file di luci sul soffitto
  const ml2 = matInterno({ color: 0xffffff, ei: 1.4 });
  for (let i = 0; i < Math.floor(w / 3); i++) interno(mesh(new THREE.PlaneGeometry(1.4, 0.25).rotateX(Math.PI / 2), ml2, g, x - w / 2 + 1.5 + i * 3, y0 + h - 0.02, zc, 0, false));
  // vetture su pedane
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
    [[-9, 0xc4c8cc], [-3, 0x1b1d20], [3, 0xc4c8cc], [9, 0x9aa0a6]].forEach(([x, c], i) => { const v = vettura({ c1: c, c2: i % 2 ? 0x2ee6c0 : 0x1b1d20, c3: 0x1b1d20 }); v.position.set(x, 0.22, -4.2); v.rotation.y = Math.PI / 2 + (i % 2 ? -0.5 : 0.5); g.add(v); interno(cil(2.4, 2.5, 0.22, MAT.pedana, g, x, 0.11, -4.2, 32)); v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } }); });
    for (const lato of [-1, 1]) { box(6, 0.6, 1.2, MAT.siepe, g, lato * 12, 0.3, 1.8); }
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
    [[-12, papaya, papaya], [-6, 0xffffff, 0xd8141c], [6, papaya, 0x1b1b1b], [12, 0xffffff, 0xd8141c]].forEach(([x, c, c2], i) => { const v = vettura({ c1: c, c2, c3: c2, epoca: i === 0 ? 'anni60' : null }); v.position.set(x, 0.67, -3.6); v.rotation.y = Math.PI / 2 + (i % 2 ? -0.4 : 0.4); g.add(v); interno(cil(2.4, 2.5, 0.22, MAT.pedana, g, x, 0.56, -3.6, 32)); v.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } }); });
    // laghetto davanti, con passerella
    const lago = interno(mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), matAcqua, g, 0, 0.055, 9.5, 0, false)); lago.scale.set(28, 1, 11.5);
    const bordoL = mesh(new THREE.TorusGeometry(1, 0.03, 4, 64), MAT.pietra, g, 0, 0.06, 9.5, 0, false); bordoL.rotation.x = Math.PI / 2; bordoL.scale.set(28.3, 11.8, 6);
    box(4.2, 0.3, 20.5, MAT.pietra, g, 0, 0.3, 10.0);
    for (const lato of [-1, 1]) { const v = box(0.05, 1.0, 20.5, MAT.vetro, g, lato * 2.05, 0.95, 10.0, 0, false); v.castShadow = false; box(0.06, 0.06, 20.5, MAT.acciaio, g, lato * 2.05, 1.46, 10.0, 0, false); box(0.1, 0.05, 20.5, M({ color: 0xffffff, emissive: 0xfff0d8, emissiveIntensity: 0.5 }), g, lato * 1.9, 0.47, 10.0, 0, false); }
    l.ostacolo = { hw: a + 0.3, hd: b + 0.3, cz };
    l.lago = true;
  },
  // 5 · WILLIAMS: fabbrica inglese chiara, tetto a shed con lucernari, fascia blu, portone blu
  williams(g, l) {
    const w = l.w, h = 7.6, d = l.prof, blu = M({ color: 0x14275e, roughness: 0.5 });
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
function cipresso(g, x, z) { const c = mesh(new THREE.ConeGeometry(0.85, 7.5, 10), M({ color: 0x24452a, roughness: 0.95, flatShading: true }), g, x, 3.9, z); cil(0.12, 0.15, 0.6, MAT.terra, g, x, 0.3, z, 6); }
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
    quadro(g, w - 10, 1.1, 0, 10.1, 0.62, (gg, W, H) => { gg.fillStyle = '#efe7d4'; gg.fillRect(0, 0, W, H); gg.fillStyle = '#3b2a1c'; gg.textAlign = 'center'; gg.textBaseline = 'middle'; if ('letterSpacing' in gg) gg.letterSpacing = '6px'; adatta(gg, 'BIBLIOTECA DELLA F1', '600 #px "Source Serif 4"', W * 0.8, H * 0.7); gg.fillText('BIBLIOTECA DELLA F1', W / 2, H * 0.56); }, { px: 160 });
    // finestre alte e portone
    for (let i = 0; i < 6; i++) { const x = -13 + i * 5.2; if (Math.abs(x) < 3) continue; vetrata(g, 2.2, 5, x, 2.2, -5.02, 1.1, MAT.vetro, MAT.telaio, 3.4); }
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
    insegna(g, 'OGGI IN SALA · I VIDEO DI TUTTO F1', 13, 0.9, 0, 4.4, 3.12, { colore: '#fff4d6', font: '600 #px "Barlow Condensed"', spaz: 3, luce: 0xffe8b0, eiGiorno: 0.3 });
    for (let i = 0; i < 28; i++) { const lu = mesh(new THREE.SphereGeometry(0.07, 6, 4), MAT.lanterna, g, -6.75 + i * 0.5, 5.25, 3.12, 0, false); lu.castShadow = false; }
    // insegna verticale «CINEMA»
    box(1.8, 8.0, 0.5, bordeaux, g, 0, h + 1.2, 0.6);
    const lettere = 'CINEMA';
    for (let i = 0; i < 6; i++) insegna(g, lettere[i], 1.4, 1.2, 0, h + 4.6 - i * 1.25, 0.87, { colore: '#ffe9a8', font: '800 #px "Barlow"', luce: 0xffd070, eiGiorno: 0.5, w: 256, h: 220, size: 190 });
    // ingresso vetrato e locandine
    vetrata(g, 9, 3.4, 0, 0, -0.45, 1.5, MAT.vetro, M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 }));
    const titoli = [['I CAMPIONI', 'DEL MONDO'], ['LE GRANDI', 'RIMONTE'], ['LE PISTE', 'LEGGENDARIE'], ['I DUELLI', 'IN PISTA']];
    titoli.forEach((t, i) => { const x = [-10.2, -7.0, 7.0, 10.2][i]; box(2.4, 3.4, 0.2, M({ color: 0xc9a44a, roughness: 0.3, metalness: 0.9 }), g, x, 2.4, -0.25); quadro(g, 2.1, 3.1, x, 2.4, -0.14, (gg, W, H) => { const col = ['#d8141c', '#1f4fb5', '#149a48', '#1b1b1b'][i]; gg.fillStyle = col; gg.fillRect(0, 0, W, H); gg.fillStyle = '#fff'; gg.font = `700 ${W * 0.16}px "Barlow Condensed"`; gg.textAlign = 'center'; gg.fillText(t[0], W / 2, H * 0.4); gg.fillText(t[1], W / 2, H * 0.52); gg.font = `600 ${W * 0.08}px "Barlow"`; gg.fillText('TUTTO F1', W / 2, H * 0.88); }, { px: 384, interno: true, ei: 0.45 }); });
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
  lungoEll(R.A, R.B, R.W / 2 + 1 + 6.6, 21, (x, z) => { if (Math.abs(x) > 6 || z < 0) LAMPIONI.push([x, z]); });
  lungoEll(R.A, R.B, -(R.W / 2 + 1 + 3.0), 26, (x, z) => { if (Math.abs(x) > 6 && Math.abs(z) > 6) LAMPIONI.push([x, z]); });
  lungoEll(P.anelloInt.A, P.anelloInt.B, P.anelloInt.W / 2 + 0.6, 19, (x, z) => { if (Math.abs(x) > 5 && Math.abs(z) > 5) LAMPIONI.push([x, z]); });
  // panchine lungo il marciapiede esterno, rivolte verso la pista
  lungoEll(R.A, R.B, R.W / 2 + 1 + 6.4, 42, (x, z, t, n) => { if (Math.abs(x) > 8 || z < 0) PANCHINE.push([x, z, Math.atan2(n.x, n.y)]); });
  // lungo i viali
  for (const a of VIALI) {
    const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), nx = -dz, nz = dx;
    for (let r = P.centro + 8; r < 95; r += 15) {
      for (const lato of [-1, 1]) {
        const x = dx * r + nx * lato * 4.3, z = dz * r + nz * lato * 4.3;
        if (Math.abs(Math.hypot(x / P.anelloInt.A, z / P.anelloInt.B) - 1) < 0.09) continue;
        LAMPIONI.push([x, z]);
        const xb = dx * (r + 7.5) + nx * lato * 4.6, zb = dz * (r + 7.5) + nz * lato * 4.6;
        if (Math.abs(Math.hypot(xb / P.anelloInt.A, zb / P.anelloInt.B) - 1) > 0.1 && (r + 7.5) < 82) PANCHINE.push([xb, zb, Math.atan2(-nx * lato, -nz * lato)]);
        // ortensie ai lati dei viali
        for (let k = 0; k < 3; k++) { const rk = r + 3 + k * 2.2, ox = dx * rk + nx * lato * 5.4, oz = dz * rk + nz * lato * 5.4; ORTENSIE.push([ox, oz, rr(0.5, 0.75)]); }
      }
    }
  }
  // viale d'ingresso fuori dalla pista
  for (let z = 112; z < 172; z += 14) for (const lato of [-1, 1]) { LAMPIONI.push([lato * 5.6, z]); ORTENSIE.push([lato * 6.6, z + 5, 0.7], [lato * 6.8, z + 7, 0.6]); if (z % 28 === 0) PANCHINE.push([lato * 5.8, z + 7, -lato * Math.PI / 2]); }
  // lampioni intorno alla piazzetta
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; LAMPIONI.push([Math.cos(a) * (P.centro - 1.2), Math.sin(a) * (P.centro - 1.2)]); }
  // ortensie lungo il marciapiede dei musei, nelle aiuole tra un museo e l'altro
  lungoEll(P.fac.A, P.fac.B, -8.0, 7, (x, z) => { if (libero(x, z, 1.2) && (Math.abs(x) > 14 || z < 0)) ORTENSIE.push([x, z, rr(0.55, 0.8)]); });
  // pulizia: niente sopra ostacoli o acqua
  const ok = ([x, z]) => libero(x, z, 0.6) && !(Math.abs(x) < 1 && Math.abs(z) < 1);
  for (const arr of [LAMPIONI, PANCHINE, ORTENSIE]) { const f = arr.filter(ok); arr.length = 0; arr.push(...f); }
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
  const n = LAMPIONI.length;
  const iMet = new THREE.InstancedMesh(geoMetal, MAT.ghisa, n), iVet = new THREE.InstancedMesh(geoVetro, MAT.lanterna, n);
  iMet.castShadow = true; iMet.receiveShadow = true;
  LAMPIONI.forEach(([x, z], i) => { m4.makeTranslation(x, 0, z); iMet.setMatrixAt(i, m4); iVet.setMatrixAt(i, m4); OST.push({ tipo: 'cer', x, z, r: 0.35 }); });
  scene.add(iMet, iVet); lampInst = iVet;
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
  PANCHINE.forEach(([x, z, r], i) => { q.setFromAxisAngle(up, r); m4.compose(new THREE.Vector3(x, 0, z), q, sc); iL.setMatrixAt(i, m4); iG.setMatrixAt(i, m4); OST.push({ tipo: 'cer', x, z, r: 0.8 }); });
  for (const im of [iL, iG]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
  // ORTENSIE bianche: cespuglio verde con palle di fiori
  const gc = new THREE.IcosahedronGeometry(1, 1), gf = new THREE.IcosahedronGeometry(0.38, 1);
  const iC = new THREE.InstancedMesh(gc, MAT.cespuglio, ORTENSIE.length), iF = new THREE.InstancedMesh(gf, MAT.ortensia, ORTENSIE.length * 5);
  let k = 0;
  ORTENSIE.forEach(([x, z, r], i) => {
    m4.compose(new THREE.Vector3(x, r * 0.7, z), q.setFromAxisAngle(up, rnd() * 6), new THREE.Vector3(r * 1.15, r * 0.85, r * 1.15)); iC.setMatrixAt(i, m4);
    for (let j = 0; j < 5; j++) { const a = j / 5 * Math.PI * 2 + rnd(), d = j === 4 ? 0 : r * 0.62; m4.compose(new THREE.Vector3(x + Math.cos(a) * d, r * (j === 4 ? 1.45 : 1.05), z + Math.sin(a) * d), q, new THREE.Vector3(r, r, r)); iF.setMatrixAt(k++, m4); }
  });
  for (const im of [iC, iF]) { im.castShadow = true; im.receiveShadow = true; scene.add(im); }
}


// ------------------------------------------------------------------ costruzione degli edifici
function costruisciEdifici() {
  for (const l of LOTTI) {
    const g = edificio(l.x, l.z, l.rot); l.g = g;
    if (l.id === 'arco') { arcoIngresso(g); for (const s of [-1, 1]) ostBox(g, s * 8.2, 0, 2.2, 2.2); continue; }
    // piazzale davanti (cubetti) fino al marciapiede
    const davanti = (l.arretra || 0) + 3.5;
    if (!l.lago) rett(l.w + 2, davanti, 0.024, l.pista ? MAT.asfalto : MAT.cubetti, l.pista ? 8 : 3, g, 0, davanti / 2 - 0.2);
    if (l.pista) { for (const s of [-1, 1]) { const c = rett(1.0, davanti, 0.06, MAT.cordoloR, 1, g, s * (l.w / 2 + 0.5), davanti / 2 - 0.2); } }
    if (l.pannello) { pannelloSquadra(g, l); ostBox(g, 0, 0, 4.6, 0.7); ostBox(g, 0, -3, l.w / 2 - 1.5, 0.8); PORTE.push(Object.assign({ nome: l.nome, sotto: l.anni, y: 4.6 }, xz(g, 0, 2.2))); continue; }
    MUSEI[l.id](g, l);
    const o = l.ostacolo; if (o) ostBox(g, 0, o.cz, o.hw, o.hd); else ostBox(g, 0, -l.prof / 2, l.w / 2 + 0.2, l.prof / 2);
    if (l.lago) { ostBox(g, -15.1, 9.5, 12.9, 11.5); ostBox(g, 15.1, 9.5, 12.9, 11.5); }
    if (l.id === 'ferrari') { ostBox(g, 7.8, 0.2, 1.2, 0.8); ostBox(g, -7.8, 0.2, 1.2, 0.8); }
    if (l.boulevard) for (let i = 0; i < 4; i++) ALBERI_FISSI.push([...aMondo(g, -10.5 + i * 7, 3.6), 0, 0.85]);
    const pz = l.lago ? 1.8 : l.id === 'redbull' ? 4.2 : l.id === 'ferrari' ? 4.6 : 2.6;
    PORTE.push(Object.assign({ nome: l.nome, sotto: l.sotto || SPICCHI[l.spicchio], y: l.id === 'vincitori' ? 5 : 4.2, id: l.id }, xz(g, 0, pz)));
  }
  for (const e of INTERNI) {
    const g = edificio(e.x, e.z, e.rot); e.g = g;
    // piazzale e collegamento con l'anello interno
    rett(e.w + 2, 6, 0.026, MAT.cubetti, 3, g, 0, 2.6);
    INTERNI_COSTR[e.id](g, e);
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
const TIPI_ALBERO = [
  { file: 'quercia1', h: 13, w: 53.6, hh: 65.0, m: 32.52 }, { file: 'quercia2', h: 14, w: 52.6, hh: 68.5, m: 34.23 }, { file: 'quercia3', h: 12.5, w: 57.8, hh: 67.1, m: 33.54 },
  { file: 'frassino', h: 14, w: 67.5, hh: 72.1, m: 36.03 }, { file: 'pino', h: 16, w: 31.2, hh: 51.4, m: 25.70 },
];
const ALBERI = [], ALBERI_FISSI = [];
function scegliTipo() { const r = rnd(); return r < 0.28 ? 0 : r < 0.56 ? 1 : r < 0.8 ? 2 : r < 0.95 ? 3 : 4; }
function piantaAlberi() {
  const R = P.ring, I = P.anelloInt;
  const sullaStrada = (x, z, m) => {
    const e1 = Math.hypot(x / R.A, z / R.B); if (Math.abs(e1 - 1) * Math.min(R.A, R.B) < R.W / 2 + 1 + 7 + m) return true;     // pista e marciapiedi
    const e2 = Math.hypot(x / I.A, z / I.B); if (Math.abs(e2 - 1) * Math.min(I.A, I.B) < I.W / 2 + 1 + m) return true;
    if (Math.hypot(x, z) < P.centro + 2 + m) return true;
    for (const a of VIALI) { const t = a * Math.PI / 180, dx = Math.cos(t), dz = Math.sin(t), pr = x * dx + z * dz, pe = Math.abs(-x * dz + z * dx); if (pr > 0 && pe < 5.5 + m) return true; }
    if (Math.abs(x) < 7 + m && z > 0) return true;
    const [a0, a1] = VIALETTO_BIB, vx = a1[0] - a0[0], vz = a1[1] - a0[1], L = Math.hypot(vx, vz), t = ((x - a0[0]) * vx + (z - a0[1]) * vz) / (L * L);
    if (t > -0.05 && t < 1.05 && Math.abs(((x - a0[0]) * vz - (z - a0[1]) * vx) / L) < 3 + m) return true;
    return false;
  };
  const prova = (x, z, m = 2.2) => !sullaStrada(x, z, m) && libero(x, z, m) && !(Math.hypot(x - 0, z - 0) < 30 && z < 0 && z > -40 && Math.abs(x) < 50 && vicinoRuscello(x, z) < 3.5);
  // dentro la piazza
  let tent = 0;
  while (ALBERI.length < 150 && tent++ < 6000) {
    const t = rnd() * Math.PI * 2, r = Math.sqrt(rnd()), x = Math.cos(t) * r * (R.A - 12), z = Math.sin(t) * r * (R.B - 12);
    if (!prova(x, z)) continue;
    if (ALBERI.some(a => Math.hypot(a.x - x, a.z - z) < 8.5)) continue;
    ALBERI.push({ x, z, tipo: scegliTipo(), s: rr(0.85, 1.15), r: rnd() * 6 });
  }
  // tra un museo e l'altro e dietro ai musei
  const tab = tabellaArco(P.fac.A, P.fac.B, Math.PI / 2);
  for (let s = 0; s < tab.tot; s += 6) {
    for (const off of [-3, -14, -26]) {
      const t = tab.t(s + rr(-2, 2)), p = ell(P.fac.A, P.fac.B, t), n = normInt(P.fac.A, P.fac.B, t), x = p.x + n.x * (off + rr(-3, 3)) * -1 * -1, z = p.y + n.y * (off + rr(-3, 3));
      const xx = p.x + n.x * off, zz = p.y + n.y * off;
      if (!libero(xx, zz, 3.5) || Math.abs(xx) < 16 && zz > 0) continue;
      if (ALBERI.some(a => Math.hypot(a.x - xx, a.z - zz) < 8)) continue;
      ALBERI.push({ x: xx, z: zz, tipo: scegliTipo(), s: rr(0.9, 1.2), r: rnd() * 6 });
    }
  }
  for (const [x, z, , s] of ALBERI_FISSI) ALBERI.push({ x, z, tipo: 0, s, r: rnd() * 6 });
  // la cintura di bosco intorno (solo sagome)
  for (let i = 0; i < 700; i++) {
    const t = rnd() * Math.PI * 2, k = rr(1.32, 2.3), x = Math.cos(t) * P.limite.A * k, z = Math.sin(t) * P.limite.B * k;
    if (Math.abs(x) < 14 && z > 0) continue;
    ALBERI.push({ x, z, tipo: scegliTipo(), s: rr(0.9, 1.35), r: rnd() * 6, lontano: true });
  }
  for (const a of ALBERI) if (!a.lontano) OST.push({ tipo: 'cer', x: a.x, z: a.z, r: 0.6 });
}
function vicinoRuscello(x, z) { let d = 1e9; for (let i = 0; i < RUSCELLO.length - 1; i++) { const [ax, az] = RUSCELLO[i], [bx, bz] = RUSCELLO[i + 1], vx = bx - ax, vz = bz - az, t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1); d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t)); } return d; }

const IMP = [], VICINI = [];   // sagome (per tipo) e modelli 3D (per tipo)
const VICINO = mobile ? 50 : 65;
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
        s.setScalar(a.s * I.scala); m4.compose(v.set(a.x, 0, a.z), q, s);
        for (const im of VICINI[ti]) im.setMatrixAt(nv, m4); nv++;
      } else {
        s.setScalar(a.s); m4.compose(v.set(a.x, I.inst.userData.sh * a.s + 0.0, a.z), q, s); I.inst.setMatrixAt(ni++, m4);
      }
    }
    I.inst.count = ni; I.inst.instanceMatrix.needsUpdate = true;
    for (const im of VICINI[ti]) { im.count = nv; im.instanceMatrix.needsUpdate = true; }
  });
  sporco = true;
}

// ------------------------------------------------------------------ CIELO, SOLE (ora vera), NUVOLE, MONTAGNE
let sky, sole, emi, pmrem, envRT = null;
const NUVOLE = [];
function oraLocale() {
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
  const u = sky.material.uniforms; u.turbidity.value = 3.2; u.rayleigh.value = 1.1; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
  sole = new THREE.DirectionalLight(0xffffff, 3); sole.castShadow = true;
  const S = mobile ? 1024 : 2048; sole.shadow.mapSize.set(S, S);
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
  sole.intensity = lerp(0.55, lerp(1.4, 3.1, alto), giorno);
  emi.intensity = lerp(0.55, lerp(0.7, 1.15, alto), giorno);
  emi.color.set(0xcfe3ff).lerp(new THREE.Color(0x4a5f92), notte); emi.groundColor.set(0x5a6a3a).lerp(new THREE.Color(0x2a2a30), notte);
  renderer.toneMappingExposure = parseFloat(parametri.get('esp') || '0.62') * lerp(2.1, 1, giorno);
  // cielo per i riflessi del vetro
  const scSky = new THREE.Scene(), s2 = new Sky(); s2.scale.setScalar(1000); s2.material.uniforms.sunPosition.value.copy(sky.material.uniforms.sunPosition.value);
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) s2.material.uniforms[k].value = sky.material.uniforms[k].value;
  scSky.add(s2);
  if (envRT) envRT.dispose(); envRT = pmrem.fromScene(scSky, 0, 0.1, 1100);
  scene.environment = envRT.texture; scene.environmentIntensity = lerp(0.15, 0.55, giorno);
  sky.visible = true;
  if (notte > 0.5) { scene.background = new THREE.Color(0x14223f); sky.visible = false; } else scene.background = null;
  const nebbia = new THREE.Color().setHSL(0.58, 0.35, lerp(0.1, 0.8, giorno));
  scene.fog = new THREE.Fog(nebbia, 260, 3400);
  for (const m of MONTAGNE) m.material.color.setScalar(lerp(0.18, 1, giorno));
  for (const n of NUVOLE) n.material.color.setScalar(lerp(0.32, 1, giorno));
  for (const m of MONTAGNE) m.material.color.setScalar(lerp(0.32, 1, giorno));
  // luci della sera
  MAT.lanterna.emissiveIntensity = lerp(0.0, 3.0, notte); MAT.lanterna.color.set(notte > 0.3 ? 0xffe2b0 : 0xf4f4ee);
  if (aloneInst) { aloneInst.visible = notte > 0.05; aloneInst.material.opacity = notte; }
  for (const m of VIVI.interni) m.emissiveIntensity = m.userData.eiGiorno * lerp(1, 2.2, notte);
  for (const m of VIVI.insegne) m.emissiveIntensity = (m.userData.eiGiorno || 0.6) * lerp(1, 3.2, notte);
  sporco = true;
}
function seguiOmbra() {
  const d = sole.userData.dir || new THREE.Vector3(0, 1, 0);
  const c = new THREE.Vector3(pos.x + Math.sin(yaw) * -30, 0, pos.z + Math.cos(yaw) * -30);
  sole.target.position.copy(c); sole.position.copy(c).addScaledVector(d, 200); sole.target.updateMatrixWorld();
}


// ------------------------------------------------------------------ chi cammina
const pos = new THREE.Vector3(0, OCCHI, 150);
let yaw = 0, pitch = 0.1, stato = 'carica', corsa = false;
const vel = new THREE.Vector2();
function dentroLimite(x, z) { return (x / P.limite.A) ** 2 + (z / P.limite.B) ** 2 < 1 || (Math.abs(x) < 4.4 && z > 0 && z < 174); }
function bloccato(x, z) {
  const r = 0.35;
  for (const o of OST) {
    if (o.tipo === 'cer') { if (Math.hypot(x - o.x, z - o.z) < o.r + r) { if (o.acqua && suPonte(x, z)) continue; return true; } }
    else { const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dz = z - o.z; if (Math.abs(dx * c - dz * s) < o.hw + r && Math.abs(dx * s + dz * c) < o.hd + r) return true; }
  }
  return false;
}
function prova(n) { return dentroLimite(n.x, n.z) && !bloccato(n.x, n.z); }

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
  const d = dita.get(e.pointerId); if (!d || stato !== 'libero') return;
  const dx = e.clientX - d.x, dy = e.clientY - d.y; d.x = e.clientX; d.y = e.clientY;
  if (dita.size > 1) return;
  const k = (camera.fov * Math.PI / 180) / innerHeight * 1.05;
  yaw += dx * k; pitch = clamp(pitch + dy * k, -0.9, 0.9); sporco = true;
});
const fineDito = e => { dita.delete(e.pointerId); if (!dita.size) canvas.style.cursor = 'grab'; };
canvas.addEventListener('pointerup', fineDito); canvas.addEventListener('pointercancel', fineDito);
canvas.addEventListener('contextmenu', e => e.preventDefault());
$('btnCorri').onclick = () => { corsa = !corsa; $('btnCorri').classList.toggle('attivo', corsa); };

let timerSugg;
function sugg(t, ms) { const s = $('sugg'); s.textContent = t; s.classList.add('vis'); clearTimeout(timerSugg); if (ms) timerSugg = setTimeout(nascondiSugg, ms); }
function nascondiSugg() { $('sugg').classList.remove('vis'); }
function finestra(html) { $('finestraCorpo').innerHTML = html + '<button id="chiudiF">Chiudi</button>'; $('finestra').classList.add('vis'); $('chiudiF').onclick = () => $('finestra').classList.remove('vis'); }
$('btnCrediti').onclick = () => finestra('<h2>Crediti</h2><p>Piazza costruita in codice con three.js (licenza MIT). Facciate dei musei ricavate dalle tavole approvate di «Tutto F1».</p><p>Alberi generati con EZ-Tree di Daniel Greenheck (licenza MIT).</p><p>Pavimenti, prato, mattoni, legno, cielo, nuvole e montagne sono disegnati dal programma: nessuna foto.</p>');

// ------------------------------------------------------------------ etichetta della porta più vicina
let portaVicina = null;
function cercaPorta() {
  let best = null, bd = 11;
  for (const p of PORTE) { const d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d < bd) { const a = Math.atan2(-(p.x - pos.x), -(p.z - pos.z)); if (Math.abs(angDiff(yaw, a)) < 0.9) { bd = d; best = p; } } }
  return best;
}
function mostraEtichetta(p) { portaVicina = p; const e = $('etichetta'); if (!p) { e.classList.remove('vis'); return; } $('eNome').textContent = p.nome; $('eSotto').textContent = p.sotto || ''; $('eSotto').style.display = p.sotto ? '' : 'none'; e.classList.add('vis'); }
const vtmp = new THREE.Vector3();
function piazzaEtichetta() { if (!portaVicina) return; vtmp.set(portaVicina.x, portaVicina.y || 4, portaVicina.z).project(camera); const e = $('etichetta'); if (vtmp.z > 1) { e.style.opacity = 0; return; } e.style.opacity = ''; e.style.left = ((vtmp.x + 1) / 2 * innerWidth) + 'px'; e.style.top = ((1 - vtmp.y) / 2 * innerHeight) + 'px'; }

// ------------------------------------------------------------------ MAPPA con teletrasporto
const mappa = { s: 1, ox: 0, oy: 0, punti: [] };
function apriMappa(si) { $('mappa').classList.toggle('vis', si); if (si) disegnaMappa(); }
$('btnMappa').onclick = () => apriMappa(true);
$('chiudiMappa').onclick = () => apriMappa(false);
const COL_SPICCHIO = { C: '#d8141c', P: '#8a6a3a', M: '#6d6a63', V: '#1f4fb5' };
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
  ellisse(P.anelloInt.A, P.anelloInt.B, P.anelloInt.W, '#e7e1d2');
  for (const a of VIALI) { const t = a * Math.PI / 180, [x0, y0] = T2(0, 0), [x1, y1] = T2(Math.cos(t) * (a === 90 ? 160 : 95), Math.sin(t) * (a === 90 ? 160 : 82)); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = 7 * s; g.strokeStyle = '#e7e1d2'; g.stroke(); }
  { const [a0, a1] = VIALETTO_BIB, [x0, y0] = T2(...a0), [x1, y1] = T2(...a1); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = 3.4 * s; g.strokeStyle = '#e7e1d2'; g.stroke(); }
  const [cx, cy] = T2(0, 0); g.beginPath(); g.arc(cx, cy, P.centro * s, 0, 7); g.fillStyle = '#e7e1d2'; g.fill();
  g.beginPath(); g.arc(cx, cy, 7 * s, 0, 7); g.fillStyle = '#7fb3c8'; g.fill();
  // ruscello
  g.beginPath(); curvaRuscello().getSpacedPoints(60).forEach((p, i) => { const [x, y] = T2(p.x, p.z); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.lineWidth = L_RUSC * s; g.strokeStyle = '#7fb3c8'; g.lineCap = 'round'; g.stroke();
  // edifici
  mappa.punti = [];
  const rettangolo = (gr, w, d, cz, col) => { const ps = [[-w / 2, 0], [w / 2, 0], [w / 2, -d], [-w / 2, -d]].map(([lx, lz]) => T2(...aMondo(gr, lx, lz + cz))); g.beginPath(); ps.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fillStyle = col; g.fill(); };
  g.font = `600 ${Math.max(10, Math.min(13, 9 * s * 1.6))}px "Barlow Condensed"`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const l of LOTTI) {
    if (l.id === 'arco') { const [x, y] = T2(l.x, l.z); g.fillStyle = '#d8141c'; g.fillRect(x - 10 * s, y - 2 * s, 20 * s, 4 * s); continue; }
    rettangolo(l.g, l.w, l.pannello ? 3 : l.prof, 0, COL_SPICCHIO[l.spicchio]);
    const porta = PORTE.find(p => p.nome === l.nome);
    const [tx, ty] = T2(l.x + l.n.x * -(l.pannello ? 9 : l.prof + 9), l.z + l.n.y * -(l.pannello ? 9 : l.prof + 9));
    const corto = l.id === 'pionieri' ? 'Pionieri' : l.id === 'vincitori' ? 'Vincitori s.t.' : l.id === 'brawn' ? 'Brawn GP' : l.nome.replace('Museo ', '');
    etichettaMappa(g, corto, tx, ty);
    mappa.punti.push({ porta, x: T2(l.x, l.z) });
  }
  for (const e of INTERNI) { rettangolo(e.g, e.w, e.prof, 0, '#3a3833'); const porta = PORTE.find(p => p.nome === e.nome); const [tx, ty] = T2(e.x - e.n.x * (e.prof / 2), e.z - e.n.y * (e.prof / 2)); etichettaMappa(g, e.nome.replace('Museo dei ', '').replace('Museo delle ', '').replace('Negozio dei ', '').replace(' della F1', ''), tx, ty, '#fff', true); mappa.punti.push({ porta, x: T2(e.x, e.z) }); }
  { const p = PORTE.find(p => p.id === 'edicola'); const [x, y] = T2(-12.5, 9.5); g.beginPath(); g.arc(x, y, 3 * s, 0, 7); g.fillStyle = '#1e4a34'; g.fill(); etichettaMappa(g, 'Edicola', x, y + 12); mappa.punti.push({ porta: p, x: [x, y] }); }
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
  if (best && best.porta) teletrasporta(best.porta);
});
function teletrasporta(p) {
  apriMappa(false); $('velo').classList.add('vis');
  setTimeout(() => {
    if (p.ingresso) { pos.set(0, OCCHI, 150); yaw = 0; }
    else {
      // ci si mette qualche metro davanti alla porta, rivolti verso l'edificio
      const dx = Math.sin(p.rot), dz = Math.cos(p.rot);
      let d = 7; let n = new THREE.Vector3(p.x + dx * d, OCCHI, p.z + dz * d); while (!prova(n) && d < 20) { d += 1; n.set(p.x + dx * d, OCCHI, p.z + dz * d); }
      pos.copy(n); yaw = Math.atan2(dx, dz);
    }
    pitch = 0.12; vel.set(0, 0); seguiOmbra(); aggiornaAlberi(true); sporco = true;
    setTimeout(() => $('velo').classList.remove('vis'), 120);
  }, 380);
}

// ------------------------------------------------------------------ ciclo
let tempo = 0;
function aggiorna(dt) {
  tempo += dt;
  if (stato === 'libero') {
    let jx = joy.x, jy = joy.y; const jl = Math.hypot(jx, jy);
    if (jl < 0.14) { jx = jy = 0; } else { const f = Math.pow((jl - 0.14) / 0.86, 1.4) / jl; jx *= f; jy *= f; }
    const ky = (tasti.has('w') || tasti.has('ArrowUp') ? 1 : 0) - (tasti.has('s') || tasti.has('ArrowDown') ? 1 : 0);
    const kx = (tasti.has('d') ? 1 : 0) - (tasti.has('a') ? 1 : 0);
    const gira = (tasti.has('ArrowLeft') ? 1 : 0) - (tasti.has('ArrowRight') ? 1 : 0) + (tasti.has('q') ? 1 : 0) - (tasti.has('e') ? 1 : 0);
    if (gira) { yaw += gira * 1.6 * dt; sporco = true; }
    // il joystick gira anche un po' lo sguardo quando lo si spinge di lato (come nei musei)
    if (Math.abs(jx) > 0.55 && Math.abs(jy) < 0.5) { yaw -= jx * 0.9 * dt; sporco = true; }
    const vm = (corsa || tasti.has('Shift')) ? VCORSA : VCAMMINA;
    const tx = clamp(jx + kx, -1, 1) * vm * 0.85, ty = clamp(jy + ky, -1, 1) * vm;
    const kk = 1 - Math.exp(-dt * 7);
    vel.x += (tx - vel.x) * kk; vel.y += (ty - vel.y) * kk;
    if (Math.abs(vel.x) < 0.003 && Math.abs(vel.y) < 0.003 && !tx && !ty) vel.set(0, 0);
    if (vel.x || vel.y) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const mx = (fx * vel.y + rx * vel.x) * dt, mz = (fz * vel.y + rz * vel.x) * dt;
      const n = pos.clone(); n.x += mx; n.z += mz;
      if (prova(n)) pos.copy(n);
      else { const a = pos.clone(); a.x += mx; if (prova(a)) pos.copy(a); else { const b = pos.clone(); b.z += mz; if (prova(b)) pos.copy(b); else vel.multiplyScalar(0.5); } }
      pos.y = OCCHI + suolo(pos.x, pos.z) + Math.sin(tempo * (vm > 2 ? 11 : 7.5)) * 0.018 * Math.min(1, Math.hypot(vel.x, vel.y));
      seguiOmbra(); aggiornaAlberi(false);
      sporco = true;
    }
    const p = cercaPorta(); if (p !== portaVicina) mostraEtichetta(p);
  }
  // acqua, fontana, nuvole, pedane che girano
  T.acquaN.offset.set(tempo * 0.03, tempo * 0.017);
  for (const z of ZAMPILLI) { if (z.velo) z.m.material.opacity = 0.22 + Math.sin(tempo * 3 + z.f) * 0.06; else z.m.scale.y = 1 + Math.sin(tempo * z.f * 3) * 0.08; }
  for (const n of NUVOLE) { n.position.x += dt * 2.2; if (n.position.x > 2600) n.position.x = -2600; }
  for (const v of VIVI.giranti) v.rotation.y += dt * 0.35;
  sporco = true;
}
const PROVA = parametri.has('prova');
let ultimo = performance.now(), frameLenti = 0, frameTot = 0;
function dimensiona() { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 68 : 60; camera.updateProjectionMatrix(); sporco = true; if ($('mappa').classList.contains('vis')) disegnaMappa(); }
addEventListener('resize', dimensiona);
function disegna(dt) {
  camera.position.copy(pos); camera.rotation.set(clamp(pitch, -1.2, 1.2), yaw, 0, 'YXZ'); camera.updateMatrixWorld();
  piazzaEtichetta();
  renderer.render(scene, camera);
  if (stato === 'libero' && (vel.x || vel.y)) { frameTot++; if (dt > 0.045) frameLenti++; if (frameTot >= 40) { if (frameLenti > 22 && pr > 0.8) { pr = Math.max(0.8, pr - 0.25); dimensiona(); } frameTot = frameLenti = 0; } }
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
  vai(x, z, yawDeg, pitchDeg = 3, y = null) { pos.set(x, y ?? (OCCHI + suolo(x, z)), z); yaw = yawDeg * Math.PI / 180; pitch = pitchDeg * Math.PI / 180; seguiOmbra(); aggiornaAlberi(true); if (portaVicina) mostraEtichetta(cercaPorta()); },
  porta(nome) { return PORTE.find(p => p.nome === nome || p.id === nome); },
  scatta() { disegna(0.016); return true; },
  lotti: () => LOTTI.map(l => ({ id: l.id, x: +l.x.toFixed(1), z: +l.z.toFixed(1), rot: +(l.rot * 180 / Math.PI).toFixed(1), n: [l.n.x, l.n.y] })),
  info: () => ({ disegni: renderer.info.render.calls, triangoli: renderer.info.render.triangles, geometrie: renderer.info.memory.geometries, trame: renderer.info.memory.textures }),
  mappa: (si) => apriMappa(si), ora: (h) => { parametri.set('ora', h); aggiornaLuce(); },
};

async function avvia() {
  try {
    avanz(4, 'Caratteri…');
    await Promise.race([Promise.all(['700 40px "Barlow Condensed"', '600 40px "Barlow Condensed"', '400 20px "Barlow"', '500 20px "Barlow"', '20px "Source Serif 4"'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 4000))]);
    avanz(8, 'Materiali…'); await pausa();
    creaTrame(); creaMateriali();
    avanz(16, 'La pianta…'); await pausa();
    calcolaLotti(); calcolaInterni();
    costruisciCielo();
    costruisciTerreno();
    avanz(24, 'Il ruscello…'); await pausa();
    costruisciRuscello();
    avanz(32, 'I musei…'); await pausa();
    costruisciEdifici();
    avanz(52, 'La fontana e l\'edicola…'); await pausa();
    costruisciCentro();
    avanz(58, 'Lampioni e panchine…'); await pausa();
    preparaArredo(); costruisciArredoIstanze();
    piantaAlberi();
    avanz(64, 'Si mette in ordine…'); await pausa();
    scene.add(vivo);
    const nm = compatta();
    aggiornaLuce(); seguiOmbra();
    avanz(70, 'Gli alberi…');
    await caricaAlberi(k => avanz(70 + k * 26, 'Gli alberi…'));
    avanz(100, 'Pronti');
    renderer.compile(scene, camera);
    stato = 'libero';
    $('joy').hidden = false; $('btnCorri').hidden = false;
    $('carica').classList.add('via');
    setTimeout(() => sugg(mobile ? 'Pollice sul cerchio per camminare · trascina per guardare · la mappa è in alto' : 'W A S D o frecce per camminare · trascina per guardare · M per la mappa', 7000), 900);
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
