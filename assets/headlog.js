/*
 * Awbrey Glen per-head maintenance log (shared by hole1.html … hole18.html).
 * --------------------------------------------------------------------------
 * Adds a "Maintenance log" button to the head popup (Sprinkler ID tab, Sprinkler
 * Spray tab and 3D). The button opens a sheet with that head's past entries
 * (newest first) and an "Add entry" form: Date, Name, Job description.
 *
 * Same passcode model as the editor (assets/editor.js, EDITOR.md):
 *  - anyone can open the log and fill the form as a DEMO; nothing is stored
 *  - Save asks for the passcode (re-checked on the server). If the editor was
 *    already unlocked on this device (same localStorage keys) it is reused
 *  - saved entries are visible to everyone; Delete only shows when unlocked
 *
 * Storage: Blake's Supabase (table public.head_logs, RPCs add_head_log and
 * delete_head_log, see headlog-supabase-setup.sql). Until that SQL has been run
 * the log quietly falls back to this device (localStorage) and says so.
 * Self-contained: no changes to editor.js needed. It wraps popHtml() like the
 * editor does, so load it AFTER assets/editor.js.
 */
(function(){
'use strict';
if (typeof D === 'undefined' || !D.heads || typeof popHtml !== 'function') return;

const ED = (window.SprinklerEditor && window.SprinklerEditor.config) || {};
const CFG = Object.assign({
  supabaseUrl: ED.supabaseUrl || 'https://ztyypjyawqmpklgkvozl.supabase.co',
  supabaseKey: ED.supabaseKey || 'sb_publishable_V-hBo2HvC1Pho2K1Ykm5Yg_NE4vATmQ',
  passHash: ED.passHash || '2bf86b496c3d32ca70d6e0b44744693a849e9cde22a920d64d4bd595561b7b84',
  table: 'head_logs',
  maxName: 80, maxDesc: 2000
}, window.AWBREY_HEADLOG_CONFIG || {});

const HOLE = D.hole;
const LS_UNLOCK = 'awbrey-editor-unlocked', LS_PASS = 'awbrey-editor-pass';   // shared with the editor
const LS_LOGS = 'awbrey-headlog-hole' + HOLE, LS_NAME = 'awbrey-headlog-name', MISSING_KEY = 'awbrey-headlog-missing';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---------- css (loaded from assets/headlog.css, injected so each page needs only one include) ---------- */
(function(){
  if (document.querySelector('link[data-headlog]')) return;
  let base = '';
  const me = document.currentScript || [].slice.call(document.scripts).filter(s => /assets\/headlog\.js/.test(s.src || ''))[0];
  if (me && me.src) base = me.src.replace(/headlog\.js.*$/, '');
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = (base || 'assets/') + 'headlog.css'; l.setAttribute('data-headlog', '1');
  document.head.appendChild(l);
})();

/* ---------- passcode (same keys as the editor) ---------- */
function savedPass(){ try { return localStorage.getItem(LS_UNLOCK) === CFG.passHash ? (localStorage.getItem(LS_PASS) || '') : ''; } catch(e){ return ''; } }
const unlocked = () => !!savedPass();
function setPass(v){ try { localStorage.setItem(LS_UNLOCK, CFG.passHash); localStorage.setItem(LS_PASS, v); } catch(e){} }
function forgetPass(){ try { localStorage.removeItem(LS_UNLOCK); localStorage.removeItem(LS_PASS); } catch(e){} }
async function sha256hex(s){
  if (window.crypto && crypto.subtle){ const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [].map.call(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join(''); }
  return null;
}

/* ---------- shared database (Supabase REST) ---------- */
class RErr extends Error { constructor(m, missing, auth){ super(m); this.missing = !!missing; this.auth = !!auth; } }
const remote = {
  get configured(){ return !!(CFG.supabaseUrl && CFG.supabaseKey); },
  get missing(){ try { const t = +sessionStorage.getItem(MISSING_KEY); return !!t && Date.now() - t < 10 * 60 * 1000; } catch(e){ return false; } },
  get enabled(){ return this.configured && !this.missing; },
  markMissing(){ try { sessionStorage.setItem(MISSING_KEY, String(Date.now())); } catch(e){} },
  markPresent(){ try { sessionStorage.removeItem(MISSING_KEY); } catch(e){} },
  async req(path, opt){
    let r;
    try { r = await fetch(CFG.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + path, Object.assign({headers: {apikey: CFG.supabaseKey, Authorization: 'Bearer ' + CFG.supabaseKey, 'Content-Type': 'application/json'}}, opt || {})); }
    catch(e){ throw new RErr('could not reach the shared database'); }
    let body = null; try { body = await r.json(); } catch(e){}
    if (!r.ok){
      const code = body && body.code, msg = (body && (body.message || body.hint)) || ('HTTP ' + r.status);
      const missing = r.status === 404 || code === 'PGRST202' || code === 'PGRST205' || code === '42P01' || code === '42883';
      if (missing) this.markMissing();
      throw new RErr(missing ? 'the shared database is not set up yet' : msg, missing, /passcode/i.test(msg));
    }
    this.markPresent(); return body;
  },
  list(){ return this.req(CFG.table + '?hole=eq.' + HOLE + '&select=id,head_id,log_date,name,description,created_at&order=log_date.desc,created_at.desc'); },
  check(pass){ return this.req('rpc/editor_check', {method: 'POST', body: JSON.stringify({p_pass: pass})}).then(v => v === true); },
  add(pass, e){ return this.req('rpc/add_head_log', {method: 'POST', body: JSON.stringify({p_pass: pass, p_hole: HOLE, p_head: e.head_id, p_date: e.log_date, p_name: e.name, p_desc: e.description})}); },
  del(pass, id){ return this.req('rpc/delete_head_log', {method: 'POST', body: JSON.stringify({p_pass: pass, p_id: id})}); }
};
/* ---------- this-device fallback ---------- */
const local = {
  all(){ try { const a = JSON.parse(localStorage.getItem(LS_LOGS) || '[]'); return Array.isArray(a) ? a : []; } catch(e){ return []; } },
  put(a){ try { if (a.length) localStorage.setItem(LS_LOGS, JSON.stringify(a)); else localStorage.removeItem(LS_LOGS); } catch(e){} },
  add(e){ const a = this.all(); a.push(Object.assign({id: 'L' + Date.now() + Math.random().toString(36).slice(2, 6), created_at: new Date().toISOString()}, e)); this.put(a); },
  del(id){ this.put(this.all().filter(x => x.id !== id)); }
};

/* ---------- state ---------- */
let cache = null, mode = 'shared', note = '', curHead = null, busy = false, askingDel = null;
const sortRows = a => a.slice().sort((x, y) => (y.log_date || '').localeCompare(x.log_date || '') || (y.created_at || '').localeCompare(x.created_at || ''));
async function refresh(){
  note = '';
  if (remote.enabled){
    try { cache = await remote.list(); mode = 'shared'; return; }
    catch(e){ mode = 'device'; note = e.missing ? 'Saved on this device only (the shared log isn\'t switched on yet).' : 'Couldn\'t reach the shared log, so this shows what\'s saved on this device.'; }
  } else { mode = 'device'; note = remote.configured ? 'Saved on this device only (the shared log isn\'t switched on yet).' : 'Saved on this device only.'; }
  cache = local.all();
}
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function fmtDate(s){ const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? MON[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : esc(s); }
const headLabel = id => { const h = D.heads.filter(z => z.id === id)[0]; return h && h.kind === 'valve' ? 'Valve' : 'Head'; };

/* ---------- popup button (wraps popHtml, same trick as the editor) ---------- */
const _popHtml = popHtml;
popHtml = function(h){
  return _popHtml(h) + '<div class="hlRow"><button type="button" class="hlBtn" data-hid="' + esc(h.id) + '">&#128221; Maintenance log</button></div>';
};
document.addEventListener('click', e => {
  const b = e.target && e.target.closest && e.target.closest('.hlBtn'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); openLog(b.getAttribute('data-hid'));
}, true);

/* ---------- sheet ---------- */
let root = null;
function build(){
  if (root) return;
  root = document.createElement('div'); root.id = 'hlRoot';
  root.innerHTML = '<div id="hlBack"></div><input id="hlTrap" type="text" readonly tabindex="-1" aria-hidden="true"><div id="hlSheet" role="dialog" aria-modal="true" aria-labelledby="hlTitle">' +
    '<div id="hlHead"><div><div id="hlTitle"></div><div id="hlSub"></div></div><button type="button" id="hlClose" aria-label="Close">&#10005;</button></div>' +
    '<div id="hlBody"><div id="hlNote"></div><div id="hlList"></div>' +
    '<form id="hlForm" autocomplete="off" novalidate><div id="hlFT">Add entry</div>' +
    '<div class="hlF"><label for="hlDate">Date</label><input id="hlDate" type="date" required></div>' +
    '<div class="hlF"><label for="hlName">Name</label><input id="hlName" type="text" maxlength="' + CFG.maxName + '" placeholder="Who did the work?" autocapitalize="words" required></div>' +
    '<div class="hlF"><label for="hlDesc">Job description</label><textarea id="hlDesc" rows="4" maxlength="' + CFG.maxDesc + '" placeholder="What was done? (e.g. replaced nozzle, adjusted arc)" required></textarea></div>' +
    '<div id="hlErr" role="alert"></div><div id="hlDemo"></div>' +
    '<div class="hlBtns"><button type="submit" id="hlSave">Save entry</button></div></form></div>' +
    '<div id="hlPassWrap"><form id="hlPassForm"><b>Enter passcode to save</b><p>Saved entries show for everyone.</p>' +
    '<input id="hlPass" type="password" autocomplete="off" placeholder="Passcode"><div id="hlPassErr"></div>' +
    '<div class="hlBtns"><button type="button" id="hlPassCancel">Cancel</button><button type="submit" id="hlPassOk">Unlock &amp; save</button></div></form></div></div>';
  document.body.appendChild(root);
  $('hlBack').onclick = closeLog; $('hlClose').onclick = closeLog;
  $('hlForm').onsubmit = ev => { ev.preventDefault(); submit(); };
  // Esc closes (works wherever focus is); keys typed in the sheet never reach the page's hotkeys
  document.addEventListener('keydown', e => { if (!root.classList.contains('on') || e.key !== 'Escape') return; e.stopPropagation(); if ($('hlPassWrap').classList.contains('on')) $('hlPassCancel').click(); else closeLog(); }, true);
  root.addEventListener('keydown', e => { e.stopPropagation(); }, false);
  // focus stays on a harmless read-only input while the sheet is open, so the editor's arrow-key nudge (which ignores keys while an input has focus) can't move a head behind the sheet
  root.addEventListener('focusout', () => setTimeout(() => { if (root.classList.contains('on') && !root.contains(document.activeElement)) $('hlTrap').focus({preventScroll: true}); }, 0));
  ['keyup', 'keypress', 'wheel'].forEach(t => root.addEventListener(t, e => e.stopPropagation(), false));
}
async function openLog(id){
  build(); curHead = id; askingDel = null;
  $('hlTitle').textContent = 'Maintenance log';
  $('hlSub').textContent = headLabel(id) + ' ' + id + ' · Hole ' + HOLE;
  $('hlDate').value = today(); try { $('hlName').value = localStorage.getItem(LS_NAME) || ''; } catch(e){ $('hlName').value = ''; }
  $('hlDesc').value = ''; $('hlErr').textContent = '';
  $('hlList').innerHTML = '<div class="hlEmpty">Loading…</div>';
  root.classList.add('on'); try { $('hlTrap').focus({preventScroll: true}); } catch(e){}
  await refresh(); if (curHead !== id) return;
  paint(); setTimeout(() => { try { $('hlName').value ? $('hlDesc').focus({preventScroll: true}) : 0; } catch(e){} }, 0);
}
function closeLog(){ if (!root) return; root.classList.remove('on'); try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch(e){} $('hlPassWrap').classList.remove('on'); curHead = null; }
function paint(){
  if (!root || !curHead) return;
  if (!root.contains(document.activeElement)) { try { $('hlTrap').focus({preventScroll: true}); } catch(e){} }
  const rows = sortRows((cache || []).filter(r => r.head_id === curHead));
  const un = unlocked();
  $('hlNote').textContent = note; $('hlNote').style.display = note ? 'block' : 'none';
  $('hlDemo').textContent = un ? 'Unlocked: entries you save are kept' + (mode === 'shared' ? ' for everyone.' : ' on this device.') : 'Demo: you can fill this in, but Save asks for the passcode.';
  $('hlDemo').className = un ? 'ok' : '';
  $('hlFT').textContent = 'Add entry · ' + headLabel(curHead).toLowerCase() + ' ' + curHead;
  const L = $('hlList');
  if (!rows.length){ L.innerHTML = '<div class="hlEmpty">No entries yet for ' + esc(curHead) + '.</div>'; return; }
  L.innerHTML = '<div class="hlCount">' + rows.length + ' entr' + (rows.length === 1 ? 'y' : 'ies') + ', newest first</div>' + rows.map(r =>
    '<div class="hlEntry" data-id="' + esc(r.id) + '"><div class="hlMeta"><b>' + fmtDate(r.log_date) + '</b><span>' + esc(r.name) + '</span></div>' +
    '<div class="hlTxt">' + esc(r.description) + '</div>' +
    (un ? (askingDel === String(r.id) ?
      '<div class="hlDelAsk">Delete this entry? <button type="button" class="hlDelYes" data-id="' + esc(r.id) + '">Yes, delete</button><button type="button" class="hlDelNo">Keep</button></div>' :
      '<button type="button" class="hlDel" data-id="' + esc(r.id) + '">Delete</button>') : '') + '</div>').join('');
  L.querySelectorAll('.hlDel').forEach(b => b.onclick = () => { askingDel = b.getAttribute('data-id'); paint(); });
  L.querySelectorAll('.hlDelNo').forEach(b => b.onclick = () => { askingDel = null; paint(); });
  L.querySelectorAll('.hlDelYes').forEach(b => b.onclick = () => doDelete(b.getAttribute('data-id')));
}
function setBusy(v){ busy = v; $('hlSave').disabled = v; $('hlSave').textContent = v ? 'Saving…' : 'Save entry'; }

function askPass(){
  return new Promise(res => {
    const w = $('hlPassWrap'), inp = $('hlPass'), err = $('hlPassErr'), ok = $('hlPassOk');
    w.classList.add('on'); inp.value = ''; err.textContent = ''; setTimeout(() => inp.focus(), 30);
    const done = v => { w.classList.remove('on'); $('hlPassForm').onsubmit = null; $('hlPassCancel').onclick = null; res(v); };
    $('hlPassCancel').onclick = () => done(false);
    $('hlPassForm').onsubmit = async ev => { ev.preventDefault();
      const v = inp.value; let good = null; ok.disabled = true; err.textContent = 'Checking…';
      if (remote.enabled){ try { good = await remote.check(v); } catch(e){ good = null; } }
      if (good === null){ const hx = await sha256hex(v); good = hx === CFG.passHash; }
      ok.disabled = false;
      if (good){ setPass(v); done(true); } else { err.textContent = 'Wrong passcode. Nothing was saved.'; inp.select(); } };
  });
}
async function submit(){
  if (busy) return;
  const e = {head_id: curHead, log_date: $('hlDate').value.trim(), name: $('hlName').value.trim(), description: $('hlDesc').value.trim()}, err = $('hlErr');
  err.textContent = '';
  if (!e.log_date){ err.textContent = 'Please pick a date.'; $('hlDate').focus(); return; }
  if (!e.name){ err.textContent = 'Please enter your name.'; $('hlName').focus(); return; }
  if (!e.description){ err.textContent = 'Please describe the job.'; $('hlDesc').focus(); return; }
  if (!unlocked()){
    if (!(await askPass())){ err.textContent = 'Demo only: nothing was saved. Enter the passcode to save an entry.'; return; }
    paint();
  }
  setBusy(true);
  try {
    let stored = false;
    if (remote.enabled){
      try { await remote.add(savedPass(), e); stored = true; }
      catch(x){ if (x.auth){ forgetPass(); err.textContent = 'The passcode was not accepted. Please try Save again.'; paint(); return; }
        if (!x.missing) throw x; }
    }
    if (!stored) local.add(e);
    try { localStorage.setItem(LS_NAME, e.name); } catch(x){}
    $('hlDesc').value = '';
    await refresh(); paint();
    const L = $('hlList'); L.scrollTop = 0;
  } catch(x){ err.textContent = 'Couldn\'t save: ' + x.message + '. Please try again.'; }
  finally { setBusy(false); }
}
async function doDelete(id){
  if (!unlocked()) { askingDel = null; paint(); return; }
  const err = $('hlErr'); err.textContent = '';
  try {
    if (String(id).charAt(0) === 'L') local.del(id);
    else if (remote.enabled){ try { await remote.del(savedPass(), +id); } catch(x){ if (x.auth){ forgetPass(); err.textContent = 'The passcode was not accepted.'; } else throw x; } }
    askingDel = null; await refresh(); paint();
  } catch(x){ askingDel = null; err.textContent = 'Couldn\'t delete: ' + x.message; paint(); }
}

window.HeadLog = {open: openLog, close: closeLog, config: CFG, remote, local, get unlocked(){ return unlocked(); }};
})();
