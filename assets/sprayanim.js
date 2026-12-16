/*
 * Awbrey Glen animated spray simulation (shared by hole1.html ... hole18.html).
 * ---------------------------------------------------------------------------
 * Tap a head, press "Play" in its popup: a sprinkler jet sweeps around the head
 * (a full circle for a 360 head, back and forth across the half for a 180 head,
 * facing the head's CURRENT direction, including after Edit rotation), reaching
 * the edge of that head's fitted coverage circle, leaving a fading wet trail. Press "Stop" to end it.
 *
 * Drawn on one transparent canvas laid over the map (requestAnimationFrame), so
 * it stays smooth on phones. Stops when another head is tapped, the head is
 * deselected, or the tab changes. Panning/zooming keeps it running. Not drawn in
 * 3D (the 3D view is a software terrain renderer; the button is hidden there).
 * Load AFTER assets/editor.js and assets/headlog.js.
 */
(function(){
'use strict';
if (typeof D === 'undefined' || !D.heads || typeof popHtml !== 'function' || typeof view === 'undefined' || typeof PXF === 'undefined') return;

var REACH_FT = 60, PERIOD = 5;              // 60 ft reach; 5 s per revolution (360) or per back-and-forth (180)
var R_FT = REACH_FT * PXF;                  // reach in page pixels
var TRAIL_N = 40, TRAIL_DT = 0.045;         // wet trail = last 1.8 s of the sweep
var playId = null, raf = 0, t0 = 0, cv = null, cx = null, dpr = 1, cw = 0, chh = 0;

/* ---- css ---- */
var st = document.createElement('style');
st.textContent = '#saCv{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:2}' +
  '#pop .saRow{margin-top:8px}' +
  '#pop .saBtn{pointer-events:auto;display:block;width:100%;min-height:40px;padding:8px 12px;border-radius:8px;border:1px solid #0e7c86;background:#17a2b8;color:#fff;font:700 14px system-ui,-apple-system,Segoe UI,Arial,sans-serif;cursor:pointer;text-align:center;box-shadow:0 1px 3px #0004;touch-action:manipulation}' +
  '#pop .saBtn:hover{filter:brightness(1.08)}#pop .saBtn:active{transform:translateY(1px)}' +
  '#pop .saBtn.on{background:#c0392b;border-color:#8e2a20}';
document.head.appendChild(st);

function headById(id){ for (var i = 0; i < D.heads.length; i++) if (D.heads[i].id === id) return D.heads[i]; return null; }
function isSprayTab(){ return typeof cur !== 'undefined' && (cur === 'ids' || cur === 'spray' || (cur === 'thermal' && window.ThermalSpray && ThermalSpray.on)); } /* + Thermal tab with Show spray on */
function btnHtml(h){
  if (h.kind === 'valve' || !isSprayTab()) return '';
  var on = playId === h.id;
  return '<div class="saRow"><button type="button" class="saBtn' + (on ? ' on' : '') + '" data-hid="' + String(h.id).replace(/"/g, '') + '">' + (on ? '&#9632; Stop' : '&#9654; Play spray') + '</button></div>';
}
function syncButtons(){
  var bs = document.querySelectorAll('#pop .saBtn');
  for (var i = 0; i < bs.length; i++){ var on = playId && bs[i].getAttribute('data-hid') === playId; bs[i].classList.toggle('on', !!on); bs[i].innerHTML = on ? '&#9632; Stop' : '&#9654; Play spray'; }
}

/* ---- popup button: wraps popHtml (editor.js and headlog.js wrap it the same way); Play goes above Maintenance log ---- */
var _pop = popHtml;
popHtml = function(h){
  var html = _pop(h), b = btnHtml(h); if (!b) return html;
  var i = html.indexOf('<div class="hlRow">');
  return i < 0 ? html + b : html.slice(0, i) + b + html.slice(i);
};
document.addEventListener('click', function(e){
  var b = e.target && e.target.closest && e.target.closest('.saBtn'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  var id = b.getAttribute('data-hid');
  if (playId === id) stop(); else play(id);
}, true);

/* ---- keep the animation tied to the selected head and the tab ---- */
var _sel = select;
select = function(h){ if (playId && h && h.id !== playId) stop(); return _sel.apply(this, arguments); };
var _sv = setView;
setView = function(){ stop(); return _sv.apply(this, arguments); };

/* ---- canvas ---- */
function ensureCanvas(){
  if (cv) return;
  cv = document.createElement('canvas'); cv.id = 'saCv'; view.appendChild(cv); cx = cv.getContext('2d');
}
function resize(){
  var w = view.clientWidth, h = view.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
  if (w !== cw || h !== chh || d !== dpr){ cw = w; chh = h; dpr = d; cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function play(id){
  var h = headById(id); if (!h || h.kind === 'valve') return;
  ensureCanvas(); playId = id; t0 = performance.now(); syncButtons();
  if (!raf) raf = requestAnimationFrame(frame);
}
function stop(){
  if (!playId && !raf) return;
  playId = null; if (raf){ cancelAnimationFrame(raf); raf = 0; }
  if (cv){ cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cv.width, cv.height); }
  syncButtons();
}

/* ---- the sweep: angle of the jet (radians, in the head's own frame) at time t ---- */
function angAt(half, t){ return half ? -Math.PI / 2 * Math.cos(2 * Math.PI * t / PERIOD) : 2 * Math.PI * t / PERIOD; }
function hash(i){ var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function frame(now){
  raf = 0; if (!playId) return;
  var h = headById(playId);
  if (!h || !isSprayTab() || (typeof selId !== 'undefined' && selId !== playId)){ stop(); return; }
  resize(); cx.clearRect(0, 0, cw, chh);
  var t = (now - t0) / 1000, half = h.t === 180 && h.a != null, base = half ? h.a * Math.PI / 180 : 0;
  var sx = tx + h.x * sc, sy = ty + h.y * sc, R = (h.sr || R_FT) * sc; // reach = this head's fitted coverage radius
  if (sx > -R && sx < cw + R && sy > -R && sy < chh + R){
    cx.save(); cx.translate(sx, sy); cx.rotate(base);
    var a = angAt(half, t), dv = Math.sign(angAt(half, t + 0.01) - angAt(half, t - 0.01)) || 1;
    // faint outline of the 60 ft reach (and a very light wet-look fill)
    cx.beginPath();
    if (half){ cx.moveTo(0, 0); cx.arc(0, 0, R, -Math.PI / 2, Math.PI / 2, false); cx.closePath(); } else cx.arc(0, 0, R, 0, 6.2832);
    cx.fillStyle = 'rgba(80,170,255,.07)'; cx.fill();
    cx.lineWidth = 1.6; cx.setLineDash([6, 5]); cx.strokeStyle = 'rgba(255,255,255,.7)'; cx.stroke(); cx.setLineDash([]);
    // wet trail: wedges of the recent sweep, oldest faintest; water lands mostly toward the rim
    var rg = cx.createRadialGradient(0, 0, 0, 0, 0, R);
    rg.addColorStop(0, 'rgba(70,160,255,.10)'); rg.addColorStop(.55, 'rgba(70,165,255,.55)'); rg.addColorStop(1, 'rgba(120,200,255,1)');
    cx.fillStyle = rg;
    for (var k = TRAIL_N - 1; k >= 0; k--){
      var a1 = angAt(half, t - k * TRAIL_DT), a0 = angAt(half, t - (k + 1) * TRAIL_DT);
      if (t - (k + 1) * TRAIL_DT < 0 && !half && false) continue;
      var lo = Math.min(a0, a1) - 0.012, hi = Math.max(a0, a1) + 0.012;
      cx.globalAlpha = 0.42 * Math.pow(1 - k / TRAIL_N, 1.7);
      cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, R, lo, hi, false); cx.closePath(); cx.fill();
    }
    cx.globalAlpha = 1;
    // the jet: curved slightly back, blue near the head and whiter toward the tip
    cx.rotate(a);
    var bow = -dv * 0.07 * R, cxp = 0.55 * R;
    var lg = cx.createLinearGradient(0, 0, R, 0);
    lg.addColorStop(0, 'rgba(44,140,255,.95)'); lg.addColorStop(.55, 'rgba(140,203,255,.9)'); lg.addColorStop(1, 'rgba(255,255,255,.45)');
    cx.lineCap = 'round';
    cx.beginPath(); cx.moveTo(0, 0); cx.quadraticCurveTo(cxp, bow, R, 0);
    cx.strokeStyle = 'rgba(90,180,255,.22)'; cx.lineWidth = 8; cx.stroke();
    cx.strokeStyle = lg; cx.lineWidth = 3.4; cx.stroke();
    cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = 1.2; cx.stroke();
    // droplets thrown off the stream, brightest early and fading toward where they land
    var n = 22;
    for (var i = 0; i < n; i++){
      var p = (t * 0.85 + i / n) % 1, u = 0.4 + 0.6 * p, v = 1 - u;
      var bx = 2 * v * u * cxp + u * u * R, by = 2 * v * u * bow;
      var sp = (hash(i) - 0.5) * 0.09 * R * u, lag = -dv * 0.05 * R * u * u;
      var r = 1 + 1.7 * hash(i + 40);
      cx.globalAlpha = Math.pow(1 - p, 0.7) * 0.9;
      cx.fillStyle = 'rgb(214,238,255)';
      cx.beginPath(); cx.arc(bx, by + sp + lag, r, 0, 6.2832); cx.fill();
    }
    // splash where the jet lands
    var pu = (t * 1.6) % 1;
    cx.globalAlpha = 0.7 * (1 - pu); cx.strokeStyle = '#fff'; cx.lineWidth = 1.6;
    cx.beginPath(); cx.arc(R, 0, 3 + 7 * pu, 0, 6.2832); cx.stroke();
    cx.globalAlpha = 1;
    cx.restore();
    // keep the head dot visible on top
    var hr = ((+h.el.getAttribute('r')) || 8) * sc;
    cx.beginPath(); cx.arc(sx, sy, Math.max(4, Math.min(hr, 14)), 0, 6.2832);
    cx.fillStyle = '#ff3b6b'; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = '#111'; cx.stroke();
  }
  raf = requestAnimationFrame(frame);
}
window.SprayAnim = {play: play, stop: stop, get playing(){ return playId; }};
})();
