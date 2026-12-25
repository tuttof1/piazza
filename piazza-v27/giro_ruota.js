// v26: «Fai un giro» sulla ruota panoramica — video dalla cabina (1 min 30 s)
const $ = id => document.getElementById(id);
const st = document.createElement('style');
st.textContent = `#eGiro{pointer-events:auto;display:block;margin:6px auto 1px;border:0;border-radius:9px;background:#d9a400;color:#1a1a1a;font-family:"Barlow Condensed";font-weight:700;font-size:17px;letter-spacing:.04em;padding:6px 18px;cursor:pointer}
#eGiro[hidden]{display:none}
#giroRuota{position:fixed;inset:0;z-index:50;background:#000;display:flex;align-items:center;justify-content:center}
#giroRuota[hidden]{display:none}
#giroRuota video{width:100%;height:100%;object-fit:contain;background:#000}
#giroChiudi{position:absolute;top:max(12px,env(safe-area-inset-top));right:12px;z-index:2;border:0;border-radius:20px;background:rgba(255,255,255,.88);color:#111;font:700 16px "Barlow Condensed",sans-serif;padding:7px 14px;cursor:pointer}`;
document.head.appendChild(st);
const b = document.createElement('button'); b.id = 'eGiro'; b.hidden = true; b.textContent = 'Fai un giro ›';
const ent = $('eEntra'); (ent ? ent.parentNode : $('etichetta')).insertBefore(b, ent ? ent.nextSibling : null);
const ov = document.createElement('div'); ov.id = 'giroRuota'; ov.hidden = true;
ov.innerHTML = '<button id="giroChiudi">✕ Torna in piazza</button><video playsinline controls preload="none"></video>';
document.body.appendChild(ov);
const vid = ov.querySelector('video');
function chiudi() { vid.pause(); ov.hidden = true; }
b.onclick = e => { e.stopPropagation(); if (!vid.src) vid.src = './giro_ruota.mp4'; ov.hidden = false; vid.currentTime = 0; vid.play().catch(() => {}); };
$('giroChiudi').onclick = chiudi; vid.onended = chiudi;
for (const ev of ['keydown', 'pointerdown', 'touchstart', 'wheel']) ov.addEventListener(ev, e => e.stopPropagation());
setInterval(() => { const P = window.__piazza; b.hidden = !(P && P.vicina && P.vicina() === 'ruota'); }, 300);
