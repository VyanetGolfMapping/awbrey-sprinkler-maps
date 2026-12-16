/* Sprinkler sheets on the landing page.
   Which holes have a colour-coded sheet is set by one line per hole in index.html:
     <body data-sprinkler-sheets="1">
   To add a hole, append its number, e.g. data-sprinkler-sheets="1,2", and add
   assets/sheets/holeN_sheet.webp (about 1600 px wide) and assets/sheets/holeN_sheet_thumb.webp.
   The script adds a small preview + "Sprinkler sheet" button under that hole's tabs;
   clicking opens the full sheet in a lightbox (tap the sheet or use +/- to zoom, drag to pan).
   A hole that also has a separate green sheet is listed in data-sprinkler-green-sheets="15" and gets a
   second button ("Green sheet") for assets/sheets/holeN_green_sheet.webp + holeN_green_sheet_thumb.webp;
   its first button then reads "Fairway sheet". */
(function () {
  'use strict';
  var list = (document.body.getAttribute('data-sprinkler-sheets') || '')
    .split(',').map(function (s) { return parseInt(s.trim(), 10); })
    .filter(function (n) { return n >= 1 && n <= 18; });
  if (!list.length) return;
  var greens = (document.body.getAttribute('data-sprinkler-green-sheets') || '')
    .split(',').map(function (s) { return parseInt(s.trim(), 10); });

  var css = document.createElement('style');
  css.textContent = [
    '.sheet-btn{display:flex;flex-direction:column;align-items:center;gap:4px;width:100%;margin-top:8px;padding:5px 4px 6px;',
    'background:#101d16;border:1px solid #3d6a4a;border-radius:10px;color:#e8eee9;cursor:pointer;font:inherit;',
    '-webkit-appearance:none;appearance:none}',
    '.sheet-btn:hover,.sheet-btn:focus-visible{border-color:#c4a35a;outline:none}',
    '.sheet-btn img{display:block;width:100%;height:auto;border-radius:5px;background:#9a9a9a}',
    '.sheet-btn span{font-size:9px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;line-height:1.15;color:#e8d79a;white-space:nowrap}',
    '@media (min-width:540px){.sheet-btn span{font-size:10px}}',
    '.sheet-lb{position:fixed;inset:0;z-index:1000;background:rgba(4,8,6,.96);display:flex;flex-direction:column;',
    'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}',
    '.sheet-lb[hidden]{display:none}',
    '.sheet-lb-bar{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#0e1612;color:#efe6cc;border-bottom:1px solid #2a3a32}',
    '.sheet-lb-bar strong{flex:1;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.sheet-lb-bar button,.sheet-lb-bar a{min-width:36px;height:34px;padding:0 10px;border-radius:8px;border:1px solid #3d6a4a;',
    'background:#143024;color:#e8eee9;font:600 15px/32px system-ui,sans-serif;text-align:center;text-decoration:none;cursor:pointer}',
    '.sheet-lb-bar a{font-size:12px}',
    '.sheet-lb-view{flex:1;position:relative;overflow:hidden;touch-action:none;cursor:grab}',
    '.sheet-lb-view img{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none;user-select:none;-webkit-user-drag:none}',
    '.sheet-lb-hint{position:absolute;left:0;right:0;bottom:8px;text-align:center;font-size:11px;color:#c5cec8;pointer-events:none;text-shadow:0 1px 2px #000}'
  ].join('');
  document.head.appendChild(css);

  var lb, view, img, title, full, scale = 1, fit = 1, tx = 0, ty = 0, lastFocus = null;
  function build() {
    lb = document.createElement('div');
    lb.className = 'sheet-lb'; lb.hidden = true;
    lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
    lb.innerHTML = '<div class="sheet-lb-bar"><strong></strong>' +
      '<button type="button" data-z="-" aria-label="Zoom out">&minus;</button>' +
      '<button type="button" data-z="+" aria-label="Zoom in">+</button>' +
      '<a target="_blank" rel="noopener">Full size</a>' +
      '<button type="button" data-z="x" aria-label="Close">&#10005;</button></div>' +
      '<div class="sheet-lb-view"><img alt="" draggable="false"><div class="sheet-lb-hint">Tap the sheet or use + to zoom &middot; drag to move</div></div>';
    document.body.appendChild(lb);
    view = lb.querySelector('.sheet-lb-view'); img = view.querySelector('img');
    title = lb.querySelector('strong'); full = lb.querySelector('a');
    lb.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var z = b.getAttribute('data-z');
      if (z === 'x') close(); else zoomAt(z === '+' ? 1.6 : 1 / 1.6, view.clientWidth / 2, view.clientHeight / 2);
    });
    var pts = {}, moved = false, last = null, startT = 0, pinchD = 0;
    view.addEventListener('pointerdown', function (e) {
      view.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY];
      moved = false; startT = Date.now(); last = [e.clientX, e.clientY]; pinchD = 0;
    });
    view.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2) {
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        var r = view.getBoundingClientRect();
        if (pinchD) zoomAt(d / pinchD, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
        pinchD = d; moved = true; return;
      }
      var dx = e.clientX - last[0], dy = e.clientY - last[1];
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      tx += dx; ty += dy; last = [e.clientX, e.clientY]; clamp(); apply();
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId]; pinchD = 0;
      if (!moved && Date.now() - startT < 350 && e.type === 'pointerup') {
        var r = view.getBoundingClientRect();
        zoomAt(scale > fit * 1.05 ? fit / scale : 2.5, e.clientX - r.left, e.clientY - r.top);
      }
    }
    view.addEventListener('pointerup', up);
    view.addEventListener('pointercancel', function (e) { delete pts[e.pointerId]; pinchD = 0; });
    view.addEventListener('wheel', function (e) {
      e.preventDefault(); var r = view.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    window.addEventListener('resize', function () { if (!lb.hidden) reset(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !lb.hidden) close(); });
  }
  function apply() { img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')'; }
  function clamp() {
    var vw = view.clientWidth, vh = view.clientHeight, w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    tx = w <= vw ? (vw - w) / 2 : Math.min(0, Math.max(vw - w, tx));
    ty = h <= vh ? (vh - h) / 2 : Math.min(0, Math.max(vh - h, ty));
  }
  function zoomAt(f, cx, cy) {
    var ns = Math.min(fit * 6, Math.max(fit, scale * f)); f = ns / scale;
    tx = cx - (cx - tx) * f; ty = cy - (cy - ty) * f; scale = ns; clamp(); apply();
  }
  function reset() {
    var vw = view.clientWidth, vh = view.clientHeight;
    fit = Math.min(vw / img.naturalWidth, vh / img.naturalHeight) * 0.98;
    scale = fit; tx = 0; ty = 0; clamp(); apply();
  }
  function open(n, btn, kind) {
    if (!lb) build();
    lastFocus = btn || document.activeElement;
    var label = kind ? kind + ' sprinkler sheet' : 'sprinkler sheet';
    title.textContent = 'Hole ' + n + ' ' + label;
    full.href = 'assets/sheets/hole' + n + (kind === 'green' ? '_green' : '') + '_sheet.webp';
    img.alt = 'Hole ' + n + ' colour-coded ' + label;
    lb.hidden = false; document.documentElement.style.overflow = 'hidden';
    img.onload = reset; img.src = full.href; if (img.complete && img.naturalWidth) reset();
    lb.querySelector('[data-z="x"]').focus();
  }
  function close() {
    lb.hidden = true; document.documentElement.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  list.forEach(function (n) {
    var main = document.querySelector('.tile-main[href="hole' + n + '.html"]');
    if (!main) return;
    var tile = main.closest('.tile'); if (!tile || tile.querySelector('.sheet-btn')) return;
    var two = greens.indexOf(n) >= 0;
    (two ? ['fairway', 'green'] : ['']).forEach(function (kind) {
      var b = document.createElement('button'), label = kind ? kind + ' sheet' : 'sprinkler sheet';
      b.type = 'button'; b.className = 'sheet-btn';
      b.setAttribute('aria-label', 'Hole ' + n + ' ' + (kind ? kind + ' sprinkler sheet' : 'sprinkler sheet'));
      b.innerHTML = '<img src="assets/sheets/hole' + n + (kind === 'green' ? '_green' : '') + '_sheet_thumb.webp" alt="" loading="lazy" decoding="async"><span>' +
        label.charAt(0).toUpperCase() + label.slice(1) + '</span>';
      b.addEventListener('click', function () { open(n, b, kind); });
      tile.appendChild(b);
    });
  });
})();
