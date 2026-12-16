/*
 * Awbrey Glen: "Show spray" on the Thermal tab (shared by hole1.html ... hole18.html).
 * ---------------------------------------------------------------------------------
 * Adds a "Show spray" on/off button to the Thermal tab. When on, the same spray
 * coverage drawn on the Sprinkler Spray tab (the SVG group #spray: fitted dashed
 * circles for 360 heads, half circles for 180 heads) is shown over the thermal
 * image, together with the head and valve dots, so a head can be tapped for its
 * details, maintenance log and "Play spray" animation.
 * Off by default. The on/off choice is kept while switching tabs on the page.
 * Link option: hole8.html#v=thermal&spray=1 opens the Thermal tab with spray shown
 * (the page records the link it was opened with in window.__tsEntryHash, because
 * the page rewrites the address bar when it starts).
 * Load AFTER assets/editor.js, assets/headlog.js and assets/sprayanim.js.
 */
(function(){
'use strict';
if (typeof D === 'undefined' || typeof gSp === 'undefined' || typeof setView !== 'function' || typeof cur === 'undefined') return;

var on = false, forcedHeads = false;

/* ---- css ---- */
var st = document.createElement('style');
st.textContent =
  '#bThermSpray{display:none;font-weight:600}' +
  '#bThermSpray.show{display:inline-block}' +
  /* thermal styling: very light fill so the red / yellow / blue thermal colours show through
     (overlaps would otherwise wash them out); the dark dashed outlines carry the coverage shape */
  '#spray.ts .fc{stroke-width:2.2;fill-opacity:.07}' +
  '#spray.ts .sp.on .fc{stroke-width:3.2;fill-opacity:.2}' +
  '#legend .tsNote{margin-top:4px;color:#e6efe9}';
document.head.appendChild(st);

/* ---- button ---- */
var btn = document.createElement('button');
btn.id = 'bThermSpray'; btn.type = 'button'; btn.textContent = 'Show spray';
btn.setAttribute('aria-pressed', 'false'); btn.title = 'Show or hide the sprinkler spray coverage on the thermal view';
var row = document.getElementById('rowS'), ht = document.getElementById('headTools');
row.insertBefore(btn, row.firstChild); // first in the row so it is visible on phones without scrolling the row
btn.onclick = function(){ setOn(!on); };

function thermalOn(){ return cur === 'thermal' && on; }

function applyOverlay(){
  var t = thermalOn();
  btn.classList.toggle('show', cur === 'thermal');
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  gSp.classList.toggle('ts', t);
  if (cur === 'thermal'){
    gSp.style.display = t ? '' : 'none';
    if (t && !headsOn){ forcedHeads = true; setHeads(true); }
    if (!t && forcedHeads){ forcedHeads = false; setHeads(false); }
    if (!t && window.SprayAnim && SprayAnim.playing) SprayAnim.stop();
  } else if (forcedHeads){
    forcedHeads = false; // setView already applied the new tab's own Heads default
  }
  if (typeof renderLegend === 'function' && cur === 'thermal') renderLegend();
}

function setOn(v){
  on = !!v;
  applyOverlay();
  hashSave();
}

/* if the user switches Heads off by hand while the overlay is on, don't switch them back later */
var _setHeads = setHeads;
setHeads = function(v){ if (!v) forcedHeads = false; return _setHeads.apply(this, arguments); };

var _setView = setView;
setView = function(){ var r = _setView.apply(this, arguments); applyOverlay(); return r; };

var _hashSave = hashSave;
hashSave = function(){
  var r = _hashSave.apply(this, arguments);
  if (cur === 'thermal' && on) history.replaceState(null, '', location.hash + '&spray=1');
  return r;
};

var _legend = renderLegend;
renderLegend = function(){
  var r = _legend.apply(this, arguments);
  if (thermalOn()){
    var L = document.getElementById('legend');
    var n = document.createElement('div'); n.className = 'tsNote';
    n.textContent = 'Spray overlay: light yellow circle with dashed outline = coverage of a 360\u00b0 head, light green half circle = coverage of a 180\u00b0 head. Tap a dot for details and to play its spray.';
    var hk = L.querySelector('.hk'); if (hk) L.insertBefore(n, hk); else L.appendChild(n);
  }
  return r;
};

/* link option */
var entry = typeof window.__tsEntryHash === 'string' ? window.__tsEntryHash : location.hash;
var p = new URLSearchParams(entry.slice(1));
if (p.get('spray') === '1') on = true;
applyOverlay();
hashSave();

window.ThermalSpray = { set: setOn, get on(){ return on; } };
})();
