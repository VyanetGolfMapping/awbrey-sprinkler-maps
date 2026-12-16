/*
 * Awbrey Glen sprinkler map editor (shared by hole1.html … hole18.html).
 * ---------------------------------------------------------------------
 * - A visible "Edit" button on the Sprinkler ID and Sprinkler Spray tabs.
 * - Anyone can tap Edit and drag heads/valves or turn 180° fans as a DEMO.
 *   Demo changes are never saved: Done or a reload throws them away.
 * - "Save" asks for the passcode once per device (remembered in localStorage),
 *   then writes the changes through the active save adapter.
 *
 * Passcode: only a SHA-256 placeholder check in the browser. Anyone who reads
 * this file can bypass it, so it is NOT security. Real protection must come
 * from the shared database, whose save RPC re-checks the passcode server-side
 * (see CONFIG below, EDITOR.md and supabase_setup.sql).
 *
 * Saved edits are stored as overrides keyed by head id
 * ({x, y} in page pixels of the hole photo, plus fan_deg for 180° heads) and
 * are applied over the shipped data (const D in each page) on load.
 */
(function(){
'use strict';

/* ======================= CONFIG (edit here) ======================= */
// Shared database (Supabase, Blake's "Awbrey Glen Mapping" project).
// The publishable key is public by design; security comes from the database
// (see EDITOR.md / supabase_setup.sql): anyone may READ hole_edits, but writes
// only go through the save_hole_edits RPC, which checks the passcode server-side.
// Set SUPABASE_KEY = '' to switch the shared database off (device-only saving).
const SUPABASE_URL = 'https://ztyypjyawqmpklgkvozl.supabase.co';
const SUPABASE_KEY = 'sb_publishable_V-hBo2HvC1Pho2K1Ykm5Yg_NE4vATmQ';
const CONFIG = Object.assign({
  // SHA-256 of the editor passcode (placeholder: "awbrey2026"). Used when the
  // shared database is off or not set up yet.
  passHash: '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84',
  supabaseUrl: SUPABASE_URL,
  supabaseKey: SUPABASE_KEY,
  supabaseTable: 'hole_edits'
}, window.AWBREY_EDITOR_CONFIG || {});
/* ================================================================== */

if (typeof D === 'undefined' || !D.heads || typeof ov === 'undefined') return;
const HOLE = D.hole;
const LS_UNLOCK = 'awbrey-editor-unlocked', LS_PASS = 'awbrey-editor-pass';
const lsKey = h => 'awbrey-edits-hole' + h;
const $e = id => document.getElementById(id);
const byId = new Map(D.heads.map(h => [h.id, h]));
const ORIG = new Map(D.heads.map(h => [h.id, {x: h.x, y: h.y, a: h.a}]));
const isFan = h => h.kind !== 'valve' && h.t === 180 && h.a != null;
const r1 = v => Math.round(v * 10) / 10;
const norm = a => ((a % 360) + 360) % 360;

// label <text> per head (created in the same order as D.heads)
D.heads.forEach((h, i) => { h.lb = gL.children[i] || null; });

/* ---------------- save adapters ---------------- */
// edits = { [head_id]: {x, y, a?} }  (only heads that differ from the shipped data)
// Stored document (localStorage, Supabase data column, same idea as Export):
//   { hole, updated_at, edits }
const LocalAdapter = {
  name: 'This device', shared: false,
  async load(hole){ try { const o = JSON.parse(localStorage.getItem(lsKey(hole)) || 'null'); return (o && o.edits) || null; } catch(e){ return null; } },
  async save(hole, edits){ if (!Object.keys(edits).length) return this.clear(hole); localStorage.setItem(lsKey(hole), JSON.stringify({hole, updated_at: new Date().toISOString(), edits})); },
  async clear(hole){ localStorage.removeItem(lsKey(hole)); }
};
/* Shared remote adapter (Supabase REST / PostgREST), see supabase_setup.sql:
 *   read:  GET  /rest/v1/hole_edits?hole=eq.N&select=data
 *   check: POST /rest/v1/rpc/editor_check     {p_pass}               -> true/false
 *   save:  POST /rest/v1/rpc/save_hole_edits  {p_pass,p_hole,p_data} ({} deletes the row)
 * OFF when the URL or key is empty. If the table/RPCs are not set up yet
 * (404 / PGRST202 / PGRST205) it marks itself "missing" for this browser
 * session so clients don't keep hitting it, and the editor falls back to the
 * local passcode check + localStorage. */
const MISSING_KEY = 'awbrey-remote-missing';
class RemoteError extends Error { constructor(msg, missing, auth){ super(msg); this.missing = !!missing; this.auth = !!auth; } }
const RemoteAdapter = {
  name: 'Shared database', shared: true,
  get configured(){ return !!(CONFIG.supabaseUrl && CONFIG.supabaseKey); },
  get missing(){ try { const t = +sessionStorage.getItem(MISSING_KEY); return t && Date.now() - t < 10 * 60 * 1000; } catch(e){ return false; } },
  get enabled(){ return this.configured && !this.missing; },
  markMissing(){ try { sessionStorage.setItem(MISSING_KEY, String(Date.now())); } catch(e){} },
  markPresent(){ try { sessionStorage.removeItem(MISSING_KEY); } catch(e){} },
  hdr(){ return {apikey: CONFIG.supabaseKey, Authorization: 'Bearer ' + CONFIG.supabaseKey, 'Content-Type': 'application/json'}; },
  base(){ return CONFIG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/'; },
  async req(path, opt){
    let r; try { r = await fetch(this.base() + path, Object.assign({headers: this.hdr()}, opt || {})); }
    catch(e){ throw new RemoteError('could not reach the shared database'); }
    let body = null; try { body = await r.json(); } catch(e){}
    if (!r.ok){
      const code = body && body.code, msg = (body && (body.message || body.hint)) || ('HTTP ' + r.status);
      const missing = r.status === 404 || code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883';
      if (missing) this.markMissing();
      throw new RemoteError(missing ? 'the shared database is not set up yet' : msg, missing, /passcode/i.test(msg));
    }
    this.markPresent(); return body;
  },
  async load(hole){ const rows = await this.req(CONFIG.supabaseTable + '?hole=eq.' + hole + '&select=data');
    return rows && rows[0] && rows[0].data ? (rows[0].data.edits || {}) : null; },
  async check(pass){ return (await this.req('rpc/editor_check', {method: 'POST', body: JSON.stringify({p_pass: pass})})) === true; },
  async save(hole, edits, pass){ const n = Object.keys(edits).length;
    await this.req('rpc/save_hole_edits', {method: 'POST', body: JSON.stringify({p_pass: pass, p_hole: hole, p_data: n ? {hole, updated_at: new Date().toISOString(), edits} : {}})}); },
  async clear(hole, pass){ return this.save(hole, {}, pass); }
};

/* ---------------- state helpers ---------------- */
function snapshot(){ const m = new Map(); for (const h of D.heads) m.set(h.id, {x: h.x, y: h.y, a: h.a}); return m; }
function diffFromOrig(){
  const out = {};
  for (const h of D.heads){ const o = ORIG.get(h.id);
    if (Math.abs(h.x - o.x) > .05 || Math.abs(h.y - o.y) > .05 || (isFan(h) && Math.abs(norm(h.a) - norm(o.a)) > .05)){
      out[h.id] = {x: r1(h.x), y: r1(h.y)}; if (isFan(h)) out[h.id].a = r1(norm(h.a)); } }
  return out;
}
function sameState(a, b){ for (const [id, s] of a){ const t = b.get(id); if (!t || t.x !== s.x || t.y !== s.y || t.a !== s.a) return false; } return true; }
let sprayStale = false;
function render(h){
  h.el.setAttribute('cx', h.x); h.el.setAttribute('cy', h.y);
  if (h.lb){ h.lb.setAttribute('x', h.x + R * 1.3); h.lb.setAttribute('y', h.y - R * 1.1); }
  if (h.sg) { const tr = 'translate(' + h.x + ' ' + h.y + ') rotate(' + (isFan(h) ? h.a : hsh(h.id)) + ')'; h.sg.setAttribute('transform', tr); if (h.sf) h.sf.setAttribute('transform', tr); }
  sprayStale = true;
  if (window.sprayRefit) window.sprayRefit();
}
function setState(h, s){ h.x = s.x; h.y = s.y; if (isFan(h) && s.a != null) h.a = s.a; render(h); }
function applyEdits(edits){
  for (const h of D.heads){ const o = ORIG.get(h.id), e = edits && edits[h.id];
    setState(h, e ? {x: +e.x, y: +e.y, a: e.a != null ? +e.a : o.a} : o); }
  updHandles(); refresh3dSpray();
}
// 3D "Spray" drape is painted once from D.heads; rebuild it after edits
async function refresh3dSpray(){
  if (!sprayStale || typeof T3 === 'undefined' || !T3 || !T3.tex || !T3.tex.spray) return;
  sprayStale = false;
  const im = await loadImg(D.t3.tex.photo), c = document.createElement('canvas'); c.width = T3.tw; c.height = T3.th;
  const x = c.getContext('2d'); x.drawImage(im, 0, 0, T3.tw, T3.th); sprayOnCanvas(x);
  T3.tex.spray = new Uint32Array(x.getImageData(0, 0, T3.tw, T3.th).data.buffer.slice(0));
  if (cur === '3d') draw3d();
}

/* ---------------- optional green / cart-path masks ----------------
 * If D.avoid (or window.AWBREY_AVOID) is set ({green:[poly...], path:[poly...]},
 * polygons as [[x,y],...] in page pixels) the popup warns when a head is
 * dropped on a green or cart path. Without masks there is simply no warning. */
const AVOID = D.avoid || window.AWBREY_AVOID || null;
function inPoly(x, y, p){ let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++){ const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function onWhat(h){ if (!AVOID) return null; for (const k of ['green', 'path']) for (const p of (AVOID[k] || [])) if (inPoly(h.x, h.y, p)) return k === 'green' ? 'the green' : 'a cart path'; return null; }

/* ---------------- UI ---------------- */
const ui = document.createElement('div'); ui.id = 'edUI';
ui.innerHTML =
 '<button id="edBtn" type="button" aria-label="Edit sprinkler heads"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75L3 17.25zm17.7-10.2a1 1 0 0 0 0-1.42l-2.33-2.33a1 1 0 0 0-1.42 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg><span>Edit</span></button>' +
 '<div id="edBar" role="toolbar" aria-label="Editor"><div id="edMsg"></div><div id="edBtns">' +
 '<button id="edSave" type="button">Save</button><button id="edUndo" type="button">Undo</button>' +
 '<button id="edReset" type="button">Reset to original</button>' +
 '<button id="edExport" type="button" class="edU">Export changes</button><button id="edImport" type="button" class="edU">Import changes</button>' +
 '<button id="edLock" type="button" class="edU" title="Forget the passcode on this device">Lock</button>' +
 '<button id="edDone" type="button">Done</button></div></div>' +
 '<div id="edToast"></div><input id="edFile" type="file" accept="application/json,.json" hidden>' +
 '<div id="edModal" role="dialog" aria-modal="true" aria-labelledby="edMT"><form id="edForm"><b id="edMT">Enter passcode to save</b>' +
 '<p>Saving is for Vyanet Golf Mapping and the course. Demo edits stay unsaved.</p>' +
 '<input id="edPass" type="password" autocomplete="current-password" placeholder="Passcode" aria-label="Passcode">' +
 '<div id="edErr"></div><div class="edRow"><button type="button" id="edCancel">Cancel</button><button type="submit" id="edOk">Unlock &amp; save</button></div></form></div>';
document.body.append(ui);
const edBtn = $e('edBtn'), edBar = $e('edBar'), edMsg = $e('edMsg');
const gEd = mk('g', {id: 'edHandles'}), gRing = mk('g', {id: 'edRing'}); ov.append(gEd, gRing);
const ring = [mk('circle', {class: 'edR0'}), mk('circle', {class: 'edR1'}), mk('path', {class: 'edX'})]; gRing.append(...ring);
function updRing(){ const h = selId && byId.get(selId); const show = editing && editableTab() && !!h; gRing.style.display = show ? '' : 'none'; if (!show) return;
  const rr = 17 / sc, g = 7 / sc; for (const c of ring.slice(0, 2)){ c.setAttribute('cx', h.x); c.setAttribute('cy', h.y); c.setAttribute('r', rr); }
  ring[0].setAttribute('stroke-width', 5 / sc); ring[1].setAttribute('stroke-width', 2.2 / sc); ring[2].setAttribute('stroke-width', 1.5 / sc);
  ring[2].setAttribute('d', 'M' + (h.x - rr - g) + ' ' + h.y + 'h' + (2 * g) + 'M' + (h.x + rr - g) + ' ' + h.y + 'h' + (2 * g) + 'M' + h.x + ' ' + (h.y - rr - g) + 'v' + (2 * g) + 'M' + h.x + ' ' + (h.y + rr - g) + 'v' + (2 * g)); }

let editorPass = '', unlocked = false;
try { if (localStorage.getItem(LS_UNLOCK) === CONFIG.passHash){ unlocked = true; editorPass = localStorage.getItem(LS_PASS) || ''; } } catch(e){}
let editing = false;
let sessionStart = null, savedState = snapshot(), undoStack = [];
const editableTab = () => cur === 'ids' || cur === 'spray';
function dirty(){ return !sameState(snapshot(), savedState); }
function toast(t, ms){ const el = $e('edToast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), ms || 2600); }
function sync(){
  const top = (typeof barH === 'function' ? barH() : 0);
  const show = editableTab();
  edBtn.style.display = show && !editing ? '' : 'none';
  edBtn.style.top = (top + 8) + 'px';
  edBar.style.display = show && editing ? 'flex' : 'none';
  edBar.style.top = top + 'px';
  document.body.classList.toggle('editing', editing && show);
  document.body.classList.toggle('edUnlocked', unlocked);
  if (editing){
    const how = cur === 'spray' ? 'Drag a head to move it; drag a white knob to turn a 180° fan.' : 'Drag a head or valve to move it. Zoom in for precise placing.';
    edMsg.innerHTML = (unlocked ? '<b class="edOk">Editing, changes will save</b>' : '<b class="edDemo">Demo mode: changes aren\'t saved</b>') +
      '<span>' + how + (dirty() ? ' · <i>unsaved changes</i>' : '') + '</span>';
    $e('edUndo').disabled = !undoStack.length;
  }
  updHandles();
}
function enter(){
  editing = true; sessionStart = snapshot(); undoStack = [];
  if (!headsOn) setHeads(true);
  sync(); toast(unlocked ? 'Editing: drag heads to move them, then Save.' : 'Demo mode: try dragging a head. Nothing is saved.');
}
function exitEdit(){
  if (unlocked && dirty()){
    if (confirm('Save your changes to Hole ' + HOLE + ' before leaving edit mode?\nOK = Save, Cancel = discard')) { doSave(true); return; }
  }
  if (!sameState(snapshot(), savedState)){ for (const h of D.heads) setState(h, savedState.get(h.id)); refresh3dSpray(); }
  editing = false; undoStack = []; clearSel(); sync();
}
function clearSel(){ pop.style.display = 'none'; if (selId){ const o = byId.get(selId); o && o.el.classList.remove('sel'); selId = null; } gSp.classList.remove('hasSel'); document.querySelectorAll('#spray .sp.on').forEach(e => e.classList.remove('on')); updRing(); }
edBtn.onclick = enter;
$e('edDone').onclick = exitEdit;
$e('edUndo').onclick = () => { const u = undoStack.pop(); if (!u) return; const h = byId.get(u.id); setState(h, u); afterChange(h); sync(); };
$e('edReset').onclick = async () => {
  if (unlocked){
    if (!confirm('Reset Hole ' + HOLE + ' to the original layout? This removes all saved changes for this hole.')) return;
    pushAll(); applyEdits({});
    if (RemoteAdapter.enabled) toast('Resetting…', 15000);
    try { const where = await persist({}); savedState = snapshot(); toast(savedMsg(where, 'Hole ' + HOLE + ' reset to the original layout.'), 4000); }
    catch(e){ savedState = snapshot(); toast('Reset on this device, but couldn\'t reach the shared database (' + e.message + ').', 7000); }
  } else { pushAll(); applyEdits({}); toast('Back to the original layout (demo).'); }
  clearSel(); sync();
};
$e('edSave').onclick = () => doSave(false);
$e('edLock').onclick = () => { forgetPass(); toast('Locked. Saving will ask for the passcode again.'); sync(); };
$e('edExport').onclick = () => {
  const edits = diffFromOrig();
  const out = {format: 'awbrey-sprinkler-edits', version: 1, hole: HOLE, exported_at: new Date().toISOString(),
    edits: Object.entries(edits).map(([id, e]) => ({head_id: id, x: e.x, y: e.y, fan_deg: e.a == null ? null : e.a}))};
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 1)], {type: 'application/json'}));
  a.download = 'awbrey-hole' + HOLE + '-edits.json'; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast('Exported ' + out.edits.length + ' changed heads.');
};
$e('edImport').onclick = () => $e('edFile').click();
$e('edFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.hole != null && +j.hole !== HOLE) throw new Error('that file is for Hole ' + j.hole);
    const list = Array.isArray(j.edits) ? j.edits : Object.entries(j.edits || {}).map(([id, e]) => ({head_id: id, x: e.x, y: e.y, fan_deg: e.a}));
    const edits = {}; let n = 0, skip = 0;
    for (const e of list){ if (!byId.has(e.head_id) || !isFinite(e.x) || !isFinite(e.y)){ skip++; continue; } edits[e.head_id] = {x: +e.x, y: +e.y, a: e.fan_deg == null ? undefined : +e.fan_deg}; n++; }
    pushAll(); applyEdits(edits); sync();
    toast('Imported ' + n + ' heads' + (skip ? ' (' + skip + ' unknown ids skipped)' : '') + '. Tap Save to keep them.', 4500);
  } catch(e){ toast('Import failed: ' + e.message, 5000); }
};
function pushAll(){ /* one undo step per head, so Undo walks back a reset/import */ for (const h of D.heads) undoStack.push({id: h.id, x: h.x, y: h.y, a: h.a}); if (undoStack.length > 5000) undoStack.splice(0, undoStack.length - 5000); }

/* ---------------- passcode ---------------- */
async function sha256hex(s){
  if (window.crypto && crypto.subtle){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  return sha256js(s);
}
function sha256js(ascii){ // small fallback for non-secure contexts
  const rr = (v, a) => (v >>> a) | (v << (32 - a)); const K = [], H = []; let p = 0;
  for (let c = 2; p < 64; c++){ let isP = true; for (let d = 2; d * d <= c; d++) if (c % d === 0){ isP = false; break; } if (isP){ if (p < 8) H[p] = (Math.pow(c, .5) * 4294967296) | 0; K[p++] = (Math.pow(c, 1 / 3) * 4294967296) | 0; } }
  const bytes = [...new TextEncoder().encode(ascii)], bl = bytes.length * 8; bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bl >>> (i * 8)) & 255);
  for (let j = 0; j < bytes.length; j += 64){ const w = []; for (let i = 0; i < 16; i++) w[i] = (bytes[j + i * 4] << 24) | (bytes[j + i * 4 + 1] << 16) | (bytes[j + i * 4 + 2] << 8) | bytes[j + i * 4 + 3];
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++){ if (i >= 16){ const w15 = w[i - 15], w2 = w[i - 2]; w[i] = (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0; }
      const t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
    const v = [a, b, c, d, e, f, g, h]; for (let i = 0; i < 8; i++) H[i] = (H[i] + v[i]) | 0; }
  return H.map(x => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
function askPass(){
  return new Promise(res => {
    const m = $e('edModal'), inp = $e('edPass'), err = $e('edErr');
    m.classList.add('on'); inp.value = ''; err.textContent = ''; setTimeout(() => inp.focus(), 30);
    const done = v => { m.classList.remove('on'); $e('edForm').onsubmit = null; $e('edCancel').onclick = null; res(v); };
    $e('edCancel').onclick = () => done(false);
    $e('edForm').onsubmit = async ev => { ev.preventDefault();
      const v = inp.value; let ok = null; $e('edOk').disabled = true; err.textContent = 'Checking…';
      if (RemoteAdapter.enabled){ try { ok = await RemoteAdapter.check(v); } catch(e){ ok = null; } }
      if (ok === null) ok = (await sha256hex(v)) === CONFIG.passHash;   // local check when the shared database is off / not set up
      $e('edOk').disabled = false;
      if (ok){ setPass(v); done(true); }
      else { err.textContent = 'Wrong passcode. Changes stay as an unsaved demo.'; inp.select(); } };
  });
}
function setPass(v){ editorPass = v; unlocked = true; try { localStorage.setItem(LS_UNLOCK, CONFIG.passHash); localStorage.setItem(LS_PASS, v); } catch(e){} }
function forgetPass(){ editorPass = ''; unlocked = false; try { localStorage.removeItem(LS_UNLOCK); localStorage.removeItem(LS_PASS); } catch(e){} }
// Saves always go to this device; with the shared database they also go there.
async function persist(edits){
  await LocalAdapter.save(HOLE, edits);
  if (!RemoteAdapter.configured) return 'device';
  if (RemoteAdapter.missing) return 'device-missing';
  try { await RemoteAdapter.save(HOLE, edits, editorPass); return 'shared'; }
  catch(e){ if (e.auth){ forgetPass(); } if (e.missing) return 'device-missing'; throw e; }
}
function savedMsg(where, what){
  if (where === 'shared') return what + ' Saved for everyone.';
  if (where === 'device-missing') return what + ' Saved on this device only (the shared database isn\'t set up yet).';
  return what + ' Saved on this device.';
}
async function doSave(thenExit){
  if (!unlocked && !(await askPass())){ sync(); return; }
  const edits = diffFromOrig(), n = Object.keys(edits).length;
  if (RemoteAdapter.enabled) toast('Saving…', 15000);
  try { const where = await persist(edits); savedState = snapshot(); sessionStart = snapshot();
    toast(savedMsg(where, n + ' changed head' + (n === 1 ? '' : 's') + ' on Hole ' + HOLE + '.'), 4000);
    if (thenExit){ editing = false; undoStack = []; clearSel(); }
  } catch(e){ savedState = snapshot();
    toast('Couldn\'t save to the shared database (' + e.message + '). Your changes are kept on this device' + (unlocked ? '' : '; enter the passcode again to retry') + '.', 7000); }
  sync();
}

/* ---------------- popup text in edit mode ---------------- */
const _popHtml = popHtml;
popHtml = function(h){
  let s = _popHtml(h);
  if (editing){
    const o = ORIG.get(h.id), ft = Math.hypot(h.x - o.x, h.y - o.y) / PXF;
    s = '<div class="edPopId">' + h.id + '</div>' + s.replace(/^<b>[^<]*<\/b><br>/, '');
    s += '<div class="edPopNote">' + (ft > .3 ? 'Moved ' + ft.toFixed(1) + ' ft from the original' : 'At its original spot') +
      (isFan(h) ? ' · fan faces ' + Math.round(norm(h.a)) + '°' : '') + '</div>';
    const w = onWhat(h); if (w) s += '<div class="edWarn">⚠ This ' + (h.kind === 'valve' ? 'valve' : 'head') + ' is on ' + w + '.</div>';
  }
  return s;
};

/* ---------------- rotate handles (Spray tab) ---------------- */
let knobs = [];
function updHandles(){
  updRing();
  const show = editing && cur === 'spray';
  gEd.style.display = show ? '' : 'none'; if (!show) return;
  if (!knobs.length) for (const h of D.heads){ if (!isFan(h)) continue;
    const ln = mk('line', {class: 'edArm'}), kb = mk('circle', {class: 'edKnob'}), ar = mk('path', {class: 'edArr'});
    gEd.append(ln, ar, kb); knobs.push({h, ln, kb, ar}); }
  const L = Math.min(RS * .9, 78 / sc), kr = 11 / sc, tiny = RS * sc < 26;
  gEd.classList.toggle('tiny', tiny);
  for (const k of knobs){ const h = k.h, a = h.a * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const x1 = h.x + c * L, y1 = h.y + s * L;
    k.ln.setAttribute('x1', h.x); k.ln.setAttribute('y1', h.y); k.ln.setAttribute('x2', x1); k.ln.setAttribute('y2', y1); k.ln.setAttribute('stroke-width', 3 / sc);
    k.kb.setAttribute('cx', x1); k.kb.setAttribute('cy', y1); k.kb.setAttribute('r', kr); k.kb.setAttribute('stroke-width', 2.5 / sc);
    const q = 5 / sc; // small curved-arrow hint around the knob
    k.ar.setAttribute('d', 'M' + (x1 - s * q * 2.2) + ' ' + (y1 + c * q * 2.2) + 'L' + (x1 + s * q * 2.2) + ' ' + (y1 - c * q * 2.2));
    k.ar.setAttribute('stroke-width', 1.6 / sc);
    k.kp = [x1, y1]; }
}
const _apply = apply;
apply = function(){ const r = _apply.apply(this, arguments); if (editing) updHandles(); return r; };
const _setView = setView;
setView = function(){ const r = _setView.apply(this, arguments); if (cur === '3d') refresh3dSpray(); if (editing && editableTab() && !headsOn) setHeads(true); sync(); return r; };
window.addEventListener('resize', () => setTimeout(sync, 0));

/* ---------------- dragging ---------------- */
let drag = null, swallowClick = false;
function scr(x, y){ const rc = view.getBoundingClientRect(); return [rc.left + tx + x * sc, rc.top + ty + y * sc]; }
function toMap(cx, cy){ const rc = view.getBoundingClientRect(); return [(cx - rc.left - tx) / sc, (cy - rc.top - ty) / sc]; }
function hit(cx, cy, touch){
  const tol = touch ? 26 : 14;
  if (cur === 'spray' && !gEd.classList.contains('tiny')){ let best = null, bd = 1e9;
    for (const k of knobs){ if (!k.kp) continue; const [sx, sy] = scr(k.kp[0], k.kp[1]), d = Math.hypot(sx - cx, sy - cy); if (d < tol + 6 && d < bd){ bd = d; best = k; } }
    if (best) return {kind: 'rot', h: best.h}; }
  let best = null, bd = 1e9;
  for (const h of D.heads){ const [sx, sy] = scr(h.x, h.y), rr = (+h.el.getAttribute('r') || 10) * sc, d = Math.hypot(sx - cx, sy - cy) - rr; if (d <= tol && d < bd){ bd = d; best = h; } }
  return best ? {kind: 'move', h: best} : null;
}
function showPop(h, follow){
  pop.innerHTML = popHtml(h); pop.style.display = 'block';
  const [sx, sy] = scr(h.x, h.y), pw = pop.offsetWidth, ph = pop.offsetHeight;
  // while dragging keep the popup clear of the finger: above-left of the head
  let px = follow ? sx - pw / 2 : sx + 16, py = follow ? sy - ph - 46 : sy + 18;
  if (py < 6) py = sy + 46; if (py + ph > innerHeight - 8) py = sy - ph - 18;
  pop.style.left = Math.max(6, Math.min(px, innerWidth - pw - 8)) + 'px'; pop.style.top = Math.max(6, py) + 'px';
}
function selectH(h){ if (selId && selId !== h.id){ const o = byId.get(selId); o && o.el.classList.remove('sel'); } selId = h.id; h.el.classList.add('sel'); updRing();
  document.querySelectorAll('#spray .sp.on').forEach(e => e.classList.remove('on')); if (h.sg) h.sg.classList.add('on'); gSp.classList.toggle('hasSel', !!h.sg); }
function afterChange(h){ render(h); updHandles(); if (selId === h.id && pop.style.display === 'block') showPop(h); }

window.addEventListener('pointerdown', e => {
  if (!editing || !editableTab() || drag) return;
  if (!view.contains(e.target)) return;
  const touch = e.pointerType !== 'mouse', t = hit(e.clientX, e.clientY, touch); if (!t) return;
  e.stopPropagation(); e.preventDefault();
  const h = t.h, [mx, my] = toMap(e.clientX, e.clientY);
  drag = {id: e.pointerId, kind: t.kind, h, sx: e.clientX, sy: e.clientY, ox: h.x - mx, oy: h.y - my, moved: false, before: {id: h.id, x: h.x, y: h.y, a: h.a}, touch};
  selectH(h); showPop(h, true);
}, true);
window.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return; e.stopPropagation(); e.preventDefault();
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (drag.touch ? 6 : 3)) return;
  drag.moved = true; const h = drag.h, [mx, my] = toMap(e.clientX, e.clientY);
  if (drag.kind === 'move'){ h.x = Math.max(0, Math.min(D.w, mx + drag.ox)); h.y = Math.max(0, Math.min(D.h, my + drag.oy)); }
  else { h.a = r1(norm(Math.atan2(my - h.y, mx - h.x) * 180 / Math.PI)); }
  render(h); updHandles(); showPop(h, true);
}, true);
function endDrag(e){
  if (!drag || e.pointerId !== drag.id) return; e.stopPropagation();
  const d = drag; drag = null; swallowClick = true; setTimeout(() => { swallowClick = false; }, 350);
  if (d.moved){ const h = d.h; h.x = r1(h.x); h.y = r1(h.y); undoStack.push(d.before); afterChange(h); refresh3dSpray(); sync(); }
  showPop(d.h);
}
window.addEventListener('pointerup', endDrag, true);
window.addEventListener('pointercancel', endDrag, true);
window.addEventListener('click', e => { if (swallowClick && view.contains(e.target)){ e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);
// fine nudging with the arrow keys (Shift = 10x)
window.addEventListener('keydown', e => {
  if (!editing || !editableTab() || !selId || /INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName)) return;
  const dir = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key]; if (!dir) return;
  e.preventDefault(); e.stopPropagation();
  const h = byId.get(selId), st = (e.shiftKey ? 10 : 1) / sc;
  undoStack.push({id: h.id, x: h.x, y: h.y, a: h.a}); h.x = r1(h.x + dir[0] * st); h.y = r1(h.y + dir[1] * st);
  afterChange(h); showPop(h); refresh3dSpray(); sync();
}, true);

/* ---------------- load saved edits ----------------
 * Shared database row (if any) wins over this device's saved copy. */
(async () => {
  let ed = null;
  if (RemoteAdapter.enabled){ try { ed = await RemoteAdapter.load(HOLE); } catch(e){ ed = null; } }
  if (!ed) ed = await LocalAdapter.load(HOLE);
  if (ed && Object.keys(ed).length){ applyEdits(ed); savedState = snapshot(); }
  sync();
})();
sync();

window.SprinklerEditor = {config: CONFIG, LocalAdapter, RemoteAdapter, get editing(){ return editing; }, get unlocked(){ return unlocked; }, diff: diffFromOrig, enter, exit: exitEdit, save: doSave};
})();
