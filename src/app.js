{
const D = window.SEED;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const G = Object.fromEntries(D.groups.map(g => [g.id, g]));
const PL = Object.fromEntries(D.places.map(p => [p.id, p]));
const plName = id => { const p = PL[id]; return p ? G[p.g].name + ' ' + p.n.toUpperCase() : L('Onbekende plek'); };
const FIELDS = [['sexe','Geslacht'],['tipus','Type'],['capa','Vachtkleur'],['ext','Benen'],['cara','Hoofd'],['crin','Kant manen'],['cos','Lichaam'],['extra','Herkenning']];
const F = () => FIELDS.map(([k, l]) => [k, L(l)]);
const VALS = {sexe:{Femella:'Merrie (femella)',Mascle:'Mannelijk (mascle)'},crin:{Dreta:'Rechts',Esquerra:'Links'}};
const val = (k, v) => VALS[k] && VALS[k][v] ? L(VALS[k][v]) : v;
const LKEY = 'lt-manege-v1';

let H = {};            // id -> horse {id,name,locs,t,ph}
let mode = 'local';    // 'local' | 'db'
let db = null, assets = null, sb = null;
let undoOps = null;
let canEdit = true;    // false = alleen kijken (Supabase-rol)
let pick = null;       // {hid, from}
const urls = {};       // hid -> {f,th} object URLs (local mode photos)

/* ---------- storage ---------- */
function loadLocal() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch (e) {}
  const arr = saved || D.horses;
  H = {}; for (const h of arr) H[h.id] = {...h, locs: [...(h.locs || [])]};
}
function saveLocal() { try { localStorage.setItem(LKEY, JSON.stringify(Object.values(H))); } catch (e) {} }
const chains = {};
function persist(h) {
  if (mode === 'sb') { const row = {id: h.id, name: h.name, locs: h.locs, t: h.t || {}, ph: h.ph || null, upd: Date.now()}; chains[h.id] = (chains[h.id] || Promise.resolve()).then(async () => { const {error} = await sb.from('horses').upsert(row); if (error) throw error; }).catch(e => toast(L('Opslaan mislukt: ') + (e && e.message || e), false)); return; }
  if (mode !== 'db') { saveLocal(); return; }
  const body = {name: h.name, locs: h.locs, t: h.t || {}, ph: h.ph || null, upd: Date.now()};
  chains[h.id] = (chains[h.id] || Promise.resolve()).then(() => db.doc('horses/' + h.id).set(body)).catch(e => toast(L('Opslaan mislukt: ') + (e && e.message || e)));
}
function removeDoc(id) {
  if (mode === 'sb') { sb.from('horses').delete().eq('id', id).then(r => { if (r.error) toast(L('Verwijderen mislukt'), false); }); return; }
  if (mode !== 'db') { saveLocal(); return; }
  chains[id] = (chains[id] || Promise.resolve()).then(() => db.doc('horses/' + id).delete()).catch(() => {});
}
function idb() {
  return new Promise((res, rej) => { const r = indexedDB.open('lt-manege', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function idbPut(k, v) { const d = await idb(); return new Promise(r => { const tx = d.transaction('photos', 'readwrite'); tx.objectStore('photos').put(v, k); tx.oncomplete = r; }); }
async function idbAll() {
  const d = await idb(); return new Promise(r => { const out = {}; const tx = d.transaction('photos'); const c = tx.objectStore('photos').openCursor(); c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else r(out); }; c.onerror = () => r(out); });
}
async function loadLocalPhotos() {
  try { const all = await idbAll(); for (const [k, v] of Object.entries(all)) urls[k] = {f: URL.createObjectURL(v.f), th: URL.createObjectURL(v.th)}; } catch (e) {}
}
function pic(h, big) {
  if (!h || !h.ph) return '';
  if (h.ph.sb) { const u = big ? h.ph.f : (h.ph.th || h.ph.f); return /^https:\/\//.test(u || '') ? u : ''; }
  if (h.ph.f) return '/_blob/' + encodeURIComponent(big ? h.ph.f : (h.ph.th || h.ph.f));
  const u = urls[h.id]; return u ? (big ? u.f : u.th) : '';
}

/* ---------- photos ---------- */
function shrink(file, max, q) {
  return new Promise((res, rej) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(b => b ? res(b) : rej(new Error(L('Kon foto niet verwerken'))), 'image/jpeg', q); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error(L('Dit bestand is geen leesbare foto'))); };
    img.src = u;
  });
}
let photoFor = null;
$('file').addEventListener('change', async e => {
  if (!canEdit) { e.target.value = ''; return; }
  const f = e.target.files[0]; e.target.value = ''; const h = H[photoFor]; if (!f || !h) return;
  toast(L('Foto verwerken…'), false);
  try {
    const [big, th] = await Promise.all([shrink(f, 1400, .82), shrink(f, 220, .75)]);
    if (mode === 'sb') {
      const base = h.id + '/' + Date.now(), st = sb.storage.from('fotos');
      for (const [p, bl] of [[base + '.jpg', big], [base + '-klein.jpg', th]]) { const {error} = await st.upload(p, bl, {contentType: 'image/jpeg', upsert: true}); if (error) throw error; }
      h.ph = {sb: 1, f: st.getPublicUrl(base + '.jpg').data.publicUrl, th: st.getPublicUrl(base + '-klein.jpg').data.publicUrl};
    } else if (mode === 'db') {
      if (!assets) throw new Error(L("Je hebt geen rechten om foto's te uploaden"));
      const a = await assets.upload(big); const b = await assets.upload(th);
      h.ph = {f: a.id, th: b.id};
    } else {
      await idbPut(h.id, {f: big, th});
      urls[h.id] = {f: URL.createObjectURL(big), th: URL.createObjectURL(th)};
      h.ph = {local: 1, v: Date.now()};
    }
    persist(h); renderAll(); if (sheetFor === h.id) openHorse(h.id);
    toast(L('Foto opgeslagen voor {n}', {n: h.name}), false);
  } catch (err) { toast(err.message || L('Uploaden mislukt'), false); }
});

/* ---------- map ---------- */
let scale = 1;
const vp = $('vp'), canvas = $('canvas'), mapin = $('mapin');
function rgb(s) { return s ? 'rgb(' + s + ')' : ''; }
function buildStructs() {
  canvas.style.width = D.W + 'px'; canvas.style.height = D.H + 'px';
  canvas.innerHTML = D.structs.map(s => `<div class="st ${s.k}" style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px;${s.bg && s.k !== 'hdr' ? 'background:' + rgb(s.bg) + ';' : ''}">${s.k === 'road' ? '' : esc(s.t)}</div>`).join('') + '<div id="pls"></div>';
}
function chip(h, pid, cls) {
  const u = pic(h);
  return `<span class="hc ${cls || ''}" data-h="${esc(h.id)}" data-p="${esc(pid)}">${u ? `<img src="${esc(u)}" alt="">` : ''}${esc(h.name)}</span>`;
}
function byPlace() {
  const m = {}; for (const h of Object.values(H)) for (const p of h.locs) (m[p] = m[p] || []).push(h);
  for (const k in m) m[k].sort((a, b) => a.name.localeCompare(b.name)); return m;
}
function renderMap(bp) {
  const qq = norm($('q').value);
  $('pls').innerHTML = D.places.map(p => {
    const hs = bp[p.id] || [], col = G[p.g].color;
    const hit = qq && hs.some(h => norm(h.name).includes(qq));
    return `<div class="pl ${hs.length ? '' : 'empty'} ${hit ? 'hit' : ''}" data-p="${p.id}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;background-color:${col}" title="${esc(plName(p.id))}"><span class="no">${esc(p.n.toUpperCase())}</span>${hs.map(h => chip(h, p.id, (qq && norm(h.name).includes(qq) ? 'hit ' : '') + (pick && pick.hid === h.id && pick.from === p.id ? 'src' : ''))).join('')}</div>`;
  }).join('');
}
function setScale(s, cx, cy) {
  s = Math.max(.25, Math.min(2.6, s));
  const r = vp.getBoundingClientRect();
  if (cx == null) { cx = r.width / 2; cy = r.height / 2; }
  const ux = (vp.scrollLeft + cx) / scale, uy = (vp.scrollTop + cy) / scale;
  scale = s; canvas.style.transform = `scale(${s})`;
  mapin.style.width = D.W * s + 'px'; mapin.style.height = D.H * s + 'px';
  vp.scrollLeft = ux * s - cx; vp.scrollTop = uy * s - cy;
}
function flyTo(x, y, w, h, minS) {
  const r = vp.getBoundingClientRect();
  let s = Math.min(r.width / (w + 40), r.height / (h + 40));
  s = Math.max(minS || .5, Math.min(1.8, s));
  scale = s; canvas.style.transform = `scale(${s})`; mapin.style.width = D.W * s + 'px'; mapin.style.height = D.H * s + 'px';
  vp.scrollLeft = (x + w / 2) * s - r.width / 2; vp.scrollTop = (y + h / 2) * s - r.height / 2;
}
function zone(g) {
  const ps = D.places.filter(p => p.g === g);
  const x0 = Math.min(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)), x1 = Math.max(...ps.map(p => p.x + p.w)), y1 = Math.max(...ps.map(p => p.y + p.h));
  flyTo(x0, y0, x1 - x0, y1 - y0, .9);
}
function showOnMap(hid, pid) {
  setView('map'); closeSearch();
  const p = PL[pid]; if (!p) return;
  flyTo(p.x, p.y, p.w, p.h, 1.4);
  requestAnimationFrame(() => { const el = canvas.querySelector(`.hc[data-h="${CSS.escape(hid)}"][data-p="${CSS.escape(pid)}"]`); if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } });
}
$('zin').onclick = () => setScale(scale * 1.35);
$('zout').onclick = () => setScale(scale / 1.35);
function drawZones() { $('zones').innerHTML = D.groups.filter(g => g.id !== 'cross').map(g => `<button data-g="${g.id}"><i style="background:${g.color}"></i>${esc(g.name)}</button>`).join('') + `<button data-g="all">${L('Alles')}</button>`; }
drawZones();
$('zones').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.g === 'all') { const r = vp.getBoundingClientRect(); setScale(Math.min(r.width / D.W, r.height / D.H)); vp.scrollTo(0, 0); } else if (b.dataset.g === 'pcross') { const ps = D.places.filter(p => p.g === 'pcross' || p.g === 'cross'); const x0 = Math.min(...ps.map(p => p.x)), y0 = Math.min(...ps.map(p => p.y)); flyTo(x0, y0, Math.max(...ps.map(p => p.x + p.w)) - x0, 460, .9); } else zone(b.dataset.g); });
// pinch zoom
let pinch = null;
const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
vp.addEventListener('touchstart', e => { if (e.touches.length === 2) { const r = vp.getBoundingClientRect(); pinch = {d: dist(e.touches), s: scale, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top}; cancelPress(); } }, {passive: true});
vp.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); setScale(pinch.s * dist(e.touches) / pinch.d, pinch.cx, pinch.cy); } }, {passive: false});
vp.addEventListener('touchend', e => { if (e.touches.length < 2) pinch = null; });
vp.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); const r = vp.getBoundingClientRect(); setScale(scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); } }, {passive: false});

/* ---------- long press on a horse = start move ---------- */
let press = null, suppressClick = false;
function cancelPress() { if (press) clearTimeout(press.t); press = null; }
document.addEventListener('pointerdown', e => {
  const c = e.target.closest('.hc'); if (!c || pick || !canEdit) return;
  press = {x: e.clientX, y: e.clientY, t: setTimeout(() => { press = null; suppressClick = true; if (navigator.vibrate) try { navigator.vibrate(25); } catch (er) {} startPick(c.dataset.h, c.dataset.p); }, 480)};
});
document.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) cancelPress(); });
document.addEventListener('pointerup', cancelPress); document.addEventListener('pointercancel', cancelPress);
document.addEventListener('contextmenu', e => { if (e.target.closest('.hc')) e.preventDefault(); });

/* ---------- taps on map + stallen list ---------- */
function onTap(e) {
  if (suppressClick) { suppressClick = false; return; }
  const c = e.target.closest('.hc'), p = e.target.closest('[data-p]');
  if (pick && canEdit) {
    if (c && !(c.dataset.h === pick.hid && c.dataset.p === pick.from)) return pick.from ? doSwap(pick.hid, pick.from, c.dataset.h, c.dataset.p) : doMove(pick.hid, null, c.dataset.p);
    if (p) return doMove(pick.hid, pick.from, p.dataset.p);
    return;
  }
  if (c) return openHorse(c.dataset.h, c.dataset.p);
  if (p) return openPlace(p.dataset.p);
}
canvas.addEventListener('click', onTap);
$('stal').addEventListener('click', onTap);

/* ---------- moves ---------- */
function snapshot(ids) { return ids.filter(Boolean).map(id => ({id, locs: [...H[id].locs]})); }
function startPick(hid, from) {
  if (!canEdit) return;
  closeSheet(); pick = {hid, from: from || null};
  document.body.classList.add('pick');
  $('btext').textContent = L('{n}: tik op een plek om te verplaatsen, of op een ander paard om te wisselen.', {n: H[hid].name});
  $('banner').classList.add('on'); renderAll();
}
function endPick() { pick = null; document.body.classList.remove('pick'); $('banner').classList.remove('on'); renderAll(); }
$('bcancel').onclick = endPick;
function doMove(hid, from, to) {
  const h = H[hid]; if (!h) return endPick();
  if (from === to) return endPick();
  undoOps = snapshot([hid]);
  h.locs = h.locs.filter(l => l !== from && l !== to); h.locs.push(to);
  persist(h); endPick();
  toast(L('{n} staat nu in {p}', {n: h.name, p: plName(to)}), true);
}
function doSwap(a, pa, b, pb) {
  const A = H[a], B = H[b]; if (!A || !B) return endPick();
  if (a === b) return endPick();
  undoOps = snapshot([a, b]);
  if (pa) A.locs = A.locs.map(l => l === pa ? pb : l); else A.locs.push(pb);
  if (!pa) B.locs = B.locs.filter(l => l !== pb); else B.locs = B.locs.map(l => l === pb ? pa : l);
  A.locs = [...new Set(A.locs)]; B.locs = [...new Set(B.locs)];
  persist(A); persist(B); endPick();
  toast(pa ? L('{a} en {b} zijn gewisseld', {a: A.name, b: B.name}) : L('{n} staat nu in {p}', {n: A.name, p: plName(pb)}), true);
}
$('tundo').onclick = () => { if (!undoOps) return; for (const o of undoOps) if (H[o.id]) { H[o.id].locs = o.locs; persist(H[o.id]); } undoOps = null; hideToast(); renderAll(); };
let tt = null;
function toast(msg, undo) { $('ttext').textContent = msg; $('tundo').style.display = undo ? '' : 'none'; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(hideToast, undo ? 6000 : 3000); }
function hideToast() { $('toast').classList.remove('on'); }

/* ---------- sheet ---------- */
let sheetFor = null;
function openSheet(html) { $('sbody').innerHTML = html; $('sheet').classList.add('on'); $('scrim').classList.add('on'); $('sheet').scrollTop = 0; }
function closeSheet() { $('sheet').classList.remove('on'); $('scrim').classList.remove('on'); sheetFor = null; }
$('scrim').onclick = closeSheet;
addEventListener('keydown', e => { if (e.key === 'Escape') { if (pick) endPick(); else closeSheet(); } });

function openHorse(hid, viaPid) {
  const h = H[hid]; if (!h) return; sheetFor = hid;
  const u = pic(h, true), t = h.t || {};
  const traits = F().filter(([k]) => t[k]).map(([k, l]) => `<dt>${esc(l)}</dt><dd>${esc(val(k, t[k]))}</dd>`).join('');
  openSheet(`
    <div class="photo ${u ? '' : 'none'}">${u ? `<img src="${esc(u)}" alt="${esc(L('Foto van {n}', {n: h.name}))}">` : `<div class="ph">${L('Nog geen foto')}</div>`}
      <label class="btn ${u ? '' : 'acc'} sm" for="file" data-a="photo">${u ? L('Andere foto') : L('Foto maken of kiezen')}</label></div>
    <h3>${esc(h.name)}</h3>
    <div class="sub">${h.locs.length ? h.locs.map(plName).map(esc).join(' · ') : L('Heeft nog geen plek')}</div>
    <div class="row"><button class="btn acc" data-a="move" data-p="${esc(viaPid && h.locs.includes(viaPid) ? viaPid : (h.locs[0] || ''))}">${h.locs.length ? L('Verplaatsen of wisselen') : L('Plek geven')}</button></div>
    ${h.locs.length ? `<div class="locs">${h.locs.map(l => `<div class="loc"><i style="background:${PL[l] ? G[PL[l].g].color : '#ccc'}"></i><span>${esc(plName(l))}</span><button class="btn sm" data-a="show" data-p="${esc(l)}">${L('Kaart')}</button>${h.locs.length > 1 ? `<button class="btn sm" data-a="move" data-p="${esc(l)}">${L('Verplaats')}</button>` : ''}<button class="btn sm" data-a="unloc" data-p="${esc(l)}" aria-label="${esc(L('Weghalen uit {p}', {p: plName(l)}))}">${L('Weg')}</button></div>`).join('')}</div>` : ''}
    <button class="btn sm" data-a="addloc" style="margin-top:8px">${L('+ Extra plek (bv. box én paddock)')}</button>
    ${traits ? `<dl>${traits}</dl>` : `<p class="note">${L('Nog geen kenmerken ingevuld.')}</p>`}
    <div class="row"><button class="btn" data-a="edit">${L('Naam en kenmerken bewerken')}</button></div>
    ${!canEdit && mode === 'sb' ? (sbAuthed ? `<div class="lockbox"><p>${L('Je kunt alleen kijken. Wijzigen kan alleen een beheerder.')}</p></div>` : `<div class="lockbox"><p>${L('Log in om dit paard te verplaatsen, te bewerken of een foto toe te voegen.')}</p><button class="btn acc" data-a="login">${L('Inloggen')}</button></div>`) : ''}`);
  photoFor = hid;
}
function openEdit(hid) {
  const h = hid ? H[hid] : {id: '', name: '', locs: [], t: {}}; const t = h.t || {};
  openSheet(`<h3>${hid ? L('Bewerken') : L('Nieuw paard')}</h3>
    <form class="ed" id="edf"><label for="e-name">${L('Naam')}</label><input id="e-name" required value="${esc(h.name)}">
    ${F().map(([k, l]) => `<label for="e-${k}">${esc(l)}</label>${k === 'sexe' ? `<select id="e-${k}"><option value=""></option><option value="Femella" ${t[k] === 'Femella' ? 'selected' : ''}>${L('Merrie (femella)')}</option><option value="Mascle" ${t[k] === 'Mascle' ? 'selected' : ''}>${L('Mannelijk (mascle)')}</option></select>` : k === 'crin' ? `<select id="e-${k}"><option value=""></option><option value="Dreta" ${t[k] === 'Dreta' ? 'selected' : ''}>${L('Rechts')}</option><option value="Esquerra" ${t[k] === 'Esquerra' ? 'selected' : ''}>${L('Links')}</option></select>` : `<input id="e-${k}" value="${esc(t[k])}">`}`).join('')}
    <div class="row"><button class="btn pri" type="submit">${L('Opslaan')}</button><button class="btn" type="button" data-a="${hid ? 'back' : 'close'}">${L('Annuleer')}</button></div>
    ${hid ? `<div class="row"><button class="btn del" type="button" data-a="delask">${L('Paard verwijderen')}</button></div><div id="delc"></div>` : ''}</form>`);
  $('edf').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('e-name').value.trim(); if (!name) return;
    const nt = {}; for (const [k] of FIELDS) { const v = $('e-' + k).value.trim(); if (v) nt[k] = v; }
    let x = hid ? H[hid] : null;
    if (!x) { let id = norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'paard'; while (H[id]) id += '-n'; x = H[id] = {id, name, locs: [], t: {}}; }
    x.name = name; x.t = nt; persist(x); renderAll(); openHorse(x.id);
  });
  sheetFor = hid;
}
function openPlace(pid) {
  const p = PL[pid]; if (!p) return; const hs = byPlace()[pid] || [];
  openSheet(`<h3>${esc(plName(pid))}</h3><div class="sub">${hs.length ? L(hs.length === 1 ? '{c} paard' : '{c} paarden', {c: hs.length}) : L('Leeg')}${p.note ? ' · ' + esc(p.note) : ''}</div>
    ${hs.map(h => hrow(h, false)).join('')}
    <div class="row"><button class="btn acc" data-a="putpick" data-p="${esc(pid)}">${L('Paard hierheen zetten')}</button></div>
    <p class="note ro-hide">${L('Tip: houd een paard op de kaart even ingedrukt om het meteen te verplaatsen of te wisselen.')}</p>`);
}
function openPutHere(pid) {
  openSheet(`<h3>${esc(L('Wie moet naar {p}?', {p: plName(pid)}))}</h3>
    <div class="ed"><input id="pq" placeholder="${L('Zoek paard…')}" autocomplete="off" aria-label="${L('Zoek paard')}"></div>
    <label class="note" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="keep"> ${L('Ook op de huidige plek laten staan')}</label>
    <div class="pickl" id="pl2"></div>`);
  const draw = () => { const qq = norm($('pq').value); $('pl2').innerHTML = sorted().filter(h => !qq || norm(h.name).includes(qq)).slice(0, 80).map(h => `<button class="hrow" data-a="puthere" data-h="${esc(h.id)}" data-p="${esc(pid)}">${av(h)}<div><div class="nm">${esc(h.name)}</div><div class="lc">${esc(h.locs.map(plName).join(' · ') || L('Geen plek'))}</div></div><span class="go">${L('Kies')}</span></button>`).join(''); };
  $('pq').addEventListener('input', draw); draw();
}
$('sheet').addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a, hid = sheetFor;
  if (a === 'login') return loginForm();
  if (a === 'logout') return window.stalLogout();
  if (!canEdit && !['show', 'back', 'close', 'open'].includes(a)) return;
  if (a === 'photo') { photoFor = hid; return; }
  if (a === 'move') return startPick(hid, b.dataset.p || null);
  if (a === 'show') { closeSheet(); return showOnMap(hid, b.dataset.p); }
  if (a === 'addloc') return startPick(hid, null);
  if (a === 'unloc') { const h = H[hid]; undoOps = snapshot([hid]); h.locs = h.locs.filter(l => l !== b.dataset.p); persist(h); renderAll(); openHorse(hid); return toast(L('{n} weggehaald uit {p}', {n: h.name, p: plName(b.dataset.p)}), true); }
  if (a === 'edit') return openEdit(hid);
  if (a === 'back') return openHorse(hid);
  if (a === 'close') return closeSheet();
  if (a === 'open') return openHorse(b.dataset.h);
  if (a === 'putpick') return openPutHere(b.dataset.p);
  if (a === 'puthere') { const h = H[b.dataset.h], to = b.dataset.p; undoOps = snapshot([h.id]); if (!$('keep').checked && h.locs.length === 1) h.locs = []; h.locs = [...new Set([...h.locs, to])]; persist(h); closeSheet(); renderAll(); return toast(`${h.name} staat nu in ${plName(to)}`, true); }
  if (a === 'delask') { $('delc').innerHTML = `<p class="note">${esc(L('{n} en de foto-koppeling verdwijnen uit de app. Zeker weten?', {n: H[hid].name}))}</p><button class="btn del" type="button" data-a="delyes">${L('Ja, verwijderen')}</button>`; return; }
  if (a === 'delyes') { delete H[hid]; removeDoc(hid); closeSheet(); renderAll(); return toast(L('Paard verwijderd'), false); }
});

/* ---------- lists ---------- */
const sorted = () => Object.values(H).sort((a, b) => a.name.localeCompare(b.name));
function av(h) { const u = pic(h); return `<span class="av">${u ? `<img src="${esc(u)}" alt="" loading="lazy">` : esc(h.name.slice(0, 1).toUpperCase())}</span>`; }
function hrow(h, withMap) {
  return `<button class="hrow" data-a="open" data-h="${esc(h.id)}">${av(h)}<div><div class="nm">${esc(h.name)}</div><div class="lc">${esc(h.locs.map(plName).join(' · ') || L('Geen plek'))}</div></div>${withMap && h.locs[0] ? `<span class="go" data-a="map" data-h="${esc(h.id)}" data-p="${esc(h.locs[0])}">${L('Kaart')}</span>` : ''}</button>`;
}
function renderList() {
  const qq = norm($('q').value); const hs = sorted().filter(h => !qq || norm(h.name).includes(qq));
  const none = hs.filter(h => !h.locs.length), some = hs.filter(h => h.locs.length);
  $('list').innerHTML = `<div class="row"><button class="btn pri" id="addh">${L('+ Paard toevoegen')}</button>${mode === 'sb' ? (sbAuthed ? `<button class="btn" id="logout">${L('Uitloggen')}</button>` : `<button class="btn acc" id="login">${L('Inloggen')}</button>`) : ''}</div>
    <h2>${L('{c} paarden met een plek', {c: some.length})}</h2>${some.map(h => hrow(h, true)).join('')}
    ${mode === 'sb' ? '' : ''}${none.length ? `<h2>${L('Nog zonder plek ({c})', {c: none.length})}</h2><p class="note">${L('Deze paarden staan wel in de kenmerkenlijst, maar niet op de plattegrond.')}</p>${none.map(h => hrow(h, false)).join('')}` : ''}`;
}
$('list').addEventListener('click', e => {
  if (e.target.id === 'addh') return openEdit(null);
  if (e.target.id === 'logout') return window.stalLogout();
  if (e.target.id === 'login') return loginForm();
  const m = e.target.closest('[data-a="map"]'); if (m) { e.stopPropagation(); return showOnMap(m.dataset.h, m.dataset.p); }
  const b = e.target.closest('[data-a="open"]'); if (b) openHorse(b.dataset.h);
});
function renderStal(bp) {
  const qq = norm($('q').value);
  $('stal').innerHTML = D.groups.map(g => {
    const ps = D.places.filter(p => p.g === g.id).sort((a, b) => a.n.localeCompare(b.n, 'nl', {numeric: true}));
    const rows = ps.map(p => { const hs = bp[p.id] || []; if (qq && !hs.some(h => norm(h.name).includes(qq))) return ''; return `<div class="prow" data-p="${p.id}"><b>${esc(p.n.toUpperCase())}</b><div class="chips">${hs.length ? hs.map(h => chip(h, p.id, (qq && norm(h.name).includes(qq) ? 'hit ' : '') + (pick && pick.hid === h.id && pick.from === p.id ? 'src' : ''))).join('') : '<span class="em">' + L('Leeg') + (p.note ? ' · ' + esc(p.note) : '') + '</span>'}</div></div>`; }).join('');
    return rows ? `<h2><i style="background:${g.color}"></i>${esc(g.name)}</h2>${rows}` : '';
  }).join('') || '<p class="note">' + L('Geen paard gevonden.') + '</p>';
}

/* ---------- search ---------- */
function closeSearch() { $('sres').classList.remove('on'); }
function renderSearch() {
  const qq = norm($('q').value); $('sbox').classList.toggle('on', !!qq);
  if (!qq || currentView !== 'map') { closeSearch(); return; }
  const hs = sorted().filter(h => norm(h.name).includes(qq)).sort((a, b) => norm(a.name).startsWith(qq) ? -1 : norm(b.name).startsWith(qq) ? 1 : 0);
  $('sres').innerHTML = hs.length ? hs.slice(0, 50).map(h => `<button class="hrow" data-h="${esc(h.id)}" data-p="${esc(h.locs[0] || '')}">${av(h)}<div><div class="nm">${esc(h.name)}</div><div class="lc">${esc(h.locs.map(plName).join(' · ') || L('Geen plek'))}</div></div><span class="go">${h.locs.length ? L('Toon') : L('Info')}</span></button>`).join('') : '<p>' + L('Geen paard met die naam.') + '</p>';
  $('sres').classList.add('on');
}
$('sres').addEventListener('click', e => { const b = e.target.closest('.hrow'); if (!b) return; if (b.dataset.p) showOnMap(b.dataset.h, b.dataset.p); else { closeSearch(); openHorse(b.dataset.h); } });
$('q').addEventListener('input', () => { renderAll(); });
$('q').addEventListener('focus', renderSearch);
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') { const f = $('sres').querySelector('.hrow'); if (f) f.click(); $('q').blur(); } });
$('qx').onclick = () => { $('q').value = ''; renderAll(); closeSearch(); };

/* ---------- views ---------- */
let currentView = 'map';
function setView(v) { currentView = v; for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.v === v); for (const s of document.querySelectorAll('.view')) s.classList.toggle('on', s.id === 'v-' + v); if (v !== 'map') closeSearch(); }
$('tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { setView(b.dataset.v); renderSearch(); } });

function renderAll() { const bp = byPlace(); renderMap(bp); renderStal(bp); renderList(); renderSearch(); }
let syncTxt = 'Laden…';
function setAcct() {
  const b = $('acct'); b.hidden = mode !== 'sb';
  b.classList.toggle('in', sbAuthed);
  b.querySelector('span').textContent = sbAuthed ? L('Account') : L('Inloggen');
  b.setAttribute('aria-label', sbAuthed ? L('Account') : L('Inloggen'));
}
$('acct').addEventListener('click', () => sbAuthed ? openAccount() : loginForm());
function setSync(ok, txt) { syncTxt = txt; $('sync').classList.toggle('ok', ok); $('sync').querySelector('span').textContent = L(txt); }

addEventListener('claude:export', e => e.detail.setRows('#list', sorted().map(h => ({Paard: h.name, Plek: h.locs.map(plName).join(', '), ...Object.fromEntries(FIELDS.map(([k, l]) => [l, (h.t || {})[k] || '']))}))));

/* ---------- language ---------- */
function applyLang() {
  document.documentElement.lang = LANG; $('sub').textContent = L('Stallen');
  $('q').placeholder = L('Zoek paard…'); $('q').setAttribute('aria-label', L('Zoek paard'));
  $('qx').setAttribute('aria-label', L('Wissen')); $('zin').setAttribute('aria-label', L('Inzoomen')); $('zout').setAttribute('aria-label', L('Uitzoomen'));
  for (const b of $('tabs').children) b.textContent = L({map: 'Plattegrond', stal: 'Stallen', paard: 'Paarden'}[b.dataset.v]);
  $('bcancel').textContent = L('Annuleer'); $('tundo').textContent = L('Ongedaan maken');
  $('lang').textContent = LANG.toUpperCase(); $('lang').setAttribute('aria-label', L('Taal') + ': ' + LANG.toUpperCase());
  $('sync').querySelector('span').textContent = L(syncTxt); if (mode === 'sb') setAcct();
  drawZones(); renderAll();
  if (pick) $('btext').textContent = L('{n}: tik op een plek om te verplaatsen, of op een ander paard om te wisselen.', {n: H[pick.hid].name});
  if (sheetFor && H[sheetFor] && !document.querySelector('#edf')) openHorse(sheetFor);
}
$('lang').onclick = () => { LANG = LANGS[(LANGS.indexOf(LANG) + 1) % LANGS.length]; try { localStorage.setItem('lt-lang', LANG); } catch (e) {} applyLang(); };

/* ---------- boot ---------- */
loadLocal(); buildStructs(); applyLang();
requestAnimationFrame(() => { const r = vp.getBoundingClientRect(); flyTo(420, 0, Math.min(420, r.width), 500, Math.max(.6, Math.min(1, r.width / 460))); });
setSync(false, 'Dit apparaat');
loadLocalPhotos().then(() => { if (mode === 'local') renderAll(); });

const CFG = window.STAL_CONFIG || {};
function rowToHorse(x) { return {id: String(x.id), name: String(x.name || x.id), locs: Array.isArray(x.locs) ? x.locs.filter(l => typeof l === 'string') : [], t: x.t && typeof x.t === 'object' ? {...x.t} : {}, ph: x.ph && typeof x.ph === 'object' ? {...x.ph} : null}; }
let sbAuthed = false;
async function sbStart() {
  setSync(false, 'Laden…'); sb.removeAllChannels();
  sbAuthed = !!(await sb.auth.getSession()).data.session;
  const {data, error} = await sb.from('horses').select('*');
  if (error) { setSync(false, 'Fout bij laden'); toast(L('Laden mislukt: ') + error.message, false); return; }
  const role = sbAuthed ? await sb.rpc('is_editor') : {data: false};
  canEdit = !role.error && role.data === true; document.body.classList.toggle('ro', !canEdit);
  const n = {}; for (const r of data) n[r.id] = rowToHorse(r); H = n; mode = 'sb'; setSync(true, 'Gedeeld'); setAcct(); renderAll();
  if (!canEdit && sbAuthed) toast(L('Je kunt alleen kijken. Wijzigen kan alleen een beheerder.'), false);
  if (!data.length && canEdit) openSheet(`<h3>${L('Database is nog leeg')}</h3><div class="sub">${L('Laad eenmalig de {c} paarden en stallen uit de spreadsheet.', {c: D.horses.length})}</div><div class="row"><button class="btn acc" id="seedgo">${L('Startgegevens laden')}</button></div>`), $('seedgo').onclick = async () => {
    $('seedgo').disabled = true; $('seedgo').textContent = L('Bezig…');
    const rows = D.horses.map(h => ({id: h.id, name: h.name, locs: h.locs, t: h.t || {}, ph: null, upd: Date.now()}));
    const {error: e2} = await sb.from('horses').upsert(rows);
    if (e2) { $('seedgo').textContent = L('Mislukt: ') + e2.message; return; }
    for (const r of rows) H[r.id] = rowToHorse(r); closeSheet(); renderAll(); toast(L('Alle paarden zijn geladen'), false);
  };
  sb.channel('horses-live').on('postgres_changes', {event: '*', schema: 'public', table: 'horses'}, p => {
    if (p.eventType === 'DELETE') { delete H[p.old.id]; } else if (p.new && p.new.id) { H[p.new.id] = rowToHorse(p.new); }
    renderAll(); if (sheetFor && H[sheetFor] && !document.querySelector('#edf')) { const k = $('sheet').scrollTop; openHorse(sheetFor); $('sheet').scrollTop = k; }
  }).subscribe(s => setSync(s === 'SUBSCRIBED', s === 'SUBSCRIBED' ? (canEdit ? 'Gedeeld' : 'Alleen kijken') : 'Verbinden…'));
}
function loginForm(msg) {
  openSheet(`<h3>${L('Inloggen')}</h3><div class="sub">${L('Log in met het e-mailadres en wachtwoord die je van de beheerder hebt gekregen. Je blijft op dit toestel ingelogd.')}</div>
    <form class="ed" id="lf"><label for="l-mail">${L('E-mail')}</label><input id="l-mail" type="email" autocomplete="username" required>
    <label for="l-pw">${L('Wachtwoord')}</label><input id="l-pw" type="password" autocomplete="current-password" required>
    ${msg ? `<p class="note" style="color:#c0392b">${esc(msg)}</p>` : ''}
    <div class="row"><button class="btn pri" type="submit">${L('Inloggen')}</button><button class="btn" type="button" data-a="close">${L('Annuleer')}</button></div>
    <p class="note">${L('Geen account? Vraag de beheerder om een login. Kijken kan ook zonder in te loggen.')}</p></form>`);
  $('lf').addEventListener('submit', async e => { e.preventDefault(); const {error} = await sb.auth.signInWithPassword({email: $('l-mail').value.trim(), password: $('l-pw').value}); if (error) return loginForm(L('Inloggen mislukt: controleer e-mail en wachtwoord.')); closeSheet(); sbStart(); });
}
$('sync').addEventListener('click', () => { if (mode === 'sb' && !sbAuthed) loginForm(); });
async function openAccount() {
  const u = (await sb.auth.getUser()).data.user;
  openSheet(`<h3>${L('Account')}</h3><div class="sub">${esc(L('Ingelogd als {e}', {e: u ? u.email : ''}))}</div>
    <p class="note">${canEdit ? L('Je mag paarden verplaatsen, bewerken en foto\'s toevoegen.') : L('Je kunt alleen kijken. Wijzigen kan alleen een beheerder.')}</p>
    <div class="row"><button class="btn" data-a="logout">${L('Uitloggen')}</button><button class="btn" data-a="close">${L('Sluiten')}</button></div>`);
}
window.stalLogout = async () => { if (sb) { await sb.auth.signOut(); location.reload(); } };
if (CFG.url && CFG.key && window.supabase) {
  sb = window.supabase.createClient(CFG.url, CFG.key, {auth: {persistSession: true, autoRefreshToken: true}});
  H = {}; renderAll(); setSync(false, 'Inloggen');
  sbStart();
}

(async () => {
  if (sb || !window.claude || !claude.use) return;
  setSync(false, 'Verbinden…');
  try { assets = await claude.use('assets'); } catch (e) { assets = null; }
  let d = null; try { d = await claude.use('db'); } catch (e) {}
  if (!d) { setSync(false, 'Dit apparaat'); return; }
  db = d;
  const timer = setTimeout(() => setSync(false, 'Geen verbinding'), 10000);
  db.collection('horses').onSnapshot(snap => {
    if (snap.empty) { if (!snap.metadata.fromCache) { clearTimeout(timer); setSync(false, 'Gedeelde lijst leeg'); } return; }
    if (!snap.metadata.fromCache) clearTimeout(timer);
    const n = {}; for (const doc of snap.docs) { const x = doc.data(); n[doc.id] = {id: doc.id, name: String(x.name || doc.id), locs: Array.isArray(x.locs) ? x.locs.filter(l => typeof l === 'string') : [], t: x.t && typeof x.t === 'object' ? {...x.t} : {}, ph: x.ph && typeof x.ph === 'object' ? {...x.ph} : null}; }
    H = n; mode = 'db'; setSync(!snap.metadata.fromCache, snap.metadata.fromCache ? 'Bijwerken…' : 'Gedeeld');
    renderAll(); if (sheetFor && H[sheetFor] && !document.querySelector('#edf')) { const keep = $('sheet').scrollTop; openHorse(sheetFor); $('sheet').scrollTop = keep; }
  }, err => { clearTimeout(timer); setSync(false, 'Offline'); });
})();
}
