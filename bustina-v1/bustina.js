/* TUTTO F1 · Apri la bustina · prova v1
   Quattro aperture: strappo, busta a ventaglio, accartoccia, luce d'oro.
   Solo codice: niente librerie esterne, niente video. */
(() => {
'use strict';

const $ = s => document.querySelector(s);
const scena = $('#scena'), aiuto = $('#aiuto'), annuncio = $('#annuncio');
const stRetro = $('.strato-retro'), stFig = $('.strato-fig'), stFronte = $('.strato-fronte');
const btnAltra = $('#altra'), selVers = $('#versione'), chkOro = $('#forzaOro'), btnSuoni = $('#suoni');
const tela = $('#scintille'), ctx = tela.getContext('2d');

const parametri = new URLSearchParams(location.search);
const AUTO = parametri.has('auto');                 // per le prove automatiche: apre da sola
const RIDOTTO = matchMedia('(prefers-reduced-motion: reduce)').matches;
const V = RIDOTTO ? 0.35 : 1;                       // fattore di durata delle animazioni
const caso = (a, b) => a + Math.random() * (b - a);
const pausa = ms => new Promise(r => setTimeout(r, ms * V));
const T = (x = 0, y = 0, r = 0, s = 1) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;

if (parametri.get('versione')) selVers.value = parametri.get('versione');
if (parametri.has('oro')) chkOro.checked = true;

/* ------------------------------------------------------------------ */
/* Animazioni: WAAPI con stile finale "fissato" nell'elemento          */
function anima(el, kf, opz = {}) {
  const a = el.animate(kf, Object.assign({ duration: 500, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'forwards' }, opz,
    { duration: (opz.duration || 500) * V, delay: (opz.delay || 0) * V }));
  return a.finished.then(() => { try { a.commitStyles(); } catch (e) { /* elemento rimosso */ } a.cancel(); }).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Suoni sintetizzati (spenti all'inizio)                               */
const Suono = {
  acceso: false, ac: null,
  pronto() {
    if (!this.acceso) return false;
    if (!this.ac) this.ac = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ac.state === 'suspended') this.ac.resume();
    return true;
  },
  rumore(dur = .12, f1 = 3000, f2 = 1500, vol = .25) {
    if (!this.pronto()) return;
    const ac = this.ac, n = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = ac.createBufferSource(); src.buffer = buf;
    const fil = ac.createBiquadFilter(); fil.type = 'bandpass'; fil.Q.value = 1.2;
    fil.frequency.setValueAtTime(f1, ac.currentTime); fil.frequency.exponentialRampToValueAtTime(f2, ac.currentTime + dur);
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(fil).connect(g).connect(ac.destination); src.start();
  },
  tono(f = 880, dur = .25, vol = .12, ritardo = 0) {
    if (!this.pronto()) return;
    const ac = this.ac, t = ac.currentTime + ritardo, o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .05);
  },
  strappo() { this.rumore(.07, caso(2500, 4200), 1800, .22); },
  fruscio() { this.rumore(.35, 1200, 400, .18); },
  carta() { this.rumore(.18, 900, 300, .3); },
  magia() { [988, 1319, 1568, 1976].forEach((f, i) => this.tono(f, .5, .08, i * .09)); },
  rara(tipo) { const b = tipo === 'oro' ? [784, 988, 1175, 1568] : [659, 880, 1047]; b.forEach((f, i) => this.tono(f, .6, .1, i * .11)); }
};
btnSuoni.addEventListener('click', () => {
  Suono.acceso = !Suono.acceso;
  btnSuoni.setAttribute('aria-pressed', Suono.acceso);
  btnSuoni.textContent = 'Suoni: ' + (Suono.acceso ? 'accesi' : 'spenti');
  if (Suono.acceso) Suono.tono(880, .15, .08);
});

/* ------------------------------------------------------------------ */
/* Scintille su canvas (solo quando servono)                           */
let particelle = [], ciclo = 0, dpr = 1;
function adattaTela() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  tela.width = scena.clientWidth * dpr; tela.height = scena.clientHeight * dpr;
}
function scoppio(x, y, colori, n = 60, forza = 7) {
  if (RIDOTTO) n = Math.round(n / 3);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = caso(1.5, forza);
    particelle.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, vita: 1, dec: caso(.012, .025),
      r: caso(1.5, 4), c: colori[i % colori.length], stella: Math.random() < .35 });
  }
  if (!ciclo) ciclo = requestAnimationFrame(disegnaParticelle);
}
function disegnaParticelle() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, tela.width, tela.height);
  particelle = particelle.filter(p => p.vita > 0);
  for (const p of particelle) {
    p.x += p.vx; p.y += p.vy; p.vy += .12; p.vx *= .985; p.vita -= p.dec;
    ctx.globalAlpha = Math.max(0, p.vita); ctx.fillStyle = p.c;
    if (p.stella) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.vita * 6); ctx.fillRect(-p.r * 1.6, -p.r * .35, p.r * 3.2, p.r * .7); ctx.fillRect(-p.r * .35, -p.r * 1.6, p.r * .7, p.r * 3.2); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ciclo = particelle.length ? requestAnimationFrame(disegnaParticelle) : 0;
  if (!ciclo) ctx.clearRect(0, 0, tela.width, tela.height);
}

/* ------------------------------------------------------------------ */
/* Geometria                                                            */
let G = {};
function geometria() {
  const w = scena.clientWidth, h = scena.clientHeight;
  const W = Math.round(Math.min(240, w * .58, h / 2.15));
  const H = Math.round(W * 1.45), CW = Math.round(W * .8), CH = Math.round(CW * 1.4);
  G = { w, h, W, H, S: Math.round(H * .13), CW, CH, cx: w / 2, cy: h * .53 };
  G.px = G.cx - W / 2; G.py = G.cy - H / 2;
  scena.style.setProperty('--W', W + 'px'); scena.style.setProperty('--H', H + 'px');
  scena.style.setProperty('--S', G.S + 'px'); scena.style.setProperty('--CW', CW + 'px');
  adattaTela();
}

/* ------------------------------------------------------------------ */
/* Contenuto della bustina (segnaposto)                                 */
const PILOTI = ['Ascari', 'Fangio', 'Clark', 'Stewart', 'Lauda', 'Hunt', 'Prost', 'Senna', 'Mansell', 'Schumacher',
  'Häkkinen', 'Alonso', 'Räikkönen', 'Hamilton', 'Vettel', 'Verstappen', 'Leclerc', 'Norris', 'Piastri', 'Russell'];
const SQUADRE = [['Ferrari', '#d8141c', '#ffd400'], ['McLaren', '#ff8000', '#222222'], ['Williams', '#0b3a8c', '#ffffff'],
  ['Lotus', '#0f5a2b', '#f2c200'], ['Mercedes', '#00a19c', '#c9ced3'], ['Red Bull', '#1e2a5a', '#e10600'],
  ['Brabham', '#1d58a8', '#ffffff'], ['Tyrrell', '#1f4fbf', '#ffffff']];
const pesca = a => a[Math.floor(Math.random() * a.length)];

function nuovaBustina(conOro) {
  const usati = new Set(), nome = () => { let n; do n = pesca(PILOTI); while (usati.has(n)); usati.add(n); return n; };
  const normali = [], rare = [];
  if (Math.random() < 1 / 4) rare.push({ tipo: 'casco', squadra: pesca(SQUADRE) });
  if (Math.random() < 1 / 3) rare.push({ tipo: 'argento', nome: nome(), squadra: pesca(SQUADRE) });
  if (conOro) rare.push({ tipo: 'oro', nome: nome(), squadra: pesca(SQUADRE) });
  while (normali.length + rare.length < 5) {
    normali.push(Math.random() < .25 ? { tipo: 'squadra', squadra: pesca(SQUADRE) } : { tipo: 'pilota', nome: nome(), squadra: pesca(SQUADRE) });
  }
  return normali.concat(rare);            // le rare per ultime: la sorpresa cresce
}

/* ------------------------------------------------------------------ */
/* Disegni SVG delle figurine segnaposto                               */
let uid = 0;
const CASCO_PATH = 'M28 128C26 62 76 22 132 22C184 22 210 60 210 104L210 140C210 154 200 164 186 164L58 164C40 164 28 152 28 136Z';
const CASCO_VISIERA = 'M112 66L204 70L207 108L124 112C110 112 103 100 105 86Z';
const MASCHERA = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 230 190'><path d='${CASCO_PATH}' fill='#000' stroke='#000' stroke-width='14'/></svg>`)}")`;

function nastro(testo, colore, y = 22) {
  return `<g transform="translate(100 ${y})"><rect x="-46" y="-11" width="92" height="22" rx="3" fill="${colore}"/>
  <text y="6" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-size="15" letter-spacing="2" fill="#fff">${testo}</text></g>`;
}
function sagoma(c1, c2) {
  return `<path d="M30 210 Q40 160 100 156 Q160 160 170 210 Z" fill="${c1}" opacity=".95"/>
  <path d="M62 128 Q60 70 102 66 Q146 70 142 124 L134 142 L70 142 Z" fill="${c2}" stroke="rgba(0,0,0,.25)" stroke-width="2"/>
  <path d="M78 98 L140 98 L140 118 L84 118 Q76 110 78 98Z" fill="#141414" opacity=".85"/>
  <path d="M66 112 Q100 104 140 110" stroke="${c1}" stroke-width="6" fill="none"/>`;
}
function svgFigurina(f) {
  const id = 'g' + (++uid);
  const [sq, c1, c2] = f.squadra;
  const nomeTxt = (f.nome || sq).toUpperCase();
  const fs = nomeTxt.length > 9 ? 25 : 30;
  const testoNome = (y, col) => `<text x="100" y="${y}" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-style="italic" font-size="${fs}" fill="${col}">${nomeTxt}</text>`;
  const segnaposto = (y, col) => `<text x="100" y="${y}" text-anchor="middle" font-family="Barlow, sans-serif" font-weight="600" font-size="10" letter-spacing="2.5" fill="${col}">SEGNAPOSTO</text>`;

  if (f.tipo === 'casco') {
    return `<svg viewBox="0 0 230 190" xmlns="http://www.w3.org/2000/svg"><defs>
      <clipPath id="${id}c"><path d="${CASCO_PATH}"/></clipPath>
      <linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <path d="${CASCO_PATH}" fill="#fff" stroke="#fff" stroke-width="14" stroke-linejoin="round"/>
      <g clip-path="url(#${id}c)">
        <rect width="230" height="190" fill="${c2}"/>
        <path d="M0 118 Q120 86 230 112 L230 136 Q120 112 0 146Z" fill="${c1}"/>
        <path d="M0 150 Q120 124 230 146 L230 190 L0 190Z" fill="${c1}" opacity=".85"/>
        <path d="M40 40 Q130 10 210 60 L210 74 Q130 28 40 56Z" fill="${c1}"/>
        <path d="${CASCO_VISIERA}" fill="#151515"/>
        <path d="M118 72 L198 75 L199 84 L114 82Z" fill="#fff" opacity=".18"/>
        <rect width="230" height="95" fill="url(#${id}l)"/>
      </g>
      <path d="${CASCO_PATH}" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="1.5"/>
      <text x="118" y="184" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-size="13" letter-spacing="3" fill="#7a746a">CASCO · SEGNAPOSTO</text>
    </svg>`;
  }
  if (f.tipo === 'squadra') {
    return `<svg viewBox="0 0 200 280" xmlns="http://www.w3.org/2000/svg">
      <rect width="200" height="280" rx="10" fill="#fff"/><rect x="8" y="8" width="184" height="264" rx="6" fill="#f1ede2"/>
      <path d="M100 36 L162 58 L156 150 Q148 196 100 214 Q52 196 44 150 L38 58Z" fill="${c1}" stroke="${c2}" stroke-width="6"/>
      <text x="100" y="146" text-anchor="middle" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-size="54" fill="${c2}">${sq.slice(0, 2).toUpperCase()}</text>
      ${testoNome(250, '#1b1b1b')}${segnaposto(266, '#d8141c')}</svg>`;
  }
  if (f.tipo === 'argento' || f.tipo === 'oro') {
    const oro = f.tipo === 'oro';
    const st = oro ? ['#fff6c6', '#f3c437', '#b37b00', '#ffe27a', '#8a5a00'] : ['#ffffff', '#cfd6dd', '#8e98a3', '#eef2f5', '#5c6670'];
    return `<svg viewBox="0 0 200 280" xmlns="http://www.w3.org/2000/svg"><defs>
      <linearGradient id="${id}a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${st[0]}"/><stop offset=".35" stop-color="${st[1]}"/><stop offset=".6" stop-color="${st[2]}"/><stop offset=".8" stop-color="${st[3]}"/><stop offset="1" stop-color="${st[1]}"/></linearGradient>
      <radialGradient id="${id}r" cx=".5" cy=".42" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <rect width="200" height="280" rx="10" fill="url(#${id}a)"/>
      <rect x="9" y="9" width="182" height="262" rx="6" fill="none" stroke="${st[4]}" stroke-width="2" opacity=".6"/>
      <circle cx="100" cy="118" r="78" fill="url(#${id}r)"/>
      ${oro ? `<g fill="none" stroke="${st[4]}" stroke-width="3" opacity=".7"><path d="M44 170 Q30 120 56 74"/><path d="M156 170 Q170 120 144 74"/></g>
        <g fill="${st[4]}" opacity=".65">${[0, 1, 2, 3, 4].map(i => `<ellipse cx="${46 - i * 1.5}" cy="${160 - i * 20}" rx="5" ry="10" transform="rotate(${-30 + i * 8} ${46 - i * 1.5} ${160 - i * 20})"/><ellipse cx="${154 + i * 1.5}" cy="${160 - i * 20}" rx="5" ry="10" transform="rotate(${30 - i * 8} ${154 + i * 1.5} ${160 - i * 20})"/>`).join('')}</g>` : ''}
      ${sagoma(st[4], st[3])}
      ${nastro(oro ? 'ORO' : 'ARGENTO', oro ? '#a86f00' : '#5c6670')}
      <rect x="8" y="210" width="184" height="62" fill="rgba(255,255,255,.55)"/>
      ${testoNome(246, st[4])}${segnaposto(264, st[4])}</svg>`;
  }
  // pilota normale
  return `<svg viewBox="0 0 200 280" xmlns="http://www.w3.org/2000/svg"><defs>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="#1b1b1b"/></linearGradient></defs>
    <rect width="200" height="280" rx="10" fill="#fff"/>
    <rect x="8" y="8" width="184" height="202" rx="5" fill="url(#${id}s)"/>
    <g opacity=".14" stroke="#fff" stroke-width="10">${[0, 1, 2, 3, 4, 5].map(i => `<line x1="${-40 + i * 50}" y1="210" x2="${40 + i * 50}" y2="8"/>`).join('')}</g>
    ${sagoma('#2a2a2a', c2)}
    <rect x="8" y="210" width="184" height="62" fill="#f8f6ee"/>
    <rect x="8" y="207" width="184" height="4" fill="#d8141c"/>
    <text x="22" y="34" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="800" font-style="italic" font-size="16" fill="#fff" opacity=".85">TUTTO F1</text>
    ${testoNome(246, '#1b1b1b')}${segnaposto(264, '#d8141c')}</svg>`;
}

function creaFigurina(f) {
  const el = document.createElement('div');
  const rara = f.tipo === 'oro' || f.tipo === 'argento' || f.tipo === 'casco';
  el.className = 'fig ' + f.tipo + (rara ? ' rara' : '');
  const w = f.tipo === 'casco' ? Math.round(G.CW * 1.1) : G.CW;
  const h = f.tipo === 'casco' ? Math.round(w * 190 / 230) : G.CH;
  el.style.width = w + 'px'; el.style.height = h + 'px';
  el.style.left = (G.cx - w / 2) + 'px'; el.style.top = (G.cy - h / 2) + 'px';
  if (f.tipo === 'casco') el.style.setProperty('--maschera', MASCHERA);
  el.innerHTML = `<div class="inclina">${svgFigurina(f)}${rara ? '<div class="olo"></div>' : ''}<div class="luce${rara ? '' : ' lieve'}"></div>${f.tipo === 'oro' ? '<div class="scintillio"></div>' : ''}</div>`;
  el.dati = f;
  stFig.appendChild(el);
  return el;
}

/* ------------------------------------------------------------------ */
/* La bustina: pezzi che condividono lo stesso disegno                  */
function disegno(retro = false) {
  if (retro) return `<div class="dis retro" style="top:0"><div class="retro-cucitura"></div><div class="dis-righe"></div><div class="retro-testo">5 figurine · Tutto F1</div></div>`;
  return `<div class="dis"><div class="dis-righe"></div><div class="dis-riflesso"></div>
    <div class="dis-testo"><span class="dis-tutto">TUTTO</span><span class="dis-f1">F1</span><span class="dis-linea"></span>
    <span class="dis-sotto">Le figurine dei campioni</span><span class="dis-bollino">5 figurine</span></div></div>`;
}
function pacco(strato) {
  const p = document.createElement('div');
  p.className = 'pacco';
  Object.assign(p.style, { left: G.px + 'px', top: G.py + 'px', width: G.W + 'px', height: G.H + 'px' });
  strato.appendChild(p);
  return p;
}
function pezzo(contenitore, top, altezza, html = disegno()) {
  const z = document.createElement('div');
  z.className = 'pezzo';
  z.style.top = top + 'px'; z.style.height = altezza + 'px';
  z.innerHTML = html;
  z.firstElementChild.style.top = (-top) + 'px';
  contenitore.appendChild(z);
  return z;
}
function interno(contenitore, top, altezza, oro = false) {
  const d = document.createElement('div');
  d.className = 'interno' + (oro ? ' oro' : '');
  d.style.top = top + 'px'; d.style.height = altezza + 'px';
  contenitore.appendChild(d);
  return d;
}
function dito(classe, x, y, corsa = 0) {
  const d = document.createElement('div');
  d.className = 'dito ' + classe;
  d.style.left = (x - 17) + 'px'; d.style.top = (y - 17) + 'px';
  d.style.setProperty('--corsa', corsa + 'px');
  stFronte.appendChild(d);
  return d;
}
function entrata(...pacchi) {
  return Promise.all(pacchi.map(p => anima(p, [{ transform: T(0, -G.h * .7, -12, .9), opacity: 0 }, { transform: T(0, 8, 2, 1), opacity: 1, offset: .7 }, { transform: T(0, 0, 0, 1), opacity: 1 }], { duration: 700 })));
}
function via(...pacchi) {
  return Promise.all(pacchi.map(p => anima(p, [{ transform: getComputedStyle(p).transform === 'none' ? T() : getComputedStyle(p).transform, opacity: 1 }, { transform: T(G.W * .2, G.h * .9, 14, .9), opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.5,0,.8,.4)' }))).then(() => pacchi.forEach(p => p.remove()));
}
function testo(t) { aiuto.textContent = t; }

/* Le figurine escono tutte insieme in pila (dentro la bustina) */
function figurineDentro(contenuto, dy) {
  return contenuto.map((f, i) => {
    const el = creaFigurina(f);
    el.style.transform = T(0, dy + i * 1.5, 0, 1);
    el.style.zIndex = 10 - i;
    return el;
  });
}

/* ------------------------------------------------------------------ */
/* Gestione del dito: un solo gestore per la scena                     */
let gestore = null;
scena.addEventListener('pointerdown', e => { if (gestore && gestore.giu) gestore.giu(e); });
scena.addEventListener('pointermove', e => { if (gestore && gestore.muovi) gestore.muovi(e); inclinaConDito(e); });
window.addEventListener('pointerup', e => { if (gestore && gestore.su) gestore.su(e); });
window.addEventListener('pointercancel', e => { if (gestore && gestore.su) gestore.su(e); });
const locale = e => { const r = scena.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

/* ================================================================== */
/* 1 · STRAPPO: si trascina il dito lungo il bordo alto                */
async function apriStrappo(contenuto) {
  const { W, H, S } = G;
  const retro = pacco(stRetro), fronte = pacco(stFronte);
  interno(retro, S - 5, H - S + 5);
  const corpo = pezzo(fronte, S, H - S);
  const attaccata = pezzo(fronte, 0, S + 2);
  const strappata = pezzo(fronte, 0, S + 2);
  attaccata.querySelector('.dis').insertAdjacentHTML('beforeend', '<div class="dis-tratteggio"></div><div class="dis-forbici">✂</div>');
  strappata.style.clipPath = 'polygon(0 0,0 0,0 0)';
  figurineDentro(contenuto, G.H * .07);
  fronte.classList.add('ombra-pacco');
  await entrata(retro, fronte);

  // profilo fisso dello strappo (frastagliato)
  const passo = 6, prof = [];
  for (let x = 0; x <= W + passo; x += passo) prof.push([x, S - 1 + caso(-3, 3)]);
  let p = 0, attivo = false, partenza = 0, inizioX = 0, ultimoSuono = 0, finito = false;

  const segno = dito('scorre', G.px + 18, G.py + S, W - 40);
  testo('Trascina il dito lungo la linea tratteggiata, da sinistra a destra, per strappare la bustina.');
  scena.dataset.fase = 'pronta';

  function disegnaStrappo() {
    const x = p * W;
    const bordo = prof.filter(q => q[0] <= x).map(q => `${q[0]}px ${q[1]}px`);
    bordo.push(`${x}px ${S}px`);
    strappata.style.clipPath = `polygon(0 0, ${x}px 0, ${bordo.reverse().join(',')}, 0 ${prof[0][1]}px)`;
    attaccata.style.clipPath = `polygon(${x}px 0, ${W}px 0, ${W}px ${S + 2}px, ${x}px ${S + 2}px)`;
    const tagli = prof.filter(q => q[0] <= x).map(q => `${q[0]}px ${q[1] - S + 2}px`);
    corpo.style.clipPath = p > 0 ? `polygon(${tagli.join(',')}, ${x}px 0, ${W}px 0, ${W}px ${H}px, 0 ${H}px)` : '';
    strappata.style.transformOrigin = `${x}px ${S}px`;
    strappata.style.transform = `translateY(${-p * 16}px) rotate(${-p * 22}deg)`;
  }

  return new Promise(fine => {
    async function completa() {
      if (finito) return; finito = true; gestore = null;
      segno.remove(); Suono.strappo(); Suono.fruscio();
      p = 1; disegnaStrappo();
      await anima(strappata, [{ transform: strappata.style.transform, opacity: 1 }, { transform: `translate(${W * .7}px,${-H * .45}px) rotate(-40deg)`, opacity: 0 }], { duration: 550 });
      strappata.remove(); attaccata.remove();
      scena.dataset.fase = 'apertura';
      const figs = [...stFig.children];
      await Promise.all(figs.map((el, i) => anima(el, [{ transform: el.style.transform }, { transform: T(caso(-6, 6), -G.CH * .62 - i * 6, caso(-3, 3), 1) }], { duration: 600, delay: i * 70, easing: 'cubic-bezier(.3,1.4,.5,1)' })));
      await pausa(250);
      via(retro, fronte);
      fine(figs);
    }
    function animaAuto(durata = 1100) {
      const t0 = performance.now();
      const passo = t => { p = Math.min(1, (t - t0) / (durata * V)); disegnaStrappo(); if (Math.random() < .3) Suono.strappo(); if (p < 1) requestAnimationFrame(passo); else completa(); };
      requestAnimationFrame(passo);
    }
    gestore = {
      giu(e) { attivo = true; partenza = performance.now(); inizioX = locale(e).x; segno.style.display = 'none'; },
      muovi(e) {
        if (!attivo) return;
        const nx = Math.max(0, Math.min(1, (locale(e).x - G.px) / W));
        if (Math.abs(locale(e).x - inizioX) < 4) return;
        if (nx > p) {
          p = nx; disegnaStrappo();
          if (p - ultimoSuono > .05) { Suono.strappo(); ultimoSuono = p; }
          if (p > .9) completa();
        }
      },
      su(e) {
        if (!attivo) return; attivo = false;
        const breve = performance.now() - partenza < 300 && Math.abs(locale(e).x - inizioX) < 8;
        if (breve && p < .1) { testo('Prova a trascinare il dito… intanto la apro io!'); animaAuto(); }
      }
    };
    if (AUTO) setTimeout(() => animaAuto(), 400);
  });
}

/* ================================================================== */
/* 2 · BUSTA A VENTAGLIO: si gira, si apre il lembo, escono a ventaglio */
async function apriBusta(contenuto) {
  const { W, H } = G;
  const retro = pacco(stRetro), fronte = pacco(stFronte);
  const faccia = pezzo(fronte, 0, H);
  fronte.classList.add('ombra-pacco');
  await entrata(retro, fronte);
  testo('Tocca la bustina: si gira e si apre come una busta.');
  scena.dataset.fase = 'pronta';
  const segno = dito('tocca', G.cx, G.cy);

  await new Promise(r => { gestore = { giu() { gestore = null; r(); } }; if (AUTO) setTimeout(() => { gestore = null; r(); }, 400); });
  segno.remove(); scena.dataset.fase = 'apertura'; testo(' ');
  // giro (in piano: veloce e leggero sul telefono)
  await anima(fronte, [{ transform: T(0, 0, 0, 1) }, { transform: 'scaleX(0.02) translateY(-6px)' }], { duration: 230, easing: 'ease-in' });
  faccia.innerHTML = disegno(true);
  const lembo = document.createElement('div'); lembo.className = 'lembo'; fronte.appendChild(lembo);
  interno(retro, 4, H - 8);
  figurineDentro(contenuto, H * .06);
  await anima(fronte, [{ transform: 'scaleX(0.02) translateY(-6px)' }, { transform: T(0, 0, 0, 1) }], { duration: 260, easing: 'ease-out' });
  Suono.carta();
  // il lembo si apre all'indietro
  await anima(lembo, [{ transform: 'perspective(500px) rotateX(0deg)', filter: 'brightness(1)' }, { transform: 'perspective(500px) rotateX(180deg)', filter: 'brightness(.55)' }], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' });
  retro.appendChild(lembo);   // ora sta dietro alle figurine
  lembo.style.zIndex = 0;
  const figs = [...stFig.children];
  Suono.fruscio();
  await Promise.all(figs.map((el, i) => anima(el, [{ transform: el.style.transform }, { transform: T(0, -G.CH * .7, 0, 1) }], { duration: 480, delay: i * 60, easing: 'cubic-bezier(.3,0,.3,1)' })));
  via(retro, fronte);
  // ventaglio
  const n = figs.length;
  await Promise.all(figs.map((el, i) => {
    const k = i - (n - 1) / 2;
    return anima(el, [{ transform: el.style.transform }, { transform: T(k * G.CW * .32, -G.CH * .12 + Math.abs(k) * 12, k * 11, .78) }], { duration: 520, delay: 120 + i * 50, easing: 'cubic-bezier(.2,1.3,.4,1)' });
  }));
  await pausa(700);
  return figs;
}

/* ================================================================== */
/* 3 · ACCARTOCCIA: tre tocchi e la bustina diventa una pallina          */
async function apriAccartoccia(contenuto) {
  const { W, H } = G;
  const fronte = pacco(stFronte);
  const faccia = pezzo(fronte, 0, H);
  faccia.insertAdjacentHTML('beforeend', `<svg class="pieghe" viewBox="0 0 100 145" preserveAspectRatio="none"><g stroke="rgba(255,255,255,.55)" stroke-width=".7" fill="none">
    <path d="M5 30 L40 48 L70 35 L96 52"/><path d="M8 90 L35 70 L60 95 L94 80"/><path d="M30 5 L45 60 L38 140"/><path d="M75 8 L62 70 L80 138"/></g>
    <g stroke="rgba(0,0,0,.35)" stroke-width="1" fill="none"><path d="M5 32 L40 50 L70 37 L96 54"/><path d="M8 92 L35 72 L60 97 L94 82"/><path d="M32 5 L47 60 L40 140"/></g></svg>`);
  const pieghe = faccia.querySelector('.pieghe');
  figurineDentro(contenuto, 0).forEach(el => { el.style.transform = T(0, 0, 0, .6); el.style.opacity = 0; });
  fronte.classList.add('ombra-pacco');
  await entrata(fronte);
  testo('Tocca la bustina tre volte per accartocciarla!');
  scena.dataset.fase = 'pronta';
  const segno = dito('tocca', G.cx, G.cy);

  // poligoni sempre più stropicciati (stesso numero di punti: il passaggio è fluido)
  const contorno = [[0, 0], [25, 0], [50, 0], [75, 0], [100, 0], [100, 25], [100, 50], [100, 75], [100, 100], [75, 100], [50, 100], [25, 100], [0, 100], [0, 75], [0, 50], [0, 25]];
  const stropiccia = k => 'polygon(' + contorno.map(([x, y]) => {
    const dx = (50 - x) * k * caso(.05, .2), dy = (50 - y) * k * caso(.05, .2);
    return `${(x + dx).toFixed(1)}% ${(y + dy).toFixed(1)}%`;
  }).join(',') + ')';
  faccia.style.clipPath = stropiccia(0);
  faccia.style.transition = 'clip-path .22s ease-out';

  let tocchi = 0;
  await new Promise(r => {
    const tocca = () => {
      tocchi++; segno.style.display = 'none'; Suono.carta();
      faccia.style.clipPath = stropiccia(tocchi * .9);
      pieghe.style.opacity = Math.min(1, tocchi * .4);
      const sq = [T(0, 0, 0, 1), `scale(${1 - tocchi * .07},${1 - tocchi * .03}) rotate(${(tocchi % 2 ? -1 : 1) * tocchi * 4}deg) skewX(${tocchi * 3}deg)`];
      anima(fronte, [{ transform: sq[0] }, { transform: `scale(${1 - tocchi * .12},${1 - tocchi * .1}) rotate(${(tocchi % 2 ? 1 : -1) * 6}deg)`, offset: .4 }, { transform: sq[1] }], { duration: 300, easing: 'ease-out' });
      if (tocchi >= 3) { gestore = null; setTimeout(r, 320 * V); }
      else testo(['', 'Ancora!', 'Ancora una volta!'][tocchi]);
    };
    gestore = { giu: tocca };
    if (AUTO) { setTimeout(tocca, 400); setTimeout(tocca, 800); setTimeout(tocca, 1200); }
  });
  segno.remove(); scena.dataset.fase = 'apertura'; testo(' ');
  // pallina e scoppio
  faccia.style.transition = 'clip-path .3s ease-in';
  faccia.style.clipPath = 'polygon(46% 40%,52% 38%,58% 44%,60% 52%,55% 60%,48% 61%,42% 55%,41% 47%,44% 43%,47% 41%,53% 40%,57% 47%,58% 55%,51% 59%,45% 57%,43% 49%)';
  await anima(fronte, [{ transform: getComputedStyle(fronte).transform }, { transform: T(0, 0, 200, .8) }], { duration: 320, easing: 'ease-in' });
  Suono.fruscio();
  scoppio(G.cx, G.cy, ['#d8141c', '#ffffff', '#1b1b1b', '#f2c200'], 36, 6);
  anima(fronte, [{ transform: T(0, 0, 200, .8) }, { transform: T(G.w * .35, -G.h * .2, 520, .6), offset: .35 }, { transform: T(G.w * .55, G.h * .7, 700, .5) }], { duration: 900, easing: 'cubic-bezier(.3,0,.7,1)' }).then(() => fronte.remove());
  const figs = [...stFig.children];
  await Promise.all(figs.map((el, i) => {
    const ang = -Math.PI / 2 + (i - 2) * .45, dist = G.h * caso(.28, .36);
    const x = Math.cos(ang) * dist * 1.2, y = Math.sin(ang) * dist;
    return anima(el, [{ transform: T(0, 0, 0, .3), opacity: 0 }, { transform: T(x, y, caso(-40, 40), .75), opacity: 1, offset: .45 }, { transform: T(caso(-8, 8), i * -2, caso(-6, 6), 1), opacity: 1 }],
      { duration: 900, delay: i * 70, easing: 'cubic-bezier(.25,.9,.35,1)' });
  }));
  return figs;
}

/* ================================================================== */
/* 4 · LUCE D'ORO: c'è una figurina d'oro; si tiene premuto e si squarcia */
async function apriSpeciale(contenuto) {
  const { W, H } = G;
  const retro = pacco(stRetro), fronte = pacco(stFronte);
  const meta = Math.round(H * .48);
  const lucein = interno(retro, H * .2, H * .6, true); lucein.style.opacity = 0;
  const sopra = pezzo(fronte, 0, meta), sotto = pezzo(fronte, meta, H - meta);
  figurineDentro(contenuto, 0).forEach(el => { el.style.transform = T(0, 0, 0, .2); el.style.opacity = 0; });
  fronte.classList.add('ombra-pacco');
  scena.classList.add('luce-oro');
  Suono.magia();
  await entrata(retro, fronte);
  scoppio(G.cx, G.cy - H * .3, ['#ffd34d', '#fff3b0', '#ffffff'], 24, 4);
  testo('Questa bustina brilla… Tieni premuto il dito sulla bustina per aprirla.');
  scena.dataset.fase = 'pronta';
  const anello = document.createElement('div'); anello.className = 'anello';
  Object.assign(anello.style, { left: (G.cx - 37) + 'px', top: (G.cy - 37) + 'px' });
  stFronte.appendChild(anello);

  let carica = 0, premuto = false, ultimo = performance.now(), fatto = false;
  await new Promise(r => {
    const giro = t => {
      const dt = Math.min(50, t - ultimo); ultimo = t;
      carica = Math.max(0, Math.min(1, carica + (premuto ? dt / (1300 * V) : -dt / 700)));
      anello.style.setProperty('--carica', carica.toFixed(3));
      const a = carica * 5;
      fronte.style.transform = `translate(${caso(-a, a)}px,${caso(-a, a)}px) rotate(${caso(-a, a) * .3}deg) scale(${1 + carica * .04})`;
      fronte.style.filter = `drop-shadow(0 0 ${carica * 28}px rgba(255,200,60,${.3 + carica * .6}))`;
      if (premuto && Math.random() < carica * .25) scoppio(G.cx + caso(-W / 2, W / 2), G.cy + caso(-H / 2, H / 2), ['#ffd34d', '#ffffff'], 2, 2);
      if (carica >= 1 && !fatto) { fatto = true; gestore = null; r(); return; }
      requestAnimationFrame(giro);
    };
    requestAnimationFrame(giro);
    gestore = { giu() { premuto = true; }, su() { premuto = false; } };
    if (AUTO) setTimeout(() => { premuto = true; }, 400);
  });
  anello.remove(); scena.dataset.fase = 'apertura'; testo(' ');
  fronte.style.transform = ''; fronte.style.filter = '';
  // squarcio di luce
  lucein.style.opacity = 1;
  Suono.fruscio(); Suono.magia();
  scoppio(G.cx, G.cy, ['#ffd34d', '#fff3b0', '#ffffff', '#f3c437'], 90, 9);
  anima(sopra, [{ transform: T() }, { transform: T(-W * .15, -G.h * .55, -28, 1), opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.3,0,.6,1)' });
  anima(sotto, [{ transform: T() }, { transform: T(W * .1, G.h * .6, 18, 1), opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.4,0,.8,.5)' });
  anima(lucein, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.6)' }], { duration: 900, delay: 300 });
  const figs = [...stFig.children];
  await Promise.all(figs.map((el, i) => anima(el, [{ transform: T(0, 0, 0, .2), opacity: 0 }, { transform: T(0, -G.h * .06, (i - 2) * 6, 1.05), opacity: 1, offset: .6 }, { transform: T(caso(-5, 5), i * -2, caso(-4, 4), 1), opacity: 1 }],
    { duration: 900, delay: 200 + i * 110, easing: 'cubic-bezier(.2,.8,.3,1)' })));
  retro.remove(); fronte.remove();
  return figs;
}

/* ================================================================== */
/* Rivelazione comune: una figurina alla volta, le rare per ultime       */
let fuoco = null;
const COLORI_RARA = { oro: '#ffd34d', argento: '#dfe6ee', casco: '#ff6a6f' };
const NOMI_RARA = { oro: "Figurina d'oro!", argento: "Figurina d'argento!", casco: 'Casco speciale!' };

async function rivela(figs) {
  scena.dataset.fase = 'rivela';
  // pila ordinata: la prima da vedere sta in cima
  figs.forEach((el, i) => { el.style.zIndex = 20 - i; });
  await Promise.all(figs.map((el, i) => anima(el, [{ transform: getComputedStyle(el).transform }, { transform: T(i * 2, -i * 3, (i % 2 ? 1 : -1) * i * 1.2, 1) }], { duration: 380, delay: i * 30 })));
  const n = figs.length, slotW = G.w / n;
  const sRiga = Math.min(.42, (slotW * .86) / G.CW);
  let k = 0;
  testo('Tocca la figurina (o scorrila via col dito) per vedere la prossima.');
  if (figs[0].classList.contains('rara')) await attesaRara(figs[0]);
  fuoco = figs[0];

  await new Promise(fine => {
    let x0 = 0, y0 = 0, giu = false, occupato = false;
    gestore = {
      giu(e) { const q = locale(e); x0 = q.x; y0 = q.y; giu = true; },
      async su(e) {
        if (!giu || occupato) return; giu = false;
        const q = locale(e), dx = q.x - x0;
        occupato = true;
        const el = figs[k];
        el.classList.remove('manuale'); el.querySelector('.inclina').style.cssText = '';
        const sx = (k + .5) * slotW - G.cx, sy = G.h - (G.CH * sRiga) / 2 - 10 - G.cy;
        Suono.fruscio();
        await anima(el, [{ transform: getComputedStyle(el).transform }, { transform: T((dx > 0 ? 1 : -1) * 30, -20, dx > 0 ? 8 : -8, 1.02), offset: .25 }, { transform: T(sx, sy, 0, sRiga) }], { duration: 480 });
        el.style.zIndex = 1;
        k++;
        if (k >= n) { gestore = null; fuoco = null; fine(); return; }
        if (figs[k].classList.contains('rara')) await attesaRara(figs[k]);
        fuoco = figs[k];
        occupato = false;
      }
    };
    if (AUTO) {
      const mio = gestore;
      const auto = () => { if (gestore !== mio) return; const ev = { clientX: scena.getBoundingClientRect().left + G.cx, clientY: scena.getBoundingClientRect().top + G.cy }; gestore.giu(ev); gestore.su(ev); setTimeout(auto, 1500 * V); };
      setTimeout(auto, 1700 * V);
    }
  });
  await riepilogo(figs);
}

async function attesaRara(el) {
  const tipo = el.dati.tipo;
  scena.style.setProperty('--alone', COLORI_RARA[tipo]);
  scena.classList.add('attesa');
  // la figurina rara resta coperta un attimo: la pila trema
  el.style.visibility = 'hidden';
  await pausa(tipo === 'oro' ? 900 : 600);
  el.style.visibility = '';
  Suono.rara(tipo);
  annuncio.className = 'annuncio ' + tipo;
  annuncio.textContent = NOMI_RARA[tipo];
  anima(annuncio, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.1)', offset: .3 }, { opacity: 1, transform: 'scale(1)', offset: .8 }, { opacity: 0, transform: 'scale(1)' }], { duration: 1800 });
  scoppio(G.cx, G.cy, tipo === 'oro' ? ['#ffd34d', '#fff3b0', '#ffffff', '#e0a800'] : tipo === 'argento' ? ['#ffffff', '#cfd6dd', '#9fb3c8', '#ffd6f0'] : ['#d8141c', '#ffffff', '#ffd34d'], tipo === 'oro' ? 110 : 60, tipo === 'oro' ? 10 : 7);
  await anima(el, [{ transform: T(0, 30, 0, .4), opacity: 0 }, { transform: T(0, -10, 0, 1.12), opacity: 1, offset: .6 }, { transform: T(0, 0, 0, 1), opacity: 1 }], { duration: 650, easing: 'cubic-bezier(.2,1.4,.4,1)' });
  setTimeout(() => scena.classList.remove('attesa'), 900 * V);
}

async function riepilogo(figs) {
  scena.dataset.fase = 'fine';
  scena.classList.remove('luce-oro');
  const col = 3, s = Math.min(.62, (G.w / col * .9) / G.CW, (G.h / 2 * .86) / G.CH);
  const passoX = G.CW * s * 1.08, passoY = G.CH * s * 1.06;
  const pos = figs.map((el, i) => {
    const riga = i < 3 ? 0 : 1, inRiga = riga ? figs.length - 3 : 3, j = riga ? i - 3 : i;
    return [(j - (inRiga - 1) / 2) * passoX, (riga - .5) * passoY - G.h * .02 + (G.h * .5 - G.cy)];
  });
  await Promise.all(figs.map((el, i) => anima(el, [{ transform: getComputedStyle(el).transform }, { transform: T(pos[i][0], pos[i][1], 0, s) }], { duration: 520, delay: i * 60 })));
  testo('Ecco le tue 5 figurine. Toccane una per guardarla da vicino (e inclina il telefono!).');
  btnAltra.classList.add('pronto');
  let aperta = null;
  gestore = {
    giu(e) {
      const bersaglio = e.target.closest && e.target.closest('.fig');
      if (aperta) {
        const i = figs.indexOf(aperta);
        aperta.classList.remove('manuale'); aperta.querySelector('.inclina').style.cssText = '';
        anima(aperta, [{ transform: getComputedStyle(aperta).transform }, { transform: T(pos[i][0], pos[i][1], 0, s) }], { duration: 380 });
        aperta.style.zIndex = 1; aperta = null; fuoco = null;
        figs.forEach(f => anima(f, [{ opacity: getComputedStyle(f).opacity }, { opacity: 1 }], { duration: 250 })); return;
      }
      if (bersaglio && figs.includes(bersaglio)) {
        aperta = bersaglio; fuoco = bersaglio; aperta.style.zIndex = 50;
        anima(aperta, [{ transform: getComputedStyle(aperta).transform }, { transform: T(0, 0, 0, Math.min(1.2, (G.h * .9) / G.CH)) }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.4,1)' });
        figs.forEach(f => { if (f !== aperta) anima(f, [{ opacity: 1 }, { opacity: .25 }], { duration: 250 }); });
        if (aperta.classList.contains('rara')) Suono.rara(aperta.dati.tipo);
      }
    }
  };
}

/* ------------------------------------------------------------------ */
/* Effetto olografico: dito / mouse e inclinazione del telefono         */
function applicaInclinazione(el, fx, fy) {        // fx, fy tra 0 e 1
  const inc = el.querySelector('.inclina');
  el.classList.add('manuale');
  inc.style.setProperty('--ry', ((fx - .5) * 26).toFixed(2) + 'deg');
  inc.style.setProperty('--rx', ((.5 - fy) * 26).toFixed(2) + 'deg');
  inc.style.setProperty('--px', (fx * 100).toFixed(1) + '%');
  inc.style.setProperty('--py', (fy * 100).toFixed(1) + '%');
  inc.style.setProperty('--gx', (fx * 100).toFixed(1) + '%');
  inc.style.setProperty('--gy', (fy * 100).toFixed(1) + '%');
}
let rafInc = 0;
function inclinaConDito(e) {
  if (!fuoco || rafInc) return;
  const cx = e.clientX, cy = e.clientY;
  rafInc = requestAnimationFrame(() => {
    rafInc = 0; if (!fuoco) return;
    const r = fuoco.getBoundingClientRect();
    const fx = Math.max(0, Math.min(1, (cx - r.left) / r.width)), fy = Math.max(0, Math.min(1, (cy - r.top) / r.height));
    applicaInclinazione(fuoco, fx, fy);
  });
}
let sensore = false;
function attivaSensore() {
  if (sensore) return; sensore = true;
  const ascolta = () => window.addEventListener('deviceorientation', ev => {
    if (!fuoco || ev.gamma == null) return;
    const fx = Math.max(0, Math.min(1, .5 + ev.gamma / 50)), fy = Math.max(0, Math.min(1, .5 + (ev.beta - 45) / 50));
    applicaInclinazione(fuoco, fx, fy);
  });
  // iPhone chiede il permesso; Android no
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then(s => { if (s === 'granted') ascolta(); }).catch(() => {});
  } else ascolta();
}
scena.addEventListener('pointerdown', attivaSensore, { once: true });

/* ------------------------------------------------------------------ */
/* Regia: sceglie l'apertura e avvia                                    */
const APERTURE = { strappo: apriStrappo, busta: apriBusta, accartoccia: apriAccartoccia, speciale: apriSpeciale };
let precedente = null, inCorso = false;
function scegli(conOro) {
  const v = selVers.value;
  if (v !== 'caso') return v;
  if (conOro) return 'speciale';                     // con l'oro: sempre la luce d'oro
  const scelte = ['strappo', 'busta', 'accartoccia'].filter(x => x !== precedente);
  return pesca(scelte);
}
async function nuova() {
  if (inCorso) return;
  inCorso = true;
  btnAltra.classList.remove('pronto');
  gestore = null; fuoco = null;
  stRetro.innerHTML = ''; stFig.innerHTML = ''; stFronte.innerHTML = '';
  scena.className = 'scena'; annuncio.style.opacity = 0;
  geometria();
  const conOro = chkOro.checked || Math.random() < 1 / 8;
  const versione = scegli(conOro);
  precedente = versione;
  scena.dataset.versione = versione;
  // nella versione speciale c'è sempre l'oro; nelle altre l'oro c'è solo se richiesto
  const contenuto = nuovaBustina(versione === 'speciale' || (conOro && selVers.value !== 'caso'));
  try {
    const figs = await APERTURE[versione](contenuto);
    inCorso = false;
    await rivela(figs);
  } catch (err) { inCorso = false; console.error(err); }
}
btnAltra.addEventListener('click', nuova);
selVers.addEventListener('change', nuova);
chkOro.addEventListener('change', nuova);
let ridim = 0;
window.addEventListener('resize', () => { clearTimeout(ridim); ridim = setTimeout(adattaTela, 200); });

window.bustina = { nuova, get fase() { return scena.dataset.fase; } };
nuova();
})();
