/*
 * Awbrey Glen "diagram style" spray preview. Only active with  ?style=diagram
 * (e.g. hole8.html?style=diagram#v=spray). Without the flag this file does nothing.
 *
 * Draws each head's 75 ft coverage like Blake's reference diagram: a light, milky
 * white translucent fill with a thin red-orange outline (overlaps read as lighter
 * lenses, uncovered turf shows as dark green gaps), a pale green ring around each
 * head icon, and a "360" / "1/2" label that only appears when zoomed in enough.
 * It reuses the page's own pattern shapes (h.sf), so Edit-mode drag/rotate, tap
 * highlight, popups, the maintenance log and the 3D Spray drape keep working.
 */
(function(){
'use strict';
if (!/(^|[?&])style=diagram(&|$)/.test(location.search)) return;
if (typeof D === 'undefined' || typeof gSp === 'undefined' || typeof RS === 'undefined') return;
document.documentElement.classList.add('diag');
var NSV = 'http://www.w3.org/2000/svg';
var st = document.createElement('style');
st.textContent =
  '.diag .sp>*:not(.sph){display:none!important}' +
  '.diag .sp.on .sph{fill:#ff7043;fill-opacity:.3;stroke:#ff3d00;stroke-width:3px;stroke-opacity:1;vector-effect:non-scaling-stroke}' +
  '.diag .spf{fill:#fff!important;fill-opacity:.1;stroke:#e2572b;stroke-opacity:.95;stroke-width:1.5px;vector-effect:non-scaling-stroke;opacity:1!important}' +
    '.diag .dgRing{fill:#b9f5b4;fill-opacity:.9;stroke:#5cc060;stroke-width:1.5px;vector-effect:non-scaling-stroke;pointer-events:none}' +
  '.diag .dgRing.y{fill:#fff3a0;stroke:#d8b400}' +
  '.diag .dgRingX{stroke-width:1.5px;vector-effect:non-scaling-stroke;pointer-events:none}' +
  '.diag .dgLbl{font:800 13px system-ui,Arial,sans-serif;fill:#14211a;stroke:#fff;stroke-opacity:.75;stroke-width:3.5px;paint-order:stroke;text-anchor:middle;dominant-baseline:middle;pointer-events:none}' +
  '.diag #stage img{filter:brightness(.78) saturate(1.1)}' +
  '#dgBadge{position:absolute;z-index:7;right:8px;display:none;background:rgba(18,24,20,.9);border:1px solid #e2572b;color:#fff;border-radius:10px;padding:5px 9px;font-size:12px}';
document.head.appendChild(st);

var gD = document.createElementNS(NSV, 'g'); gD.setAttribute('class', 'dgLayer');
gSp.appendChild(gD);
var items = [];
function mk(t, a){ var e = document.createElementNS(NSV, t); for (var k in a) e.setAttribute(k, a[k]); return e; }
D.heads.forEach(function(h){
  if (h.kind === 'valve' || !h.sg) return;
  var half = h.t === 180 && h.a != null;
  var g = mk('g', {});
  var ring = mk('circle', {class: 'dgRing' + (half ? '' : ' y'), r: 10});
  var lbl = mk('text', {class: 'dgLbl'}); lbl.textContent = half ? '1/2' : '360\u00b0';
  g.appendChild(ring); g.appendChild(lbl); gD.appendChild(g);
  items.push({h: h, half: half, g: g, ring: ring, lbl: lbl});
});
function parseTr(h){
  var m = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/.exec(h.sg.getAttribute('transform') || '');
  return m ? {x: +m[1], y: +m[2], a: +m[3]} : {x: h.x, y: h.y, a: h.a || 0};
}
function upd(){
  var show = RS * sc > 105;                // labels only when a pattern is big enough on screen to stay readable
  for (var i = 0; i < items.length; i++){
    var it = items[i], p = parseTr(it.h), hr = (+it.h.el.getAttribute('r') || 8), rr = hr + 5 / sc;
    it.ring.setAttribute('cx', p.x); it.ring.setAttribute('cy', p.y); it.ring.setAttribute('r', rr);
    var fs = 13 / sc; it.lbl.setAttribute('font-size', fs); it.lbl.style.fontSize = fs + 'px';
    it.lbl.style.strokeWidth = (3.5 / sc) + 'px';
    var lx = p.x, ly = p.y - rr - 12 / sc;
    if (it.half){ var a = p.a * Math.PI / 180; lx = p.x + Math.cos(a) * RS * 0.42; ly = p.y + Math.sin(a) * RS * 0.42; }
    it.lbl.setAttribute('x', lx); it.lbl.setAttribute('y', ly);
    it.lbl.style.display = show ? '' : 'none';
  }
}
var _ap = apply; apply = function(){ var r = _ap.apply(this, arguments); upd(); return r; };
new MutationObserver(upd).observe(gSp, {subtree: true, attributes: true, attributeFilter: ['transform']});
upd();

/* 3D Spray drape in the same style */
sprayOnCanvas = function(x){
  var q = D.t3.q, ox = D.t3.ox, oy = D.t3.oy, r = RS / q;
  D.heads.forEach(function(h){
    if (h.kind === 'valve') return;
    var half = h.t === 180 && h.a != null;
    x.save(); x.translate(h.x / q - ox, h.y / q - oy); x.rotate((half ? h.a : 0) * Math.PI / 180);
    x.beginPath(); if (half){ x.moveTo(0, 0); x.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false); x.closePath(); } else x.arc(0, 0, r, 0, 6.2832);
    x.fillStyle = 'rgba(255,255,255,.12)'; x.fill(); x.lineWidth = 1.2; x.strokeStyle = 'rgba(226,87,43,.95)'; x.stroke(); x.restore();
  });
};
/* legend text for the preview */
var _rl = renderLegend; renderLegend = function(){ var r = _rl.apply(this, arguments); var L = document.getElementById('legend');
  if (L && cur === 'spray') L.innerHTML = L.innerHTML.replace(/Soft yellow mist[^<]*/, 'DIAGRAM-STYLE PREVIEW: each head\'s 75 ft coverage as a milky see-through shape with a red-orange outline. Overlaps look lighter, dark turf shows where nothing reaches. 360\u00b0 = full circle, 1/2 = half circle (labels show when zoomed in). Tap a dot to highlight its pattern. ');
  return r; };
if (typeof cur !== 'undefined' && cur) renderLegend();
})();
