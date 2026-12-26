/* global batuta, Terminal, FitAddon */
const $ = s => document.querySelector(s);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const COLORS = ['#8fb8d8', '#c7a2dc', '#e3c36f', '#7fc4b8', '#e39ab0'];
let S, view = 'main', job = null, run = null, focused = null, filter = '';
const cells = new Map(), early = new Map(), colors = new Map();

/* ---------- imágenes ---------- */
const KIND = /^image\/(png|jpeg|gif|webp)$/;
function scaled(bm, max, q) {
  const k = Math.min(1, max / Math.max(bm.width, bm.height)), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bm, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}
const raw = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
async function prepare(f) {
  const bm = await createImageBitmap(f), big = Math.max(bm.width, bm.height) > 2000 || f.size > 3.5e6;
  const out = { full: big ? scaled(bm, 2000, .88) : await raw(f), thumb: scaled(bm, 300, .8) }; bm.close(); return out;
}
async function attach(id, files) {
  const s = S.sessions.find(x => x.id === id), c = cells.get(id); if (!s || !c) return;
  if (s.kind === 'code') {
    const paths = [];
    for (const f of files) { const p = batuta.pathOf(f); if (p) paths.push(p); else if (KIND.test(f.type)) paths.push(await batuta.saveImage(await raw(f))); }
    await batuta.insert(id, paths.filter(Boolean)); return focus(id);
  }
  for (const f of files) {
    if (!KIND.test(f.type)) { batuta.warn('En Chat solo puedes adjuntar imágenes PNG, JPG, GIF o WebP.'); continue; }
    if (c.pics.length >= 8) { batuta.warn('Hasta 8 imágenes por mensaje.'); break; }
    try { c.pics.push(await prepare(f)); } catch { batuta.warn('No se pudo leer esa imagen.'); }
  }
  c.showPics(); focus(id);
}
for (const e of ['dragover', 'drop']) document.addEventListener(e, x => x.preventDefault());

/* ---------- marcos ---------- */
function color(s) {
  if (s.first || s.lead) return 'var(--a)';
  if (!colors.has(s.id)) {
    const near = S.sessions.filter(x => x.id !== s.id && x.team === s.team).map(x => colors.get(x.id));
    colors.set(s.id, COLORS.find(c => !near.includes(c)) || COLORS[0]);
  }
  return colors.get(s.id);
}

function rich(t) {
  return t.split(/```[^\n]*\n?/).map((p, i) => i % 2 ? `<pre>${esc(p.replace(/\n$/, ''))}</pre>` : p.trim() ? `<p>${esc(p.trim()).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>')}</p>` : '').join('');
}

function makeTerm(cell, s) {
  const term = new Terminal({ fontFamily: '"Cascadia Code","Cascadia Mono",Consolas,Menlo,monospace', fontSize: 13, lineHeight: 1.15, cursorBlink: true, scrollback: 5000, allowProposedApi: false,
    linkHandler: { activate: (e, uri) => batuta.link(uri) },
    theme: { background: s.first || s.lead ? '#000000' : '#0b0b0c', foreground: '#f4f4f5', cursor: '#e0805f', selectionBackground: '#3a3a40' } });
  const fit = new FitAddon.FitAddon(); term.loadAddon(fit);
  const box = document.createElement('div'); box.className = 't'; cell.el.append(box);
  term.open(box);
  term.attachCustomKeyEventHandler(e => {
    if (e.type !== 'keydown') return true;
    if (e.ctrlKey && !e.altKey && e.code === 'KeyV') return false; // pega el navegador
    if (e.ctrlKey && e.code === 'KeyC' && term.hasSelection()) { navigator.clipboard.writeText(term.getSelection()); term.clearSelection(); return false; }
    if (e.shiftKey && e.key === 'Enter') { e.preventDefault(); batuta.input(s.id, '\x1b\r'); return false; }
    return true;
  });
  term.onData(d => batuta.input(s.id, d));
  term.onTitleChange(t => batuta.title(s.id, t));
  let last = '';
  cell.fit = () => {
    if (!box.isConnected || box.clientWidth < 40 || box.clientHeight < 30) return;
    fit.fit(); const now = term.cols + 'x' + term.rows;
    if (now !== last) { last = now; batuta.resize(s.id, term.cols, term.rows); }
  };
  cell.ro = new ResizeObserver(() => { clearTimeout(cell.ft); cell.ft = setTimeout(cell.fit, 60); }); cell.ro.observe(box);
  cell.term = term; for (const d of early.get(s.id) || []) term.write(d); early.delete(s.id);
}

function makeChat(cell, s) {
  cell.el.insertAdjacentHTML('beforeend', `<div class="in" aria-live="polite"></div><div class="att"></div><form><span class="k">&gt;</span><textarea rows="1" aria-label="Mensaje para ${esc(s.name)}"></textarea></form>`);
  const ta = cell.el.querySelector('textarea'), form = cell.el.querySelector('form');
  const att = cell.el.querySelector('.att'); cell.pics = [];
  cell.showPics = () => { att.innerHTML = cell.pics.map((p, i) => `<button type="button" data-i="${i}" aria-label="Quitar imagen ${i + 1}"><img src="${esc(p.thumb)}" alt=""></button>`).join(''); };
  att.onclick = e => { const b = e.target.closest('button'); if (b) { cell.pics.splice(Number(b.dataset.i), 1); cell.showPics(); ta.focus(); } };
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(150, ta.scrollHeight) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', async e => { e.preventDefault(); const t = ta.value; if ((t.trim() || cell.pics.length) && await batuta.talk(s.id, t, cell.pics)) { ta.value = ''; cell.pics = []; cell.showPics(); grow(); } });
  batuta.chat(s.id).then(log => paintChat(s.id, log, s.state === 'working'));
}

function paintChat(id, log, busy) {
  const cell = cells.get(id); if (!cell || cell.kind !== 'chat') return;
  const box = cell.el.querySelector('.in'), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80, s = S.sessions.find(x => x.id === id) || {};
  box.innerHTML = (log.length ? '' : '<p class="d">Pregunta, piensa o escribe.\nAquí no toco tus archivos.</p>') +
    log.map(m => m.who === 'u' ? (m.pics && m.pics.length ? `<div class="pics">${m.pics.map(p => `<img src="${esc(p)}" alt="Imagen adjunta">`).join('')}</div>` : '') + (m.text.trim() ? `<p class="ub">${esc(m.text)}</p>` : '') : m.who === 'm' ? `<p class="mb"><span class="gold">★ Claudio</span>\n${esc(m.text)}</p>` : m.who === 'e' ? `<p class="bad">${esc(m.text)}</p>` : rich(m.text)).join('') +
    (busy ? '<p class="k">✻ Pensando…</p><button class="tc" data-do="stop">Detener</button>' : log.length && !s.run ? '<button class="tc" data-do="toCode">Pasar a código</button>' : '');
  if (stick) box.scrollTop = box.scrollHeight;
}

function cellFor(s) {
  let c = cells.get(s.id);
  if (c && c.kind !== s.kind) { drop(s.id); c = null; }
  if (!c) {
    c = { kind: s.kind, el: document.createElement('div') }; cells.set(s.id, c);
    c.el.dataset.id = s.id; c.el.innerHTML = '<h2></h2><span class="act"></span>';
    c.el.addEventListener('paste', e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); e.stopPropagation(); attach(s.id, f); } }, true);
    c.el.addEventListener('dragover', () => c.el.classList.add('drop')); c.el.addEventListener('dragleave', () => c.el.classList.remove('drop'));
    c.el.addEventListener('drop', e => { c.el.classList.remove('drop'); if (e.dataTransfer.files.length) attach(s.id, [...e.dataTransfer.files]); });
    c.el.addEventListener('focusin', () => { focused = s.id; side(); });
  }
  c.el.style.setProperty('--c', color(s));
  const title = s.title || s.name, alias = s.title && !s.run && s.name !== 'Claudio' ? s.name + ' · ' : '';
  const head = `${esc(alias + title)}${s.team || s.run ? '' : `<small> · ${s.kind === 'chat' ? 'chat' : 'código'}</small>`}`;
  if (c.head !== head) c.el.querySelector('h2').innerHTML = c.head = head;
  const loose = S.sessions.filter(x => !x.team && !x.run).length;
  const img = '<button class="x img" data-do="img" title="Adjuntar imagen. También puedes pegarla o arrastrarla">+ img</button>';
  const act = img + (s.first ? loose > 2 ? `<button class="x star" data-do="star" aria-pressed="${S.star}" title="Que este chat dirija a los otros">${S.star ? '★ dirige' : '☆ dirigir'}</button>` : '' : `<button class="x" data-do="close" aria-label="Cerrar ${esc(title)}">×</button>`);
  const shut = s.state === 'closed' ? '<button class="shut" data-do="reopen">Se cerró. Volver a abrir</button>' : '';
  if (c.act !== act + shut) c.el.querySelector('.act').innerHTML = c.act = act + shut;
  c.cls = 'c' + (s.first || s.lead ? ' tu' : '') + (s.kind === 'chat' ? ' chat' : '') + (s.state === 'waiting' ? ' wait' : '');
  return c;
}

function drop(id) { const c = cells.get(id); if (!c) return; if (c.ro) c.ro.disconnect(); if (c.term) c.term.dispose(); c.el.remove(); cells.delete(id); }

/* ---------- pintar ---------- */
const FAIL = { bad: 1, denied: 1, missed: 1 };
const RES = { ok: '<span class="o">✓ bien</span>', bad: '<span class="bad">✕ falló</span>', denied: '<span class="w">! a medias</span>', missed: '<span class="w">no corrió</span>' };
const day = t => { const a = new Date(t), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 864e5); };
const hour = t => new Date(t).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit', hour12: false });
const when = t => { const d = day(t); return (d === 0 ? 'Hoy' : d === -1 ? 'Ayer' : d === 1 ? 'Mañana' : new Date(t).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })) + ', ' + hour(t); };
const lasted = ms => ms < 60000 ? Math.max(1, Math.round(ms / 1000)) + ' s' : `${Math.floor(ms / 60000)} min ${Math.round(ms % 60000 / 1000)} s`;

function panel(key, col, html) {
  let el = panel[key];
  if (!el) { el = panel[key] = document.createElement('div'); el.className = 'c'; el.style.setProperty('--c', col); }
  if (el.html !== html) { const at = el.querySelector('.in'), y = at ? at.scrollTop : 0, f = el.contains(document.activeElement) && document.activeElement.dataset.key; el.innerHTML = el.html = html; el.querySelector('.in').scrollTop = y; if (f) { const b = [...el.querySelectorAll('[data-key]')].find(b => b.dataset.key === f); if (b) b.focus(); } }
  return el;
}

function jobsView() {
  const j = S.jobs.find(x => x.id === job), r = S.sessions.find(x => x.run);
  const list = panel('jobs', '#e3c36f', `<h2>Programados</h2><div class="in"><div class="acts"><button data-do="newJob" data-key="new">+ Tarea</button></div>${S.jobs.map(x => `<button class="row" data-do="job" data-key="${x.id}" data-v="${x.id}" aria-pressed="${x.id === job}"><b>${esc(x.name)}</b>${x.running ? '<span class="k">✻ corriendo</span>' : x.runs[0] ? RES[x.runs[0].state] : '<span class="d">pendiente</span>'}<small>${esc(x.label)}<br>${x.off ? 'En pausa' : x.next ? 'Próxima: ' + when(x.next) : 'Ya no se repite'}</small></button>`).join('') || '<p class="d">Todavía no hay tareas. Crea una aquí o pídesela a un Claudio de código: «todos los lunes a las 9 resúmeme…».</p>'}</div>`);
  const out = [list];
  if (j) {
    out.push(panel('runs', '#c7a2dc', `<h2>${esc(j.name)}</h2><button class="x" data-do="noJob" aria-label="Cerrar lista">×</button><div class="in"><div class="acts"><button data-do="runJob" data-key="run"${j.running ? ' disabled' : ''}>Ejecutar ahora</button><button data-do="pauseJob" data-key="pause">${j.off ? 'Reanudar' : 'Pausar'}</button><button data-do="deleteJob" data-key="del">${panel.sure === j.id ? '¿Seguro? Borrar' : 'Borrar'}</button></div>${j.running ? '<div class="row"><b>Ahora</b><span class="k">✻ corriendo</span></div>' : ''}${j.runs.map(x => x.id ? `<button class="row" data-do="run" data-key="${x.id}" data-v="${x.id}" aria-pressed="${x.id === run}"><b>${when(x.at)}</b>${RES[x.state]}<small>Duró ${lasted(x.ms)}</small></button>` : `<div class="row"><b>${when(x.at)}</b>${RES.missed}<small>Batuta estaba cerrada</small></div>`).join('') || (j.running ? '' : '<p class="d">Todavía no se ejecutó.</p>')}</div>`));
    if (r) out.push(cellFor(r).el);
  }
  return out;
}

function side() {
  const loose = S.sessions.filter(s => !s.team && !s.run), team = S.sessions.filter(s => s.team), n = k => S.sessions.filter(s => s.state === k).length;
  const code = loose.filter(s => s.kind === 'code').length, w = n('waiting');
  $('#folder').textContent = S.folder; $('#folder').title = S.folder + '\nTócala para cambiarla';
  $('#st').innerHTML = [code && `${code} de código`, loose.length - code && `${loose.length - code} de chat`, S.star && `<span class="gold">★ dirige a ${loose.length - 1}</span>`, team.length && `${team.length} en equipo`, n('working') && `${n('working')} trabajando`, w && `<span class="w">${w} te espera${w > 1 ? 'n' : ''}</span>`].filter(Boolean).join('<br>');
  const f = S.sessions.find(s => s.id === focused) || loose[0] || {};
  $('#model').textContent = String(f.model || '–').replace(/^claude-/, '');
  const { five, week } = S.limits, tube = (v, t, l, a) => `<div role="img" aria-label="${a}: ${v == null ? 'sin datos' : Math.round(v) + '%'}"><b>${v == null ? '–' : Math.round(v) + '%'}</b><i style="--v:${Math.min(100, v || 0)}%;--t:${v >= 90 ? 'var(--red)' : t}"></i><span>${l}</span></div>`;
  pet(w, n('working') + S.jobs.filter(j => j.running).length, five);
  $('#tubes').innerHTML = tube(f.ctx, 'var(--b)', 'Chat', 'Contexto del chat') + tube(five && five.used, 'var(--a)', '5 h', 'Uso de 5 horas') + tube(week && week.used, 'var(--ok)', 'Sem.', 'Uso semanal');
  $('#resets').innerHTML = five || week ? 'Se reinicia' + (five ? `<br>5 h: ${hour(five.resets * 1000)}` : '') + (week ? `<br>Sem.: ${when(week.resets * 1000)}` : '') : 'El uso aparece con la primera respuesta';
  const C = { ok: 'var(--ok)', warn: 'var(--gold)', bad: 'var(--red)', off: 'var(--dim)' };
  $('#srv').innerHTML = '<small>Servicios</small>' + (S.status.length ? S.status.map(x => `<div title="${x.at ? 'Consultado a las ' + hour(x.at) : ''}"><b style="--s:${C[x.state]}">${esc(x.name)}</b><small>${esc(x.text)}</small></div>`).join('') : '<small>Consultando…</small>');
}

function pet(waiting, working, five) {
  const p = $('#pet'); p.hidden = !S.pet; if (!S.pet) return;
  const full = five && five.used >= 90, mood = waiting || full ? 'whistle' : working ? 'hot' : '';
  const text = waiting ? 'te llaman' : full ? 'queda poco límite' : working ? 'en el fuego' : 'tranqui';
  p.className = mood; p.dataset.n = mood === 'whistle' ? 3 : Math.min(3, working); p.setAttribute('aria-label', `${S.pet}: ${text}`);
  p.querySelector('small').textContent = `${S.pet} · ${text}`;
}

function tabs() {
  const loose = S.sessions.filter(s => !s.team && !s.run), w = l => l.some(s => s.state === 'waiting') ? ' <i class="w">● te espera</i>' : '';
  const tab = (v, label, extra = '') => `<span class="${view === v ? 'on' : ''}"><button data-v="${v}" aria-pressed="${view === v}">${label}</button>${extra}</span>`;
  const html = tab('main', `Claudios ${loose.length}${w(loose)}`) + tab('jobs', `Programados ${S.jobs.length}${S.jobs.some(j => j.runs[0] && FAIL[j.runs[0].state]) ? ' <i class="bad">● revisar</i>' : ''}`) +
    S.teams.map(t => tab(t.id, esc(t.name) + w(S.sessions.filter(s => s.team === t.id)), `<button data-q="${t.id}" aria-label="Cerrar ${esc(t.name)}">×</button>`)).join('');
  if (tabs.html !== html) $('#tabs').innerHTML = tabs.html = html;
  $('#new').disabled = $('#nch').disabled = loose.length >= S.max;
  $('#note').hidden = !S.notice; $('#note').textContent = S.notice;
}

function draw() {
  for (const id of [...cells.keys()]) if (!S.sessions.some(s => s.id === id)) { drop(id); colors.delete(id); }
  if (view !== 'main' && view !== 'jobs' && !S.teams.some(t => t.id === view)) view = 'main';
  tabs(); side();
  const g = $('#grid'); let els, cls = '';
  if (view === 'jobs') { els = jobsView(); cls = 'p' + els.length; }
  else {
    const list = S.sessions.filter(s => view === 'main' ? !s.team && !s.run : s.team === view), n = list.length;
    els = list.map((s, i) => { const c = cellFor(s); c.el.className = c.cls + (view === 'main' && n === 5 && !i ? ' wide' : '') + (view !== 'main' && n === 1 ? ' solo' : ''); return c.el; });
    if (view === 'main') g.style.setProperty('--n', [1, 1, 2, 3, 2, 3, 3][n] || 3); else { cls = 'sp'; g.style.setProperty('--r', Math.max(1, n - 1)); }
  }
  g.className = cls;
  if (els.length !== g.children.length || els.some((e, i) => g.children[i] !== e)) {
    const f = document.activeElement; g.replaceChildren(...els); if (f && f.isConnected && f !== document.body) f.focus();
  }
  for (const s of S.sessions) { const c = cells.get(s.id); if (!c || !c.el.isConnected) continue; if (view === 'jobs') c.el.className = c.cls; if (!c.ready) { c.ready = true; (s.kind === 'chat' ? makeChat : makeTerm)(c, s); if (c.fit) requestAnimationFrame(c.fit); } }
}

function focus(id) { const c = cells.get(id); if (!c) return; focused = id; if (c.term) c.term.focus(); else { const t = c.el.querySelector('textarea'); if (t) t.focus(); } side(); }
async function go(v, id) { S = await batuta.init(); view = v; draw(); if (id) focus(id); }

/* ---------- historial ---------- */
let hn = 0;
async function hist() {
  const n = ++hn, list = await batuta.history($('#hq').value, filter); if (n !== hn) return;
  let g = '';
  const html = list.map(h => {
    const d = -day(h.at), k = d <= 0 ? 'Hoy' : d === 1 ? 'Ayer' : d < 7 ? 'Esta semana' : 'Antes', t = k === g ? '' : `<small>${g = k}</small>`;
    const at = d < 2 ? hour(h.at) : new Date(h.at).toLocaleDateString('es', { day: 'numeric', month: 'short' });
    return `${t}<button class="h${h.open ? ' on' : ''}" data-h="${h.id}" title="${esc(h.title)}\n${esc(h.cwd)}"><b>${esc(h.title)}</b><small>${at} · ${h.open ? '<span class="o">abierto</span>' : h.chat ? 'chat' : esc(h.cwd.split(/[\\/]/).filter(Boolean).slice(1).pop() || h.cwd)}</small></button>`;
  }).join('') || '<p class="d">No hay chats con eso.</p>';
  if (hist.html !== html) $('#hl').innerHTML = hist.html = html;
}
const showHist = on => { $('#hist').hidden = !on; $('#ht').setAttribute('aria-pressed', on); if (on) hist(); };

/* ---------- acciones ---------- */
$('#new').onclick = async () => { const id = await batuta.open('code'); if (id) go('main', id); };
$('#nch').onclick = async () => { const id = await batuta.open('chat'); if (id) go('main', id); };
$('#esp').onclick = async () => { const id = await batuta.team(); if (id) { await go(id); const l = S.sessions.find(s => s.team === id && s.lead); if (l) focus(l.id); } };
$('#folder').onclick = () => batuta.folder();
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.q) batuta.closeTeam(b.dataset.q); else { view = b.dataset.v; draw(); } };
$('#ht').onclick = () => showHist($('#hist').hidden); $('#hx').onclick = () => { showHist(false); $('#ht').focus(); };
let ht; $('#hq').oninput = () => { clearTimeout(ht); ht = setTimeout(hist, 250); };
$('#hf').onclick = e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.t; for (const x of $('#hf').children) x.setAttribute('aria-pressed', x === b); hist(); };
$('#hl').onclick = async e => { const b = e.target.closest('button'); if (!b) return; const id = await batuta.recall(b.dataset.h); if (!id) return; if (innerWidth <= 1100) showHist(false); S = await batuta.init(); const s = S.sessions.find(s => s.id === id); if (!s.run) go(s.team || 'main', id); };
$('#grid').onclick = async e => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  const k = b.dataset.do, cell = b.closest('[data-id]'), id = cell && cell.dataset.id, v = b.dataset.v;
  if (k !== 'deleteJob') panel.sure = null;
  if (k === 'job') { job = v; run = null; batuta.run(null); draw(); }
  else if (k === 'noJob') { job = run = null; batuta.run(null); draw(); }
  else if (k === 'run') { run = v; await batuta.run(job, v); go('jobs'); }
  else if (k === 'newJob') { $('#jf').reset(); $('#je').textContent = ''; kinds(); $('#dlg').showModal(); }
  else if (k === 'deleteJob') { if (panel.sure === job) { panel.sure = null; batuta.deleteJob(job); job = run = null; batuta.run(null); } else { panel.sure = job; draw(); } }
  else if (k === 'runJob' || k === 'pauseJob') batuta[k](job);
  else if (k === 'img') { const p = $('#pick'); p.value = ''; p.onchange = () => attach(id, [...p.files]); p.click(); }
  else if (k === 'close') { if (S.sessions.find(s => s.id === id && s.run)) run = null; batuta.close(id); }
  else batuta[k](id);
};
const kinds = () => { for (const l of document.querySelectorAll('[data-w]')) l.hidden = !l.dataset.w.split(' ').includes($('#jt').value); };
$('#jt').onchange = kinds; $('#jc').onclick = () => $('#dlg').close();
$('#jf').onsubmit = async e => {
  e.preventDefault(); const t = $('#jt').value;
  const w = t === 'cada' ? { type: t, min: Number($('#jm').value) } : t === 'una' ? { type: t, fecha: $('#jo').value } : t === 'semanal' ? { type: t, dia: Number($('#jd').value), hora: $('#jh').value } : { type: t, hora: $('#jh').value };
  const bad = await batuta.addJob({ name: $('#jn').value, prompt: $('#jp').value, when: w });
  if (bad) $('#je').textContent = bad; else $('#dlg').close();
};

/* ---------- arranque ---------- */
batuta.onData((id, d) => { const c = cells.get(id); if (c && c.term) c.term.write(d); else { const q = early.get(id) || []; q.push(d); early.set(id, q); } });
batuta.onChat(paintChat);
batuta.onState(s => { if (!S) return; const busy = x => x.sessions.map(y => y.sid + y.state).join(); const changed = busy(s) !== busy(S); S = s; draw(); if (changed && !$('#hist').hidden) { clearTimeout(ht); ht = setTimeout(hist, 600); } });
document.fonts.ready.then(() => batuta.init()).then(s => {
  S = s; draw(); showHist(innerWidth > 1100);
  if (!s.claude) $('#grid').innerHTML = '<div class="c" style="--c:var(--a)"><h2>Falta Claude Code</h2><div class="in"><p>Batuta usa tu Claude Code, y no lo encontré en esta computadora.</p><p class="d">Instálalo desde claude.com/claude-code, inicia sesión y vuelve a abrir Batuta.</p></div></div>';
  setInterval(() => { side(); if (view === 'jobs') draw(); }, 30000);
});
