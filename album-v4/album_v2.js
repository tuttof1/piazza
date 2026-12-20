/* =====================================================================================================
   TUTTO F1 · ALBUM DI FIGURINE · ALBUM v2 (12/12/2026): tutte le 82 pagine, pagine e figurine di misura fissa, sfondi a tema
   Dati: dati_album_v2.js (copia di dati_album_v1.js) (generato da script/album/piano_album_v1.py). Progressi salvati in localStorage.
   ===================================================================================================== */
(function () {
'use strict';
var P = window.ALBUM_PIANO;
var CHIAVE = 'tuttof1_album_v4';
var PROTO = P.pagine.map(function (p) { return p.id; });

/* ---------- indici ---------- */
var PAG_ID = {}, PAG_NUM = {}, FIG = {}, PAG_DI = {};
P.pagine.forEach(function (p) {
  PAG_ID[p.id] = p; PAG_NUM[p.pagina] = p;
  p.figurine.forEach(function (f) { FIG[f.n] = f; PAG_DI[f.n] = p; });
});
var PAGINE = PROTO.map(function (id) { return PAG_ID[id]; });
var POOL = [];
PAGINE.forEach(function (p) { p.figurine.forEach(function (f) { POOL.push(f.n); }); });
var POOL_ORO = POOL.filter(function (n) { return FIG[n].tipo === 'oro'; });
var POOL_ARG = POOL.filter(function (n) { return FIG[n].tipo === 'argento'; });
var POOL_CAS = POOL.filter(function (n) { return FIG[n].categoria === 'casco'; });
var POOL_NOR = POOL.filter(function (n) { var f = FIG[n]; return f.tipo === 'normale' && f.categoria !== 'casco'; });

/* ---------- stato salvato ---------- */
var S = { attaccate: {}, mano: [], doppioni: {}, pacchetti: 4, aperti: 0, pagina: 'benvenuto' };
try {
  var salv = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
  if (salv && typeof salv === 'object') { for (var k in S) if (k in salv) S[k] = salv[k]; }
} catch (e) { /* localStorage non disponibile: si gioca senza salvare */ }
function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(S)); } catch (e) { /* niente */ } }

/* ---------- utilità ---------- */
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function caso(a) { return a[Math.floor(Math.random() * a.length)]; }
function svgUri(s) { return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); }
var avvisoT;
function avviso(t) { var a = $('#avviso'); a.textContent = t; a.classList.add('si'); clearTimeout(avvisoT); avvisoT = setTimeout(function () { a.classList.remove('si'); }, 2600); }
function desktop() { return window.matchMedia('(min-width:900px)').matches; }

/* ---------- disegni segnaposto (SVG): nessun disegno finge di essere una vettura o una persona vera ---------- */
var AUTO_PATH = 'M8 60 L34 54 L64 52 L86 42 L104 40 L112 31 L124 31 L130 42 L150 46 L172 46 L176 30 L194 30 L194 58 L178 62 L20 66 Z';
function svgAuto(colore) {
  colore = colore || '#77705f';
  return '<svg viewBox="0 0 200 90" xmlns="http://www.w3.org/2000/svg"><ellipse cx="100" cy="78" rx="88" ry="5" fill="rgba(0,0,0,.12)"/>' +
    '<path d="' + AUTO_PATH + '" fill="' + colore + '"/><circle cx="118" cy="33" r="6" fill="#3d3a33"/>' +
    '<circle cx="46" cy="64" r="13" fill="#2a2a28"/><circle cx="46" cy="64" r="5" fill="#9a9384"/><circle cx="162" cy="64" r="14" fill="#2a2a28"/><circle cx="162" cy="64" r="5" fill="#9a9384"/>' +
    '<text x="100" y="18" text-anchor="middle" font-family="Barlow,Arial" font-size="10" fill="#8b8576" font-style="italic">segnaposto</text></svg>';
}
function svgPersona() {
  return '<svg viewBox="0 0 120 150" xmlns="http://www.w3.org/2000/svg"><rect width="120" height="150" fill="#ece6d6"/>' +
    '<circle cx="60" cy="56" r="24" fill="#9e9686"/><path d="M14 150 C18 104 40 90 60 90 C80 90 102 104 106 150 Z" fill="#9e9686"/>' +
    '<text x="60" y="18" text-anchor="middle" font-family="Barlow,Arial" font-size="10" fill="#8b8576" font-style="italic">segnaposto</text></svg>';
}
function svgSorpasso(inc) {
  var a = '<g transform="translate(14,34) scale(.62)"><path d="' + AUTO_PATH + '" fill="#2f5d8a"/><circle cx="46" cy="64" r="13" fill="#222"/><circle cx="162" cy="64" r="14" fill="#222"/></g>';
  var b = '<g transform="translate(70,62) scale(.62)"><path d="' + AUTO_PATH + '" fill="#b3261e"/><circle cx="46" cy="64" r="13" fill="#222"/><circle cx="162" cy="64" r="14" fill="#222"/></g>';
  var seg = inc ? '<path d="M128 52 l8 -14 l4 12 l12 -8 l-4 14 l14 2 l-12 8 l8 10 l-14 -2" fill="#ffcf33" stroke="#8a5a00" stroke-width="2"/>'
                : '<path d="M60 30 h70 l-10 -8 M130 30 l-10 8" fill="none" stroke="#d8141c" stroke-width="4" stroke-linecap="round"/>';
  return '<svg viewBox="0 0 200 130" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="130" fill="#e3ddcc"/><rect y="96" width="200" height="34" fill="#9d978a"/>' +
    '<path d="M0 112 h200" stroke="#fff" stroke-width="2" stroke-dasharray="12 10"/>' + a + b + seg +
    '<text x="100" y="16" text-anchor="middle" font-family="Barlow,Arial" font-size="10" fill="#8b8576" font-style="italic">segnaposto</text></svg>';
}
function svgStemma() {
  return '<svg viewBox="0 0 120 160" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="go" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d77a"/><stop offset=".5" stop-color="#c9a227"/><stop offset="1" stop-color="#8a6a12"/></linearGradient></defs>' +
    '<rect width="120" height="160" fill="#fffdf6"/><path d="M60 14 L104 30 L100 96 C96 124 78 138 60 148 C42 138 24 124 20 96 L16 30 Z" fill="url(#go)" stroke="#6d520c" stroke-width="2"/>' +
    '<path d="M60 26 L94 38 L91 94 C88 116 74 128 60 136 C46 128 32 116 29 94 L26 38 Z" fill="#d8141c"/>' +
    '<text x="60" y="78" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow" font-weight="800" font-style="italic" font-size="26" fill="#fff">TUTTO</text>' +
    '<text x="60" y="110" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow" font-weight="800" font-style="italic" font-size="34" fill="#ffe27a">F1</text></svg>';
}
function svgPistaVuota(nome) {
  return '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="34" fill="none" stroke="#b9b29f" stroke-width="5" stroke-dasharray="7 6"/>' +
    '<text x="50" y="47" text-anchor="middle" font-family="Barlow,Arial" font-size="8.5" fill="#8b8576" font-style="italic">sagoma</text><text x="50" y="58" text-anchor="middle" font-family="Barlow,Arial" font-size="8.5" fill="#8b8576" font-style="italic">da inserire</text></svg>';
}
var SCENA = svgUri('<svg viewBox="0 0 400 300" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cc3dc"/><stop offset="1" stop-color="#e8e1cc"/></linearGradient></defs>' +
  '<rect width="400" height="300" fill="url(#c)"/><circle cx="330" cy="58" r="26" fill="#f7e7a8"/>' +
  '<path d="M0 150 C80 120 160 140 230 125 C300 112 350 130 400 120 V190 H0 Z" fill="#8aa37a"/>' +
  '<rect x="20" y="112" width="170" height="56" fill="#b9ad93"/><rect x="20" y="104" width="170" height="10" fill="#d8141c"/>' +
  [0, 1, 2, 3, 4, 5, 6].map(function (i) { return '<rect x="' + (28 + i * 23) + '" y="122" width="16" height="38" fill="#8d8270"/>'; }).join('') +
  '<path d="M0 205 C120 185 260 200 400 182 V300 H0 Z" fill="#7f7a70"/><path d="M0 228 C120 210 260 224 400 206" stroke="#fff" stroke-width="3" stroke-dasharray="18 14" fill="none"/>' +
  '<g transform="translate(40,212) scale(.7)"><path d="' + AUTO_PATH + '" fill="#9b111e"/><circle cx="46" cy="64" r="13" fill="#222"/><circle cx="162" cy="64" r="14" fill="#222"/></g>' +
  '<g transform="translate(200,196) scale(.62)"><path d="' + AUTO_PATH + '" fill="#2a5d3a"/><circle cx="46" cy="64" r="13" fill="#222"/><circle cx="162" cy="64" r="14" fill="#222"/></g>' +
  '<rect x="352" y="150" width="4" height="60" fill="#444"/><g transform="translate(356,150)">' +
  [0, 1, 2, 3].map(function (r) { return [0, 1, 2, 3].map(function (c) { return '<rect x="' + c * 8 + '" y="' + r * 6 + '" width="8" height="6" fill="' + ((r + c) % 2 ? '#fff' : '#111') + '"/>'; }).join(''); }).join('') + '</g>' +
  '<text x="200" y="285" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow" font-size="15" fill="#fff" font-weight="700" letter-spacing="2">SCENA DA DEFINIRE · SEGNAPOSTO</text></svg>');

/* ---------- forma di una figurina ---------- */
function forma(f) {
  return f.forma;
}
function sagomaImg(f) { return f.forma === 'casco' || (f.forma === 'pista' && !!f.img); }
function sagomata(f) { return f.forma === 'casco' || f.forma === 'pista'; }

/* ---------- la figurina (fronte e retro) ---------- */
function fronteHtml(f) {
  var nome = '<div class="fig-nome">' + esc(f.titolo) + (f.sotto && f.categoria !== 'puzzle' ? '<small>' + esc(f.sotto) + '</small>' : '') + '</div>';
  var rara = f.tipo === 'oro' ? '<span class="etichetta-rara">ORO</span>' : f.tipo === 'argento' ? '<span class="etichetta-rara">ARGENTO</span>' : '';
  var img;
  switch (f.categoria) {
    case 'campione':
      return '<div class="fig-in fig-campione">' + rara + '<div class="fig-img">' +
        '<img class="fc-casco" src="img/casco_' + esc(f.pilota) + '.webp" alt="">' +
        (f.img ? '<img class="fc-auto" src="' + esc(f.img) + '" alt="">' : '<span class="fc-auto" style="height:22%;display:block">' + svgAuto() + '</span>') +
        '</div><div class="fig-nome">' + esc(f.titolo) + '<small>' + esc(f.sotto) + '</small></div></div>';
    case 'puzzle':
      var pos = ['0% 0%', '100% 0%', '0% 100%', '100% 100%'][f.pezzo || 0];
      return '<div class="fig-in" style="background:url(\'' + SCENA + '\') ' + pos + '/200% 200% no-repeat"></div>';
    case 'personaggio': img = svgPersona(); break;
    case 'sorpasso': img = svgSorpasso(false); break;
    case 'incidente': img = svgSorpasso(true); break;
    case 'stemma': img = svgStemma(); break;
    default: img = f.img ? '<img src="' + esc(f.img) + '" alt="">' : svgAuto();
  }
  var or = (forma(f) !== 'verticale') ? ' fig-orizz' : '';
  return '<div class="fig-in' + or + '">' + rara + '<div class="fig-img">' + img + '</div>' + nome + '</div>';
}
function creaCarta(f, opz) {
  opz = opz || {};
  var c = el('div', 'carta'), sag = sagomata(f) && !f.carta;
  if (sag) c.classList.add('sagoma');
  if (f.carta) c.classList.add('carta-piena');
  if (f.forma === 'pista' && !f.img && !f.carta) c.classList.add('pista-fig');
  if (f.forma === 'pista' && f.img) c.classList.add('pista-sag');
  var fronte, retro;
  if (f.carta) {
    fronte = '<div class="faccia fronte piena"><img src="' + esc(f.carta) + '" alt="' + esc(f.titolo) + '"></div>';
    retro = '<div class="faccia retro fig"><div class="retro-in"><span class="retro-n">' + f.n + '</span></div></div>';
  } else if (sagomaImg(f)) {
    fronte = '<div class="faccia fronte"><img class="forma" src="' + esc(f.img) + '" alt="' + (f.forma === 'casco' ? 'Casco di ' : 'Pista di ') + esc(f.titolo) + '"></div>';
    retro = '<div class="faccia retro"><div class="retro-forma" style="-webkit-mask-image:url(\'' + esc(f.img) + '\');mask-image:url(\'' + esc(f.img) + '\')"></div><span class="retro-n">' + f.n + '</span></div>';
  } else if (f.forma === 'pista') {
    fronte = '<div class="faccia fronte">' + (f.img ? '<img class="forma" src="' + esc(f.img) + '" alt="Pista di ' + esc(f.titolo) + '">' : svgPistaVuota()) +
      '<span class="pista-nome">' + esc(f.titolo) + '</span></div>';
    retro = '<div class="faccia retro" style="display:flex;align-items:center;justify-content:center"><span class="retro-n" style="font:800 40px var(--fid)">' + f.n + '</span></div>';
  } else {
    fronte = '<div class="faccia fronte fig ' + (f.tipo !== 'normale' ? f.tipo : '') + '">' + fronteHtml(f) + '</div>';
    retro = '<div class="faccia retro fig"><div class="retro-in"><span class="retro-n">' + f.n + '</span></div></div>';
  }
  c.innerHTML = '<div class="carta-in">' + fronte + retro + '</div>';
  if (opz.girata) c.classList.add('girata');
  if (opz.pellicola) {
    var pe = el('div', 'pellicola', '<span>Togli la pellicola</span>');
    c.appendChild(pe);
  }
  c.dataset.n = f.n;
  return c;
}

/* ---------- posto sull'album ---------- */
function postoHtml(f, opz) {
  opz = opz || {};
  var fm = forma(f);
  var box = el('div', 'posto-box');
  var p = el('div', 'posto ' + fm + (f.forma === 'pista' && f.img ? ' pista-sag' : ''));
  p.dataset.n = f.n;
  p.setAttribute('role', 'button');
  p.setAttribute('aria-label', 'Posto della figurina ' + f.n);
  if (sagomaImg(f)) p.innerHTML = '<div class="ombra-forma" style="-webkit-mask-image:url(\'' + esc(f.img) + '\');mask-image:url(\'' + esc(f.img) + '\')"></div>';
  riempiPosto(p, f);
  box.appendChild(p);
  if (!opz.senzaDida) box.appendChild(didaHtml(f, opz));
  return box;
}
function riempiPosto(p, f) {
  var a = S.attaccate[f.n];
  $$('.attaccata,.vuoto-n', p).forEach(function (x) { x.remove(); });
  if (a) {
    p.classList.add('pieno');
    var w = el('div', 'attaccata');
    w.style.transform = 'translate(' + a[1] + 'px,' + a[2] + 'px) rotate(' + a[0] + 'deg)';
    w.appendChild(creaCarta(f));
    p.appendChild(w);
  } else {
    p.classList.remove('pieno');
    p.appendChild(el('span', 'vuoto-n', String(f.n)));
  }
}
function didaHtml(f, opz) {
  var d = el('div', 'dida');
  if (opz && opz.corta) { d.innerHTML = '<span class="n">' + f.n + '</span><b>' + esc(f.titolo) + '</b>'; return d; }
  var h = '<span class="n">' + f.n + '</span><b>' + esc(f.titolo) + '</b>';
  if (f.data) h += '<span class="meta">' + esc(f.data) + ' · ' + esc(f.gara) + '</span>';
  else if (f.categoria === 'campione') h += '<span class="meta">' + esc(f.sotto) + (f.tipo !== 'normale' ? ' · ' + f.tipo : '') + '</span>';
  var dd = f.didascalia || '';
  if (dd.indexOf(f.titolo) === 0) dd = dd.slice(f.titolo.length).replace(/^[:,]\s*/, '');
  if (dd) dd = dd.charAt(0).toUpperCase() + dd.slice(1);
  if (f.categoria !== 'puzzle') h += ' ' + esc(dd);
  if (f.certezza === 'probabile') h += '<span class="incerto">dato probabile (una fonte)</span>';
  if (f.certezza === 'da verificare') h += '<span class="incerto">da verificare</span>';
  d.innerHTML = h;
  return d;
}

/* ---------- le pagine (v2: tutte della stessa misura, sfondi a tema) ---------- */
/* Epoche (scelta di Luca, 11/12/2026). Sfondo null = segnaposto finché Luca non manda il suo. */
var EPOCHE = {
  e50: { nome: "Anni '50 e '60", sfondo: 'img/sfondo_anni50_60.webp' },
  e70: { nome: "Anni '70", sfondo: 'img/sfondo_anni70.webp' },
  e80: { nome: "Anni '80 e '90", sfondo: null },
  e00: { nome: 'Anni 2000', sfondo: null },
  eib: { nome: 'Era ibrida', sfondo: 'img/sfondo_ibrida.webp' }
};
var SFONDI_SPECIALI = { caschi: null, benvenuto: null, personaggi: null, trofei: null };
/* il capitolo 2010 va con gli anni 2000 (pagina Vettel-Rosberg: scelta di Luca) */
function epocaDi(p) {
  var d = p.decennio;
  if (d <= 1960) return 'e50';
  if (d === 1970) return 'e70';
  if (d <= 1990) return 'e80';
  if (d <= 2010) return 'e00';
  return 'eib';
}
function nomeDec(d) { return d >= 2000 ? 'Anni ' + d : "Anni '" + String(d).slice(2); }
function sfondoHtml(src, nomeProvv) {
  if (src) return '<img class="sfondo" src="' + esc(src) + '" alt="">';
  return '<div class="sfondo provv"><span>Sfondo provvisorio · ' + esc(nomeProvv) + '</span></div>';
}
function boxFisso(f, opz) {
  var b = postoHtml(f, opz);
  b.classList.add(f.categoria === 'puzzle' ? 'fb-puzzle' : 'fb-' + forma(f));
  return b;
}
function cartiglio(titolo, sopra) {
  return '<div class="cartiglio">' + (sopra ? '<small>' + esc(sopra) + '</small>' : '') + '<h2>' + esc(titolo) + '</h2></div>';
}
/* didascalia corta per la figurina del campione: solo dati presi dal piano */
function didaCampione(f) {
  var d = el('div', 'dida dida-c');
  var riga2 = '', m;
  if (f.riga) { riga2 = f.riga; } else if ((m = f.didascalia.match(/^Campione del mondo (.+?) con /))) {
    var anni = m[1].match(/\d{4}/g) || [];
    var fila = anni.length > 1 && anni.every(function (a, i) { return i === 0 || +a === +anni[i - 1] + 1; });
    riga2 = fila ? 'Campione ' + anni[0] + '-' + anni[anni.length - 1].slice(2)
      : anni.length > 2 ? anni.length + ' titoli (' + anni[0] + '-' + anni[anni.length - 1].slice(2) + ')' : anni.length === 2 ? 'Campione ' + anni[0] + " e '" + anni[1].slice(2) : 'Campione ' + m[1];
  } else if ((m = f.didascalia.match(/^Con (?:la |lo |l')?.+? nel (\d{4})(?:-(\d{4}))?/))) {
    riga2 = 'In squadra ' + m[1] + (m[2] && m[2] !== m[1] ? '-' + m[2].slice(2) : '');
  }
  d.innerHTML = '<div class="dc-testa"><b>' + esc(f.titolo) + '</b></div>' +
    '<span class="dc-sq">' + esc(f.sotto) + '</span>' + (riga2 ? '<span class="dc-r">' + esc(riga2) + '</span>' : '');
  return d;
}
/* didascalia in riquadro per le altre pagine (testo del piano, niente aggiunte) */
function didaBox(f, lunga) {
  var d = el('div', 'dida dida-box' + (lunga ? ' lunga' : ''));
  var h = '<div class="db-testa"><span class="n">' + f.n + '</span><b>' + esc(f.titolo) + '</b></div>';
  if (f.data) h += '<span class="meta">' + esc(f.data) + ' · ' + esc(f.gara) + '</span>';
  var dd = f.didascalia || '';
  if (dd.indexOf(f.titolo) === 0) dd = dd.slice(f.titolo.length).replace(/^[:,]\s*/, '');
  if (dd) dd = dd.charAt(0).toUpperCase() + dd.slice(1);
  if (f.categoria !== 'puzzle' && dd) h += '<span class="db-t">' + esc(dd) + '</span>';
  if (f.certezza === 'probabile') h += '<span class="incerto">dato probabile (una fonte)</span>';
  if (f.certezza === 'da verificare') h += '<span class="incerto">da verificare</span>';
  d.innerHTML = h;
  return d;
}
/* riquadro informazioni: i titoli della pagina, anno per anno, con il GP che li ha decisi */
function riquadroTitoli(p) {
  var righe = [];
  p.figurine.forEach(function (f) {
    f.didascalia.split(' · ').concat(f.titoli_extra || []).forEach(function (pz) {
      var m = pz.match(/(\d{4}): titolo deciso al (.+)$/);
      if (m && !righe.some(function (r) { return r.anno === +m[1]; })) righe.push({ anno: +m[1], pil: f.titolo, gp: m[2].replace(/\.$/, '') });
    });
  });
  righe.sort(function (a, b) { return a.anno - b.anno; });
  if (!righe.length) return '';
  return '<div class="riquadro' + (righe.length > 6 ? ' r3' : '') + '"><div class="rq-tit">I titoli di questa pagina</div><ul>' + righe.map(function (r) {
    return '<li><b>' + r.anno + '</b><span>' + esc(r.pil) + '</span><small>deciso al ' + esc(r.gp) + '</small></li>';
  }).join('') + '</ul></div>';
}
function riquadroCapitolo(p) {
  var cap = P.pagine.filter(function (x) { return x.decennio === p.decennio && x.id !== p.id; });
  return '<div class="riquadro rq-cap"><div class="rq-tit">In questo capitolo</div><ul>' + cap.map(function (x) {
    return '<li><b>' + x.pagina + '</b><span>' + esc(x.titolo.split(' · ')[0]) + '</span></li>';
  }).join('') + '</ul></div>';
}
function renderPagina(p, lato) {
  var pg = el('article', 'pagina ' + (lato || 'sola') + ' p-' + p.tipo_pagina);
  pg.dataset.id = p.id;
  var t = p.titolo.split(' · ')[0];
  var g, i, strato = el('div', 'strato');
  var ep = p.decennio ? epocaDi(p) : null;
  if (ep && p.tipo_pagina !== 'squadra') {
    pg.classList.add('ep-' + ep);
    pg.insertAdjacentHTML('afterbegin', sfondoHtml(EPOCHE[ep].sfondo, EPOCHE[ep].nome));
  }
  var dec = p.decennio ? nomeDec(p.decennio) : '';
  switch (p.tipo_pagina) {
    case 'benvenuto':
      pg.classList.add('ep-spec');
      pg.insertAdjacentHTML('afterbegin', sfondoHtml(SFONDI_SPECIALI.benvenuto, 'benvenuto'));
      strato.innerHTML = '<div class="cartiglio bv-tit"><small>L\'album delle figurine</small><h2>TUTTO <span>F1</span></h2></div>' +
        '<p class="bv-testo">Settantasette stagioni di Formula 1 in ' + P.totale + ' figurine: campioni del mondo, scuderie, vetture, piste, sorpassi, caschi e trofei. Ogni decennio ha il suo capitolo, sempre con lo stesso ordine.</p>';
      strato.appendChild(boxFisso(p.figurine[0], { senzaDida: true }));
      strato.insertAdjacentHTML('beforeend', '<div class="riquadro bv-uso"><div class="rq-tit">Come si usa</div><ol>' +
        '<li>Apri un pacchetto: dentro ci sono 5 figurine. I pacchetti si vincono con i giochi.</li>' +
        '<li>Togli la pellicola e gira la figurina: sul retro c\'è solo il numero.</li>' +
        '<li>Cerca il posto sfogliando l\'album, oppure tocca «Vai al posto».</li>' +
        '<li>Tocca il posto giusto per attaccarla. I doppioni si scambiano col computer.</li></ol></div>');
      break;
    case 'apertura':
      strato.innerHTML = '<div class="cartiglio ap-tit"><small>' + p.decennio + ' – ' + (p.decennio + 9) + ' · il capitolo</small><h2>' + esc(dec) + '</h2></div>';
      if (p.figurine.length) {
        var pz = el('div', 'puzzle-v2');
        p.figurine.forEach(function (f) { pz.appendChild(boxFisso(f, { senzaDida: true })); });
        strato.appendChild(pz);
        strato.insertAdjacentHTML('beforeend', '<div class="dida dida-box puzzle-dida"><div class="db-testa"><span class="n">' + p.figurine[0].n + '–' + p.figurine[p.figurine.length - 1].n +
          '</span><b>Grande scena in quattro pezzi</b></div><span class="db-t">' + (p.figurine[0].carta && p.figurine[0].scena ? esc(p.figurine[0].scena) : 'La foto d\'epoca è da scegliere: qui c\'è un disegno segnaposto.') + '</span></div>');
      }
      strato.insertAdjacentHTML('beforeend', riquadroCapitolo(p));
      break;
    case 'campioni':
      strato.innerHTML = cartiglio(t, EPOCHE[ep].nome);
      var n = p.figurine.length;
      g = el('div', 'griglia-c ' + (n <= 4 ? 'c2' : n <= 6 ? 'c3' : 'c4'));
      p.figurine.forEach(function (f) {
        var b = boxFisso(f, { senzaDida: true });
        b.appendChild(didaCampione(f));
        g.appendChild(b);
      });
      strato.appendChild(g);
      strato.insertAdjacentHTML('beforeend', riquadroTitoli(p));
      break;
    case 'squadra':
      pg.style.setProperty('--sq0', p.colori[0]);
      pg.style.setProperty('--sq1', p.colori[1]);
      var primo = p.figurine[0];
      strato.innerHTML = '<div class="sq-testa">' + (p.logo ? '<img class="sq-logo" src="' + esc(p.logo) + '" alt="Logo ' + esc(t) + '">' : '') +
        '<div><div class="sq-nome">' + esc(t) + '</div><div class="sq-dati">' + esc(primo.didascalia) + '</div></div></div>';
      var r1 = el('div', 'sq-r1'), r2 = el('div', 'sq-r2');
      p.figurine.forEach(function (f) { (f.categoria === 'vettura' ? r2 : r1).appendChild(boxFisso(f)); });
      if (r2.children.length > 3) r2.classList.add('sq-r2-2');
      var campioni = (P.albo || []).filter(function (a) { return a.squadra === t; });
      if (campioni.length) {
        var per = {}, ord = [];
        campioni.forEach(function (a) { if (!per[a.pilota]) { per[a.pilota] = []; ord.push(a.pilota); } per[a.pilota].push(a.anno); });
        r1.insertAdjacentHTML('beforeend', '<div class="riquadro sq-rq' + (ord.length > 6 ? ' fitto' : '') + '"><div class="rq-tit">Campioni del mondo con la ' + esc(t) + '</div><ul>' +
          ord.map(function (k) { return '<li><span>' + esc(k) + '</span><b>' + per[k].join(', ') + '</b></li>'; }).join('') + '</ul></div>');
      } else {
        r1.insertAdjacentHTML('beforeend', '<div class="riquadro sq-rq"><div class="rq-tit">' + esc(t) + '</div><p class="sq-nessuno">Nessun pilota è diventato campione del mondo con questa squadra.</p></div>');
      }
      strato.appendChild(r1);
      strato.appendChild(r2);
      break;
    case 'scuderie':
      strato.innerHTML = cartiglio(t, dec);
      g = el('div', 'griglia-o');
      p.figurine.forEach(function (f) { var b = boxFisso(f, { senzaDida: true }); b.appendChild(didaBox(f)); g.appendChild(b); });
      strato.appendChild(g);
      if (p.stampati.length) {
        var h = '<div class="riquadro nonconv-v2"><div class="rq-tit">Non convocati</div><div class="nc-griglia">';
        p.stampati.forEach(function (s) {
          h += '<div class="nc"><svg viewBox="0 0 200 90"><path d="' + AUTO_PATH + '" fill="currentColor" opacity=".45"/></svg><div><b>' + esc(s.nome) + '</b><small>debutto ' + esc(s.debutto) + ' · ' + esc(s.gp) + ' GP · ' + (s.punti === 'sì' ? 'a punti' : 'mai a punti') + '</small></div></div>';
        });
        h += '</div>';
        var mai = p.stampati.filter(function (s) { return s.punti !== 'sì'; }).map(function (s) { return s.nome; });
        if (mai.length) h += '<p class="nc-frase">Debuttarono anche ' + esc(mai.slice(0, -1).join(', ') + (mai.length > 1 ? ' e ' : '') + mai[mai.length - 1]) + ', senza mai arrivare a punti.</p>';
        strato.insertAdjacentHTML('beforeend', h + '</div>');
      }
      break;
    case 'curiose':
    case 'sorpassi':
      strato.innerHTML = cartiglio(t, dec);
      var el2 = el('div', 'righe-o n' + p.figurine.length);
      p.figurine.forEach(function (f) {
        var r = el('div', 'riga-o');
        r.appendChild(boxFisso(f, { senzaDida: true }));
        var d = didaBox(f, true);
        if (p.tipo_pagina === 'sorpassi') d.insertAdjacentHTML('afterbegin', '<span class="tag' + (f.categoria === 'incidente' ? ' inc' : '') + '">' + (f.categoria === 'incidente' ? 'Incidente' : 'Sorpasso') + '</span>');
        r.appendChild(d);
        el2.appendChild(r);
      });
      strato.appendChild(el2);
      break;
    case 'piste':
      if (p.sfondo && p.sfondo.img) pg.insertAdjacentHTML('afterbegin', '<img class="sfondo-pista-v2" src="' + esc(p.sfondo.img) + '" alt="">');
      var sf = pg.querySelector('.sfondo'); if (sf) pg.insertBefore(sf, pg.firstChild);
      strato.innerHTML = cartiglio(t, dec);
      g = el('div', 'griglia-p n' + p.figurine.length);
      p.figurine.forEach(function (f) { var b = boxFisso(f, { senzaDida: true }); b.appendChild(didaBox(f)); g.appendChild(b); });
      strato.appendChild(g);
      if (p.sfondo && p.sfondo.nota) strato.insertAdjacentHTML('beforeend', '<p class="nota-pista">' + esc(p.sfondo.nota) + '</p>');
      break;
    case 'personaggi':
      pg.classList.add('ep-spec');
      pg.insertAdjacentHTML('afterbegin', sfondoHtml(SFONDI_SPECIALI.personaggi, 'chi comanda'));
      strato.innerHTML = cartiglio(t, 'I personaggi');
      var rp = el('div', 'righe-o righe-v');
      p.figurine.forEach(function (f) { var r = el('div', 'riga-o'); r.appendChild(boxFisso(f, { senzaDida: true })); r.appendChild(didaBox(f, true)); rp.appendChild(r); });
      strato.appendChild(rp);
      break;
    case 'trofei':
      pg.classList.add('ep-spec');
      pg.insertAdjacentHTML('afterbegin', sfondoHtml(SFONDI_SPECIALI.trofei, 'trofei'));
      strato.innerHTML = cartiglio(t, 'I trofei più belli');
      g = el('div', 'griglia-c c4 trofei-g');
      p.figurine.forEach(function (f) { var b = boxFisso(f, { senzaDida: true }); var d = el('div', 'dida dida-box corta'); d.innerHTML = '<div class="db-testa"><span class="n">' + f.n + '</span><b>' + esc(f.titolo) + '</b></div>'; b.appendChild(d); g.appendChild(b); });
      strato.appendChild(g);
      break;
    case 'caschi':
      var primaP = p.id === 'caschi_1';
      pg.classList.add('ep-spec');
      pg.insertAdjacentHTML('afterbegin', sfondoHtml(SFONDI_SPECIALI.caschi, 'caschi'));
      strato.innerHTML = cartiglio('Lo scaffale dei caschi', primaP ? 'Un casco per ogni campione del mondo' : 'Seconda parte · un casco per ogni campione');
      var sc = el('div', 'scaffale');
      for (i = 0; i < p.figurine.length; i += 3) {
        var rip = el('div', 'ripiano');
        p.figurine.slice(i, i + 3).forEach(function (f) { rip.appendChild(boxFisso(f, { corta: true })); });
        sc.appendChild(rip);
      }
      strato.appendChild(sc);
      break;
  }
  pg.appendChild(strato);
  pg.insertAdjacentHTML('beforeend', '<span class="num-pag">' + p.pagina + '</span>');
  return pg;
}
function paginaAssente(num, lato) {
  var pg = el('article', 'pagina assente ' + lato);
  if (num === 0) { pg.innerHTML = '<p><b>TUTTO F1</b>Album di figurine · 1950–2026</p>'; return pg; }
  var p = PAG_NUM[num];
  pg.innerHTML = '<p><b>Pagina ' + num + '</b>' + esc(p ? p.titolo : '') + '<br>Non è nel prototipo: c\'è nel piano completo.</p><span class="num-pag">' + num + '</span>';
  return pg;
}

/* ---------- navigazione nel libro ---------- */
var pos = 0; // telefono: indice in PAGINE; computer: indice in DOPPIE
var DOPPIE = [];
PAGINE.forEach(function (p) { var s = Math.floor(p.pagina / 2); if (DOPPIE.indexOf(s) < 0) DOPPIE.push(s); });
DOPPIE.sort(function (a, b) { return a - b; });
var modoDesk = desktop();
function posDaPagina(id) {
  var p = PAG_ID[id];
  if (modoDesk) return Math.max(0, DOPPIE.indexOf(Math.floor(p.pagina / 2)));
  return Math.max(0, PAGINE.indexOf(p));
}
function paginaCorrente() {
  if (!modoDesk) return PAGINE[pos].id;
  var s = DOPPIE[pos], q = PAGINE.filter(function (p) { return Math.floor(p.pagina / 2) === s; });
  return q[0].id;
}
function totale() { return modoDesk ? DOPPIE.length : PAGINE.length; }
function disegnaLibro() {
  var libro = $('#libro');
  libro.innerHTML = '';
  if (!modoDesk) {
    libro.appendChild(renderPagina(PAGINE[pos], 'sola'));
    $('#libro-dove').innerHTML = 'Pagina ' + PAGINE[pos].pagina + ' di ' + P.pagine.length + '<small>' + esc(PAGINE[pos].sezione) + '</small>';
  } else {
    var s = DOPPIE[pos], sx = s * 2, dx = s * 2 + 1;
    [[sx, 'sinistra'], [dx, 'destra']].forEach(function (c) {
      var p = PAGINE.filter(function (q) { return q.pagina === c[0]; })[0];
      libro.appendChild(p ? renderPagina(p, c[1]) : paginaAssente(c[0], c[1]));
    });
    $('#libro-dove').textContent = (sx ? 'Pagine ' + sx + '–' + dx : 'Pagina 1') + ' di ' + P.pagine.length;
  }
  $('#pag-prec').disabled = pos === 0;
  $('#pag-succ').disabled = pos >= totale() - 1;
  S.pagina = paginaCorrente(); salva();
  evidenzia();
}
function sfoglia(nuova, poi) {
  if (nuova < 0 || nuova >= totale() || nuova === pos) { if (poi) poi(); return; }
  var dir = nuova > pos ? 1 : -1;
  var libro = $('#libro');
  var pagine = $$('.pagina', libro);
  var vecchia = modoDesk ? (dir > 0 ? pagine[1] : pagine[0]) : pagine[0];
  var clone = vecchia ? vecchia.cloneNode(true) : null;
  var r = vecchia ? vecchia.getBoundingClientRect() : null, rl = libro.getBoundingClientRect();
  pos = nuova;
  disegnaLibro();
  window.scrollTo({ top: Math.max(0, libro.offsetTop - 110), behavior: 'auto' });
  if (!clone || !clone.animate) { if (poi) poi(); return; }
  clone.classList.add('foglio-volta');
  clone.style.left = (r.left - rl.left) + 'px';
  clone.style.width = r.width + 'px';
  clone.style.height = r.height + 'px';
  clone.style.margin = '0';
  clone.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
  clone.appendChild(el('div', 'ombra-volta'));
  libro.appendChild(clone);
  var a = clone.animate([{ transform: 'rotateY(0deg)', filter: 'brightness(1)' }, { transform: 'rotateY(' + (dir > 0 ? -100 : 100) + 'deg)', filter: 'brightness(.75)' }],
    { duration: 620, easing: 'cubic-bezier(.45,.05,.55,.95)' });
  a.onfinish = function () { clone.remove(); if (poi) poi(); };
}
function vaiAPagina(id, poi) { sfoglia(posDaPagina(id), poi); }

/* ---------- viste ---------- */
var vista = 'copertina';
function mostra(v) {
  vista = v;
  ['copertina', 'sommario', 'album'].forEach(function (x) { $('#v-' + x).hidden = x !== v; });
  $$('.barra button').forEach(function (b) { b.classList.toggle('attivo', b.dataset.vai === v); });
  if (v === 'album') disegnaLibro();
  if (v === 'sommario') disegnaSommario();
  aggiornaMano();
  window.scrollTo(0, 0);
}
function disegnaSommario() {
  var box = $('#sommario-elenco'), h = '', sez = null;
  P.pagine.forEach(function (p) {
    if (p.sezione !== sez) { sez = p.sezione; h += '<div class="som-sez">' + esc(sez) + '</div>'; }
    var si = PROTO.indexOf(p.id) >= 0;
    var nn = p.figurine.length ? (p.figurine.length > 1 ? 'n. ' + p.figurine[0].n + '–' + p.figurine[p.figurine.length - 1].n : 'n. ' + p.figurine[0].n) : '';
    h += '<button class="som-riga' + (si ? ' si' : '') + '" ' + (si ? 'data-pag="' + p.id + '"' : 'tabindex="-1" aria-disabled="true"') + '><b>' + p.pagina + '</b><span>' +
      esc(p.titolo.split(' · ')[0]) + '</span><small>' + nn + '</small></button>';
  });
  box.innerHTML = h;
}
function aggiornaContatori() {
  var att = Object.keys(S.attaccate).length;
  $('#contatore').innerHTML = att + ' / ' + POOL.length + ' <em>· album ' + P.totale + '</em>';
  $('#badge-pacchetti').textContent = S.pacchetti || '';
  var nd = 0; for (var k in S.doppioni) nd += S.doppioni[k];
  $('#badge-doppioni').textContent = nd || '';
  $('#cop-numeri').textContent = 'Hai attaccato ' + att + ' figurine su ' + POOL.length + ' · pacchetti da aprire: ' + S.pacchetti;
}

/* ---------- la mano ---------- */
var modo = null; // {n, tipo:'vai'|'sfoglia'}
function aggiornaMano() {
  var m = $('#mano'), vis = vista === 'album' && S.mano.length > 0;
  m.hidden = !vis;
  document.body.classList.toggle('con-mano', vis);
  $('#mano-n').textContent = S.mano.length ? '(' + S.mano.length + ')' : '';
  var sc = $('#mano-scorri');
  sc.innerHTML = '';
  S.mano.forEach(function (n) {
    var f = FIG[n], b = el('button', 'mano-fig' + (forma(f) !== 'verticale' ? ' orizz' : ''));
    b.dataset.n = n;
    b.setAttribute('aria-label', 'Figurina ' + f.titolo);
    if (modo && modo.n === n) b.classList.add('scelta');
    b.appendChild(creaCarta(f));
    b.insertAdjacentHTML('beforeend', '<span class="mn">' + n + '</span>');
    sc.appendChild(b);
  });
  aggiornaContatori();
  aggiornaModo();
}
function aggiornaModo() {
  var b = $('#modo-banda');
  $('#v-album').classList.toggle('modo-attivo', !!modo);
  if (!modo) { b.hidden = true; return; }
  var f = FIG[modo.n];
  b.hidden = false;
  $('#modo-testo').innerHTML = modo.tipo === 'vai'
    ? '<b>N. ' + f.n + ' · ' + esc(f.titolo) + '</b><br>Ecco la pagina: tocca il posto che lampeggia.'
    : '<b>Hai in mano la n. ' + f.n + '</b><br>Sfoglia l\'album e tocca il posto giusto.';
}
function evidenzia() {
  $$('.posto.bersaglio').forEach(function (p) { p.classList.remove('bersaglio'); });
  if (modo && modo.tipo === 'vai') {
    var p = $('#libro .posto[data-n="' + modo.n + '"]');
    if (p) p.classList.add('bersaglio');
  }
}

/* ---------- pannello della figurina in mano ---------- */
function apriVelo(id) { $(id).hidden = false; }
function chiudiVeli() { $$('.velo').forEach(function (v) { v.hidden = true; }); }
function classeAnteprima(f) { var fm = forma(f); return 'anteprima' + (fm === 'orizzontale' || fm === 'largo' ? ' orizz' : fm === 'casco' ? ' casco' : fm === 'pista' ? ' pista' : ''); }
function apriFigurina(n) {
  var f = FIG[n], corpo = $('#fig-corpo');
  corpo.innerHTML = '<h3>Figurina da attaccare</h3><p class="spiega">Toccala per girarla: sul retro c\'è solo il numero.</p>';
  var a = el('div', classeAnteprima(f));
  var c = creaCarta(f);
  c.style.cursor = 'pointer';
  c.addEventListener('click', function () { c.classList.toggle('girata'); });
  a.appendChild(c);
  corpo.appendChild(a);
  var sc = el('div', 'scelte');
  var b1 = el('button', 'btn btn-rosso', 'Vai al posto');
  var b2 = el('button', 'btn', 'Cerco io sfogliando l\'album');
  b1.addEventListener('click', function () { chiudiVeli(); modo = { n: n, tipo: 'vai' }; mostraAlbumSeServe(); aggiornaMano(); vaiAPagina(PAG_DI[n].id, function () { evidenzia(); var p = $('#libro .posto[data-n="' + n + '"]'); if (p) p.scrollIntoView({ block: 'center', behavior: 'smooth' }); }); });
  b2.addEventListener('click', function () { chiudiVeli(); modo = { n: n, tipo: 'sfoglia' }; mostraAlbumSeServe(); aggiornaMano(); evidenzia(); });
  sc.appendChild(b1); sc.appendChild(b2);
  corpo.appendChild(sc);
  apriVelo('#o-figurina');
}
function mostraAlbumSeServe() { if (vista !== 'album') mostra('album'); }

/* ---------- attaccare ---------- */
function attacca(n, posto) {
  var f = FIG[n];
  var a = [+(Math.random() * 4.4 - 2.2).toFixed(1), Math.round(Math.random() * 4 - 2), Math.round(Math.random() * 4 - 2)];
  var da = $('#mano-scorri .mano-fig[data-n="' + n + '"]');
  var r0 = da ? da.getBoundingClientRect() : null, r1 = posto.getBoundingClientRect();
  S.attaccate[n] = a;
  S.mano = S.mano.filter(function (x) { return x !== n; });
  modo = null;
  salva();
  var fine = function () {
    riempiPosto(posto, f);
    posto.classList.remove('bersaglio');
    var w = $('.attaccata', posto);
    if (w && w.animate) w.animate([{ transform: 'translate(' + a[1] + 'px,' + a[2] + 'px) rotate(' + a[0] + 'deg) scale(1.08)' }, { transform: 'translate(' + a[1] + 'px,' + a[2] + 'px) rotate(' + a[0] + 'deg) scale(1)' }], { duration: 220, easing: 'ease-out' });
    aggiornaMano();
    var pag = posto.closest('.pagina');
    if (pag && !$$('.posto:not(.pieno)', pag).length) avviso('Pagina completa! Bravo.');
    else avviso('Attaccata la n. ' + n + '!');
  };
  if (r0 && document.body.animate) {
    var v = el('div', 'volante');
    v.style.left = r1.left + 'px'; v.style.top = r1.top + 'px'; v.style.width = r1.width + 'px'; v.style.height = r1.height + 'px';
    v.appendChild(creaCarta(f));
    document.body.appendChild(v);
    var sx = r0.width / r1.width, dx = r0.left + r0.width / 2 - (r1.left + r1.width / 2), dy = r0.top + r0.height / 2 - (r1.top + r1.height / 2);
    v.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx + ')' }, { transform: 'translate(0,-14px) scale(1.06) rotate(' + a[0] + 'deg)', offset: .8 }, { transform: 'translate(0,0) scale(1) rotate(' + a[0] + 'deg)' }],
      { duration: 650, easing: 'cubic-bezier(.3,.7,.3,1)' }).onfinish = function () { v.remove(); fine(); };
  } else fine();
}
function toccaPosto(posto) {
  var n = +posto.dataset.n, f = FIG[n];
  if (posto.classList.contains('pieno')) {
    var carta = $('.carta', posto);
    if (carta) carta.classList.toggle('girata');
    return;
  }
  if (!modo) {
    if (S.mano.indexOf(n) >= 0) avviso('La n. ' + n + ' ce l\'hai: toccala qui sotto per attaccarla.');
    else avviso('Ti manca la n. ' + n + '. Apri un pacchetto!');
    return;
  }
  if (n === modo.n) { attacca(n, posto); return; }
  posto.classList.remove('no'); void posto.offsetWidth; posto.classList.add('no');
  avviso('Questo è il posto n. ' + n + '. La tua è la n. ' + modo.n + '.');
}

/* ---------- pacchetti ---------- */
function estrai() {
  var out = [];
  if (Math.random() < 0.25 && POOL_ORO.length) out.push(caso(POOL_ORO));
  if (Math.random() < 0.5 && POOL_ARG.length) out.push(caso(POOL_ARG));
  if (Math.random() < 1 / 3 && POOL_CAS.length) out.push(caso(POOL_CAS));
  while (out.length < 5) out.push(caso(POOL_NOR));
  for (var i = out.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = out[i]; out[i] = out[j]; out[j] = t; }
  return out;
}
function ceLho(n) { return !!S.attaccate[n] || S.mano.indexOf(n) >= 0; }
function apriPacchetto() {
  var corpo = $('#pac-corpo');
  chiudiVeli();
  apriVelo('#o-pacchetto');
  if (!S.pacchetti) {
    corpo.innerHTML = '<h3>Nessun pacchetto</h3><p class="pac-info">I pacchetti si vincono con i giochi. Prova «Indovina il campione» nella pagina dei doppioni.</p>' +
      '<div class="riga-btn"><button class="btn btn-rosso" id="pac-gioca">Gioca e vinci un pacchetto</button></div>';
    $('#pac-gioca').addEventListener('click', function () { apriDoppioni(true); });
    return;
  }
  corpo.innerHTML = '<h3>Un pacchetto nuovo</h3><p class="pac-info">Tocca la bustina per aprirla</p>' +
    '<div class="bustina" id="bustina" role="button" aria-label="Apri la bustina"><div class="testa"></div><div class="corpo"></div>' +
    '<div class="b-scritta"><b>TUTTO<br>F1</b><small>FIGURINE 1950–2026</small></div><div class="b-n">5 FIGURINE</div></div>' +
    '<p class="pac-info">Pacchetti da aprire: ' + S.pacchetti + '</p>';
  var b = $('#bustina'), aperta = false;
  b.addEventListener('click', function () {
    if (aperta) return; aperta = true;
    S.pacchetti--; S.aperti++;
    var uscite = estrai(), esiti = [];
    // le figurine diventano tue subito (anche se chiudi il pacchetto a metà): nuove in mano, le altre tra i doppioni
    uscite.forEach(function (n) {
      var nuova = !ceLho(n);
      if (nuova) S.mano.push(n); else S.doppioni[n] = (S.doppioni[n] || 0) + 1;
      esiti.push(nuova);
    });
    salva(); aggiornaContatori();
    b.classList.add('aperta');
    setTimeout(function () { mostraMazzo(uscite, 0, esiti); }, 950);
  });
}
function mostraMazzo(uscite, i, esiti) {
  var corpo = $('#pac-corpo');
  if (i >= uscite.length) return riepilogo(uscite, esiti);
  var f = FIG[uscite[i]], fm = forma(f);
  corpo.innerHTML = '<h3>Figurina ' + (i + 1) + ' di 5</h3><div class="pac-stato" id="pac-stato"></div>';
  var m = el('div', 'mazzo' + (fm === 'orizzontale' || fm === 'largo' ? ' orizz-top' : ''));
  if (fm === 'casco') { m.style.width = '260px'; m.style.height = '211px'; }
  if (fm === 'pista') { m.style.width = '240px'; m.style.height = '240px'; }
  var cp = el('div', 'carta-pac');
  var c = creaCarta(f, { pellicola: true });
  cp.appendChild(c); m.appendChild(cp);
  corpo.appendChild(m);
  corpo.appendChild(el('p', 'pac-info', 'Tocca la figurina (o tira l\'angolo) per togliere la pellicola'));
  var r = el('div', 'riga-btn');
  var bG = el('button', 'btn', 'Girala'), bA = el('button', 'btn btn-rosso', i < 4 ? 'Avanti' : 'Fine');
  bG.disabled = true; bA.disabled = true;
  r.appendChild(bG); r.appendChild(bA); corpo.appendChild(r);
  var pell = $('.pellicola', c), tolta = false;
  function togli() {
    if (tolta) return; tolta = true;
    pell.classList.add('via');
    setTimeout(function () { pell.remove(); }, 700);
    var nuova = esiti[i];
    $('#pac-stato').innerHTML = (f.tipo === 'oro' ? 'Figurina d\'oro! · ' : f.tipo === 'argento' ? 'Figurina d\'argento! · ' : f.categoria === 'casco' ? 'Casco sagomato! · ' : '') +
      (nuova ? '<span class="nuova">Nuova</span>' : '<span class="doppia">Doppione</span>');
    $('.pac-info', corpo).textContent = 'Girala per leggere il numero';
    bG.disabled = false; bA.disabled = false;
  }
  pell.addEventListener('click', function (e) { e.stopPropagation(); togli(); });
  var x0 = null;
  pell.addEventListener('pointerdown', function (e) { x0 = [e.clientX, e.clientY]; });
  pell.addEventListener('pointermove', function (e) { if (x0 && Math.abs(e.clientX - x0[0]) + Math.abs(e.clientY - x0[1]) > 30) { x0 = null; togli(); } });
  c.addEventListener('click', function () { if (tolta) c.classList.toggle('girata'); });
  bG.addEventListener('click', function () { c.classList.toggle('girata'); });
  bA.addEventListener('click', function () {
    cp.classList.add('esce');
    setTimeout(function () { mostraMazzo(uscite, i + 1, esiti); }, 380);
  });
}
function riepilogo(uscite, esiti) {
  var corpo = $('#pac-corpo');
  var nn = esiti.filter(Boolean).length;
  corpo.innerHTML = '<h3>Pacchetto aperto</h3><p class="pac-info">' + nn + ' nuove · ' + (5 - nn) + ' doppioni</p>';
  var g = el('div', 'riepilogo');
  uscite.forEach(function (n, i) {
    var d = el('div', 'rf'); d.appendChild(creaCarta(FIG[n]));
    d.insertAdjacentHTML('beforeend', '<i>' + (esiti[i] ? 'nuova' : 'doppione') + '</i>');
    g.appendChild(d);
  });
  corpo.appendChild(g);
  var r = el('div', 'riga-btn');
  r.style.marginTop = '28px';
  var b1 = el('button', 'btn btn-rosso', 'Vai ad attaccarle');
  b1.addEventListener('click', function () { chiudiVeli(); mostra('album'); });
  r.appendChild(b1);
  if (S.pacchetti > 0) { var b2 = el('button', 'btn', 'Apri un altro pacchetto (' + S.pacchetti + ')'); b2.addEventListener('click', apriPacchetto); r.appendChild(b2); }
  corpo.appendChild(r);
}

/* ---------- doppioni, scambi e gioco ---------- */
function apriDoppioni(gioco) {
  chiudiVeli();
  var corpo = $('#dop-corpo');
  var tot = 0, lista = Object.keys(S.doppioni).filter(function (k) { return S.doppioni[k] > 0; }).map(Number).sort(function (a, b) { return a - b; });
  lista.forEach(function (n) { tot += S.doppioni[n]; });
  corpo.innerHTML = '<h3>Doppioni e scambi</h3>';
  if (!lista.length) corpo.insertAdjacentHTML('beforeend', '<p class="spiega">Ancora nessun doppione.</p>');
  else {
    var g = el('div', 'dop-griglia');
    lista.forEach(function (n) { var d = el('div', 'df'); d.appendChild(creaCarta(FIG[n])); d.insertAdjacentHTML('beforeend', '<i>×' + S.doppioni[n] + '</i>'); g.appendChild(d); });
    corpo.appendChild(g);
  }
  var mancanti = POOL.filter(function (n) { return !ceLho(n); });
  var sc = el('div', 'scelte');
  var bS = el('button', 'btn btn-rosso', 'Scambia 2 doppioni col computer');
  bS.disabled = tot < 2 || !mancanti.length;
  bS.addEventListener('click', function () { proponiScambio(mancanti); });
  sc.appendChild(bS);
  sc.appendChild(el('p', 'spiega', 'Il computer ti dà una figurina che ti manca in cambio di 2 doppioni.'));
  var bG = el('button', 'btn', 'Gioca: indovina il campione (vinci un pacchetto)');
  bG.addEventListener('click', gioca);
  sc.appendChild(bG);
  corpo.appendChild(sc);
  apriVelo('#o-doppioni');
  if (gioco) gioca();
}
function proponiScambio(mancanti) {
  var n = caso(mancanti), f = FIG[n], corpo = $('#dop-corpo');
  corpo.innerHTML = '<h3>Il computer propone</h3><p class="spiega">In cambio di 2 doppioni ti dà questa figurina:</p>';
  var a = el('div', classeAnteprima(f)); a.appendChild(creaCarta(f)); corpo.appendChild(a);
  corpo.insertAdjacentHTML('beforeend', '<p class="spiega">N. ' + n + ' · ' + esc(f.titolo) + '</p>');
  var r = el('div', 'riga-btn');
  var b1 = el('button', 'btn btn-rosso', 'Accetto'), b2 = el('button', 'btn', 'No, grazie');
  b1.addEventListener('click', function () {
    var dati = 0;
    Object.keys(S.doppioni).map(Number).sort(function (x, y) { return S.doppioni[y] - S.doppioni[x]; }).forEach(function (k) {
      while (dati < 2 && S.doppioni[k] > 0) { S.doppioni[k]--; dati++; }
      if (!S.doppioni[k]) delete S.doppioni[k];
    });
    S.mano.push(n); salva(); aggiornaMano();
    avviso('Scambio fatto: la n. ' + n + ' è nella tua mano.');
    apriDoppioni();
  });
  b2.addEventListener('click', function () { apriDoppioni(); });
  r.appendChild(b1); r.appendChild(b2); corpo.appendChild(r);
}
function gioca() {
  var corpo = $('#dop-corpo');
  var r = caso(P.albo);
  var altri = [];
  P.albo.forEach(function (x) { if (x.pilota !== r.pilota && altri.indexOf(x.pilota) < 0) altri.push(x.pilota); });
  var opz = [r.pilota];
  while (opz.length < 3) { var c = caso(altri); if (opz.indexOf(c) < 0) opz.push(c); }
  opz.sort(function () { return Math.random() - .5; });
  corpo.innerHTML = '<h3>Indovina il campione</h3><p class="gioco-domanda">Chi vinse il Mondiale piloti del ' + r.anno + '?</p>';
  var o = el('div', 'gioco-opz');
  opz.forEach(function (p) {
    var b = el('button', 'btn', esc(p));
    b.addEventListener('click', function () {
      $$('.gioco-opz .btn').forEach(function (x) { x.disabled = true; if (x.textContent === r.pilota) x.classList.add('giusta'); });
      var ok = p === r.pilota;
      if (!ok) b.classList.add('sbagliata');
      if (ok) { S.pacchetti++; salva(); aggiornaContatori(); }
      corpo.insertAdjacentHTML('beforeend', '<p class="spiega" style="margin-top:12px">' + (ok ? '<b>Giusto! Hai vinto un pacchetto.</b>' : 'Peccato!') +
        ' Campione ' + r.anno + ': ' + esc(r.pilota) + ' (' + esc(r.squadra) + ').</p><p class="fonte-gioco">Fonte: albo d\'oro dell\'archivio, controllato con Wikipedia.</p>');
      var rr = el('div', 'riga-btn');
      var b1 = el('button', 'btn btn-rosso', ok ? 'Apri il pacchetto' : 'Riprova');
      b1.addEventListener('click', function () { if (ok) apriPacchetto(); else gioca(); });
      var b2 = el('button', 'btn', 'Altra domanda');
      b2.addEventListener('click', gioca);
      rr.appendChild(b1); if (ok) rr.appendChild(b2);
      corpo.appendChild(rr);
    });
    o.appendChild(b);
  });
  corpo.appendChild(o);
  apriVelo('#o-doppioni');
}

/* ---------- eventi ---------- */
document.addEventListener('click', function (e) {
  var v = e.target.closest('[data-vai]');
  if (v) {
    var dove = v.dataset.vai;
    if (dove === 'pacchetti') apriPacchetto();
    else if (dove === 'doppioni') apriDoppioni();
    else { chiudiVeli(); mostra(dove); }
    return;
  }
  if (e.target.closest('[data-chiudi]')) { chiudiVeli(); return; }
  var vel = e.target.classList && e.target.classList.contains('velo');
  if (vel) { chiudiVeli(); return; }
  var s = e.target.closest('.som-riga.si');
  if (s) { pos = posDaPagina(s.dataset.pag); mostra('album'); return; }
  var mf = e.target.closest('.mano-fig');
  if (mf) { apriFigurina(+mf.dataset.n); return; }
  var po = e.target.closest('#libro .posto');
  if (po) { toccaPosto(po); return; }
});
$('#pag-prec').addEventListener('click', function () { sfoglia(pos - 1); });
$('#pag-succ').addEventListener('click', function () { sfoglia(pos + 1); });
$('#modo-annulla').addEventListener('click', function () { modo = null; aggiornaMano(); evidenzia(); });
$('#ricomincia').addEventListener('click', function () {
  if (!window.confirm('Vuoi davvero ricominciare? Le figurine attaccate si staccano tutte.')) return;
  S = { attaccate: {}, mano: [], doppioni: {}, pacchetti: 4, aperti: 0, pagina: 'benvenuto' };
  modo = null; salva(); pos = 0; aggiornaContatori(); mostra('copertina');
});
document.addEventListener('keydown', function (e) {
  if (vista !== 'album' || !$('#o-pacchetto').hidden) return;
  if (e.key === 'ArrowRight') sfoglia(pos + 1);
  if (e.key === 'ArrowLeft') sfoglia(pos - 1);
  if (e.key === 'Escape') chiudiVeli();
});
(function () {
  var x0 = null, y0 = null;
  var libro = $('#libro');
  libro.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  libro.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) sfoglia(pos + (dx < 0 ? 1 : -1));
  }, { passive: true });
})();
window.addEventListener('resize', function () {
  var d = desktop();
  if (d !== modoDesk) { var id = paginaCorrente(); modoDesk = d; pos = posDaPagina(id); if (vista === 'album') disegnaLibro(); }
});

/* ---------- avvio ---------- */
pos = posDaPagina(S.pagina && PAG_ID[S.pagina] && PROTO.indexOf(S.pagina) >= 0 ? S.pagina : 'benvenuto');
aggiornaContatori();
var h = (location.hash || '').slice(1);
if (h === 'copertina' || h === 'sommario') mostra(h); else mostra('album');
window.ALBUM_V2 = { stato: function () { return S; }, figurine: FIG, pool: POOL };
})();
