const { app, BrowserWindow, ipcMain, shell, dialog, Menu } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');
const pty = require('node-pty');
const { findClaude, command, cleanEnv } = require('./claude');
const history = require('./history'), schedule = require('./schedule'), server = require('./server'), services = require('./services'), pet = require('./pet'), store = require('./store'), models = require('./models');

const MAX_OPEN = 6, MAX_TEAMS = 3, MAX_BUSY = 6;
if (process.env.BATUTA_DATA) app.setPath('userData', process.env.BATUTA_DATA);
if (!app.requestSingleInstanceLock()) app.quit();

const file = n => path.join(app.getPath('userData'), n);
const load = (n, d) => store.read(file(n), d, (f, copy) => broken.push(path.basename(f) + (copy ? ` (copy saved as ${path.basename(copy)})` : ' (it will not be changed until you fix it and restart)')));
const save = (n, v) => store.write(file(n), v);
// Changes only what the app set, so edits made to the file by hand while Batuta is open are kept.
const saveConfig = patch => { Object.assign(config, patch); save('config.json', { ...load('config.json', config), ...patch }); warnBroken(); };
const broken = [];
function warnBroken() {
  if (!broken.length || !win) return;
  dialog.showMessageBox(win, { type: 'warning', title: 'Batuta', message: 'Batuta could not read some of its files', detail: broken.splice(0).join('\n') + '\n\nThey may contain a typo, such as an extra comma. Batuta is using default values instead.' }).catch(() => {});
}
const wait = ms => new Promise(r => setTimeout(r, ms));

let win, srv, claude, config, quitting = false;
const sessions = new Map();          // everything open: Claudios, teams and the run you are viewing
let teams = [], star = false, limits = {}, status = [], jobs = [], chats = new Set(), notice = '', buddy = null;
const running = new Map();           // scheduled tasks in progress

const TEAM = [
  { name: 'Data', role: 'You own the data: make sure the inputs are complete, correct and unchanged.' },
  { name: 'Engine', role: 'You own the core logic: find the cause of the problem and fix it.' },
  { name: 'Tests', role: 'You own the tests: reproduce the problem and prove that the fix works.' }
];

/* ---------- state sent to the window ---------- */
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
const view = s => ({ id: s.id, kind: s.kind, name: s.name, title: s.title, cwd: s.cwd, state: s.state, ctx: s.ctx, model: s.model, pick: s.pick, team: s.team, run: s.run, first: s.first, lead: s.lead, sid: s.sid });
const live = w => w && w.resets * 1000 > Date.now() ? w : null;
const state = () => ({
  sessions: [...sessions.values()].map(view), teams, star, notice, folder: config.folder, models: models.MODELS, model: models.valid(config.model), status, max: MAX_OPEN, pet: pet.choose(config.pet, buddy),
  limits: { five: live(limits.five), week: live(limits.week) },
  jobs: jobs.map(j => ({ ...j, label: schedule.label(j.when), running: running.has(j.id) }))
});
let queued;
const push = () => { clearTimeout(queued); queued = setTimeout(() => send('state', state()), 30); };
const say = t => { notice = t; push(); clearTimeout(say.t); say.t = setTimeout(() => { notice = ''; push(); }, 7000); };

/* ---------- sessions ---------- */
const loose = () => [...sessions.values()].filter(s => !s.team && !s.run);
const busy = () => [...sessions.values()].filter(s => s.state === 'working' || s.state === 'waiting').length + running.size;

function create(o) {
  const s = { id: crypto.randomUUID(), sid: o.sid || crypto.randomUUID(), kind: 'code', name: 'Claudio', title: '', cwd: config.folder, state: 'starting', ctx: null, model: '', pick: models.valid(config.model), token: crypto.randomBytes(24).toString('hex'), log: [], cols: 80, rows: 24, last: '', ...o };
  if (!fs.existsSync(s.cwd)) s.cwd = config.folder;
  sessions.set(s.id, s);
  return s;
}

function sessionFiles(s) {
  const dir = file('sessions'); fs.mkdirSync(dir, { recursive: true });
  const curl = process.platform === 'win32' ? 'curl.exe' : 'curl', base = `http://127.0.0.1:${srv.port}`;
  const post = kind => `${curl} -s -m 3 --data-binary "@-" ${base}/${kind}/${s.token}`;
  const hook = [{ hooks: [{ type: 'command', command: post('hook'), timeout: 5 }] }];
  const settings = path.join(dir, s.id + '.settings.json'), mcp = path.join(dir, s.id + '.mcp.json');
  fs.writeFileSync(settings, JSON.stringify({
    statusLine: { type: 'command', command: post('status') },
    hooks: Object.fromEntries(['SessionStart', 'UserPromptSubmit', 'PermissionRequest', 'PostToolUse', 'Stop', 'StopFailure'].map(h => [h, hook]))
  }), { mode: 0o600 });
  fs.writeFileSync(mcp, JSON.stringify({ mcpServers: { batuta: { type: 'http', url: base + '/mcp', headers: { Authorization: 'Bearer ' + s.token } } } }), { mode: 0o600 });
  return { settings, mcp };
}

function startCode(s, resume) {
  const f = sessionFiles(s);
  const args = [resume ? '--resume' : '--session-id', s.sid, '--settings', f.settings, '--mcp-config', f.mcp, ...models.args(s.pick)];
  if (s.role) args.push('--append-system-prompt', s.role);
  if (s.first || s.lead) args.push('--allowedTools', 'mcp__batuta__list_claudios,mcp__batuta__assign,mcp__batuta__wait_for_replies');
  const c = command(claude, args);
  s.state = 'starting'; s.draft = false;
  try { s.pty = pty.spawn(c.file, c.args, { name: 'xterm-256color', cols: s.cols, rows: s.rows, cwd: s.cwd, env: { ...cleanEnv(), COLORTERM: 'truecolor' } }); }
  catch (e) { s.state = 'closed'; send('data', s.id, `\r\nCould not open Claude Code: ${e.message}\r\n`); return push(); }
  const p = s.pty;
  p.onData(d => {
    const t = [...d.matchAll(/\x1b\]0;([^\x07\x1b]*)/g)].pop();
    if (t) { s.spin = /^[\u2800-\u28ff]/.test(t[1]); if (s.spin && s.state === 'idle') { s.state = 'working'; push(); } }
    send('data', s.id, d);
  });
  p.onExit(() => { if (s.pty !== p) return; s.pty = null; s.state = 'closed'; push(); });
  push();
}

function stopProcess(s) {
  const p = s.pty; s.pty = null; if (p) try { p.kill(); } catch {}
  const c = s.child; s.child = null; if (c) try { c.kill(); } catch {}
}

// Closes Claude Code and opens it again with the same conversation, for changes that only apply at startup.
async function restart(s) {
  stopProcess(s); s.model = '';
  if (await settle(s)) { send('data', s.id, '\x1bc'); startCode(s, s.resume); }
}

// Marks the session as starting before any wait, so a second click cannot open the same conversation twice.
async function settle(s) {
  s.state = 'starting'; push(); await wait(300);
  s.resume = !!await history.find(s.sid);
  return !quitting && sessions.has(s.id) && !s.pty;
}

function input(s, data) {
  if (!s.pty) return;
  if (data === '\r') s.draft = false;
  else if (!data.startsWith('\x1b')) s.draft = data !== '\x03';
  s.pty.write(data);
  // No hook fires when you cancel or answer a permission prompt, so check whether Claude is still spinning.
  if ((data === '\x1b' || data === '\x03' || s.state === 'waiting') && (s.state === 'working' || s.state === 'waiting')) {
    clearTimeout(s.settle);
    s.settle = setTimeout(() => { if (s.pty && !s.spin && s.state === 'working') { s.state = 'idle'; push(); } else if (s.pty && s.spin && s.state === 'waiting') { s.state = 'working'; push(); } }, 2000);
  }
}

/* ---------- Chat mode: Claude Code without tools ---------- */
// Without a terminal Claude Code does not ask whether you trust the folder, so its settings and hooks are not loaded.
const UNTRUSTED = ['--setting-sources', 'user'];
function startChat(s) {
  const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--strict-mcp-config', ...UNTRUSTED, ...models.args(s.pick), s.saved ? '--resume' : '--session-id', s.sid];
  const c = command(claude, args);
  const p = s.child = spawn(c.file, c.args, { cwd: s.cwd, env: cleanEnv(), windowsHide: true });
  let buf = '', err = '';
  p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8');
  p.stdin.on('error', () => {});
  p.stderr.on('data', d => { err = (err + d).slice(-600); });
  p.stdout.on('data', d => {
    buf += d; const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) { let m; try { m = JSON.parse(l); } catch { continue; } if (s.child === p) chatEvent(s, m); }
  });
  const gone = why => { if (s.child !== p) return; s.child = null; if (s.state === 'working') { s.log.push({ who: 'e', text: why || 'Claude closed before replying.' }); s.state = 'idle'; chat(s); } push(); };
  p.on('error', e => gone(e.message)); p.on('close', () => gone(err.trim()));
}

const chat = s => send('chat', s.id, s.log, s.state === 'working');

function chatEvent(s, m) {
  if (m.type === 'system' && m.subtype === 'init') { s.saved = true; s.model = m.model; }
  else if (m.type === 'stream_event' && m.event.delta && m.event.delta.type === 'text_delta') {
    if (!s.live) { s.live = { who: 'c', text: '' }; s.log.push(s.live); }
    s.live.text += m.event.delta.text;
    if (!s.tick) s.tick = setTimeout(() => { s.tick = null; chat(s); }, 60);
  } else if (m.type === 'assistant') {
    const t = (m.message.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    if (t) { if (s.live) s.live.text = t; else s.log.push({ who: 'c', text: t }); s.last = t; }
    s.live = null; s.usage = m.message.usage;
  } else if (m.type === 'rate_limit_event') {
    const w = m.rate_limit_info && m.rate_limit_info.unifiedWindows || {};
    setLimits(w.five_hour && { used: w.five_hour.utilization * 100, resets: w.five_hour.resetsAt }, w.seven_day && { used: w.seven_day.utilization * 100, resets: w.seven_day.resetsAt });
  } else if (m.type === 'result') {
    const u = s.usage, size = Math.max(0, ...Object.values(m.modelUsage || {}).map(x => x.contextWindow || 0));
    if (u && size) s.ctx = Math.min(100, ((u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0)) / size * 100);
    if (m.is_error) s.log.push({ who: 'e', text: String(m.result || 'Claude returned an error.') });
    s.live = null; s.state = 'idle'; chat(s); push();
  }
}

const IMAGE = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/;
const picture = d => { const m = typeof d === 'string' && d.length < 14e6 && IMAGE.exec(d); return m ? { type: m[1], data: m[2] } : null; };

function talk(s, text, from, images = []) {
  const pics = images.slice(0, 8).map(i => ({ full: picture(i.full), thumb: picture(i.thumb) && i.thumb })).filter(i => i.full);
  if (s.state === 'working' || !(text.trim() || pics.length)) return false;
  if (!s.log.length && !s.title) s.title = (text.trim() || 'Image').split(/\s+/).slice(0, 5).join(' ');
  s.log.push({ who: from ? 'm' : 'u', text, pics: pics.map(i => i.thumb).filter(Boolean) }); s.state = 'working'; s.last = '';
  if (!s.run) { chats.add(s.sid); save('chats.json', [...chats]); }
  if (!s.child) startChat(s);
  s.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [...pics.map(i => ({ type: 'image', source: { type: 'base64', media_type: i.full.type, data: i.full.data } })), ...(text.trim() ? [{ type: 'text', text }] : [])] } }) + '\n');
  chat(s); push();
  return true;
}

/* ---------- hooks from Claude Code ---------- */
function onHook(s, h) {
  if (h.session_id) s.sid = h.session_id;
  const e = h.hook_event_name;
  if (e === 'SessionStart') { if (s.state === 'starting') s.state = 'idle'; }
  else if (e === 'UserPromptSubmit') { s.state = 'working'; s.last = ''; s.draft = false; }
  else if (e === 'PermissionRequest') s.state = 'waiting';
  else if (e === 'PostToolUse') { if (s.state === 'waiting') s.state = 'working'; }
  else if (e === 'Stop') { s.state = 'idle'; s.last = h.last_assistant_message || ''; s.done = Date.now(); }
  // An API error ends the turn without a Stop.
  else if (e === 'StopFailure') { s.state = 'idle'; s.last = `(stopped by an error: ${String(h.last_assistant_message || h.error_details || h.error || 'unknown').slice(0, 600)})`; s.done = Date.now(); }
  push();
}
function onStatus(s, d) {
  const r = d.rate_limits || {}, w = x => x && x.used_percentage != null && { used: x.used_percentage, resets: x.resets_at };
  if (d.context_window && d.context_window.used_percentage != null) s.ctx = d.context_window.used_percentage;
  if (d.model) { s.model = d.model.display_name; if (s.pick) s.pick = models.family(s.model) || s.pick; } // follows /model
  setLimits(w(r.five_hour), w(r.seven_day)); push();
}
function setLimits(five, week) {
  if (five) limits.five = five; if (week) limits.week = week;
  if (five || week) save('limits.json', limits);
}

/* ---------- the baton: tools to direct and schedule ---------- */
const T = (name, description, properties = {}, required = []) => ({ name, description, inputSchema: { type: 'object', properties, required } });
const LEAD = [
  T('list_claudios', 'Lists the Claudios (other Claude Code sessions) you can direct and whether they are free.'),
  T('assign', 'Assigns a task to a free Claudio. Does not wait for the reply: use wait_for_replies.', { claudio: { type: 'string', description: 'Exact name as shown by list_claudios' }, task: { type: 'string', description: 'What to do, with all the context it needs and how to tell when it is done' } }, ['claudio', 'task']),
  T('wait_for_replies', 'Waits up to 45 seconds and returns their replies. If any is still working, call it again.', { claudios: { type: 'array', items: { type: 'string' } } }, ['claudios'])
];
const PLAN = [
  T('schedule_task', 'Schedules a task that Batuta will run on its own while it is open. Only if the user asked for it.', {
    name: { type: 'string' }, prompt: { type: 'string', description: 'What Claude will do each time, complete and without relying on this conversation' }, folder: { type: 'string', description: 'Working folder, optional' },
    when: { type: 'object', description: 'One of: {type:"every",min:30} | {type:"daily",time:"09:00"} | {type:"weekly",day:1,time:"09:00"} (0 is Sunday) | {type:"once",date:"2026-01-31T10:00"} in local time', properties: { type: { type: 'string', enum: ['every', 'daily', 'weekly', 'once'] }, min: { type: 'integer' }, time: { type: 'string' }, day: { type: 'integer' }, date: { type: 'string' } }, required: ['type'] }
  }, ['name', 'prompt', 'when']),
  T('list_tasks', 'Lists the tasks scheduled in Batuta.')
];
const tools = s => [...(s.first || s.lead ? LEAD : []), ...PLAN];
const crew = s => s.lead ? [...sessions.values()].filter(x => x.team === s.team && x !== s) : s.first && star ? loose().filter(x => x !== s) : [];
const WORD = { starting: 'starting', idle: 'free', working: 'working', waiting: 'waiting for the user to approve something', closed: 'closed' };

const plain = t => String(t || '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ').trim();
// Only to a free session: a stray Enter could accept a permission on the user's behalf.
const blocked = x => x.state !== 'idle' ? `${x.name} is ${WORD[x.state]}.` : x.draft ? `The user is typing in ${x.name}.` : busy() >= MAX_BUSY ? `${MAX_BUSY} are already working.` : '';
async function deliver(x, text, from = '') {
  if (x.kind === 'chat') return talk(x, text, from);
  x.state = 'working'; x.last = ''; push();
  x.pty.write(`\x1b[200~${from ? `★ Task from ${from}: ` : ''}${text}\x1b[201~`); await wait(250);
  if (x.pty) x.pty.write('\r');
}

async function call(s, name, a) {
  if (name === 'schedule_task') { const j = addJob({ name: a.name, prompt: a.prompt, cwd: a.folder, when: a.when }); return `Scheduled: ${j.name}. ${schedule.label(j.when)}. Next run: ${new Date(j.next).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}. It only runs while Batuta is open, and it cannot ask for permissions.`; }
  if (name === 'list_tasks') return jobs.map(j => `${j.name}: ${schedule.label(j.when)}${j.off ? ' (paused)' : ''}`).join('\n') || 'There are no tasks.';
  if (!s.first && !s.lead) throw Error('This Claudio is not a director.');
  if (s.first && !star) throw Error('The star is off. The user has to turn it on in Batuta before you can direct.');
  const team = crew(s), who = n => { const x = team.find(x => x.name.toLowerCase() === String(n).toLowerCase()); if (!x) throw Error(`There is no Claudio named "${n}".`); return x; };
  if (name === 'list_claudios') return team.map(x => `${x.name}: ${WORD[x.state]}, ${x.kind === 'chat' ? 'chat mode (no files)' : 'code mode in ' + x.cwd}`).join('\n') || 'There are no other Claudios open.';
  if (name === 'assign') {
    const x = who(a.claudio), text = plain(a.task);
    if (!text) throw Error('The task is empty.');
    const why = blocked(x); if (why) throw Error(why + ' Try again later.');
    await deliver(x, text, s.name);
    return `Assigned to ${x.name}.`;
  }
  if (name === 'wait_for_replies') {
    const list = (a.claudios || []).map(who), until = Date.now() + 45000;
    while (Date.now() < until && list.some(x => x.state === 'working')) await wait(500);
    const out = [];
    for (const x of list) {
      if (x.state === 'working' || x.state === 'waiting' || x.state === 'starting') { out.push(`## ${x.name}\n(still ${WORD[x.state]})`); continue; }
      const last = x.last || ((await history.read(x.sid)).filter(m => m.who === 'c').pop() || {}).text || '(no reply)';
      out.push(`## ${x.name}\n${last.slice(0, 12000)}`);
    }
    return out.join('\n\n');
  }
  throw Error('Unknown tool.');
}

/* ---------- scheduled tasks ---------- */
const saveJobs = () => { save('jobs.json', jobs); push(); };
function addJob({ name, prompt, cwd, when, model }) {
  const bad = schedule.check(when); if (bad) throw Error(bad);
  if (!String(name || '').trim() || !String(prompt || '').trim()) throw Error('The name or the prompt is missing.');
  if (cwd && !fs.existsSync(cwd)) throw Error('That folder does not exist.');
  const j = { id: crypto.randomUUID(), name: String(name).trim().slice(0, 80), prompt: String(prompt).trim(), cwd: cwd || config.folder, model: models.valid(model), when, off: false, next: schedule.next(when, Date.now()), runs: [] };
  if (!j.next) throw Error('That date has already passed.');
  jobs.push(j); saveJobs(); return j;
}
function record(j, r) { j.runs.unshift(r); j.runs.length = Math.min(j.runs.length, 50); saveJobs(); }

function runJob(j) {
  if (running.has(j.id)) return;
  const at = Date.now(), id = crypto.randomUUID();
  // With nobody watching, anything that needs permission is denied instead of left waiting.
  const c = command(claude, ['-p', '--output-format', 'json', '--session-id', id, '--permission-prompts', 'none', ...UNTRUSTED, ...models.args(j.model)]);
  const p = spawn(c.file, c.args, { cwd: fs.existsSync(j.cwd) ? j.cwd : config.folder, env: cleanEnv(), windowsHide: true });
  running.set(j.id, p); push();
  let out = '', err = '', over = false;
  p.stdout.setEncoding('utf8'); p.stderr.setEncoding('utf8'); p.stdin.on('error', () => {});
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err = (err + d).slice(-600); });
  const limit = setTimeout(() => { err = 'Stopped: it ran for more than 20 minutes.'; p.kill(); }, 20 * 60000);
  const end = (code, e) => {
    if (over) return; over = true; clearTimeout(limit); running.delete(j.id);
    if (quitting || !jobs.includes(j)) return;
    let r = {}; try { r = JSON.parse(out); if (Array.isArray(r)) r = r.find(x => x.type === 'result') || {}; } catch {}
    const denied = (r.permission_denials || []).length;
    record(j, { id, at, ms: Date.now() - at, state: code === 0 && !r.is_error ? denied ? 'denied' : 'ok' : 'bad', error: code === 0 && !r.is_error ? '' : String(e || r.result || err || 'Failed').slice(0, 600) });
  };
  p.on('error', e => end(1, e.message)); p.on('close', c => end(c));
  p.stdin.end(j.prompt);
}

function tick() {
  const now = Date.now(); let changed = false;
  for (const j of jobs) {
    if (j.off || !j.next || j.next > now) continue;
    if (now - j.next > 5 * 60000) j.runs.unshift({ id: null, at: j.next, ms: 0, state: 'missed' });
    else if (busy() >= MAX_BUSY) continue; // try again on the next tick
    else runJob(j);
    j.next = schedule.next(j.when, now); changed = true;
  }
  if (changed) saveJobs();
}

/* ---------- window actions ---------- */
function freeName() { const used = loose().map(s => s.name); let n = 2; while (used.includes('Claudio ' + n)) n++; return 'Claudio ' + n; }
function room() { if (loose().length < MAX_OPEN) return true; say(`You already have ${MAX_OPEN} open. Close one to open another.`); return false; }

const actions = {
  init: () => ({ ...state(), claude: !!claude }),
  open: kind => { if (!room()) return null; const s = create({ kind: kind === 'chat' ? 'chat' : 'code', name: freeName() }); if (s.kind === 'chat') { s.state = 'idle'; push(); } else startCode(s); return s.id; },
  team: () => {
    if (teams.length >= MAX_TEAMS) { say(`Up to ${MAX_TEAMS} teams at a time.`); return null; }
    const id = crypto.randomUUID(), crewDef = (config.team || TEAM).slice(0, 4), names = crewDef.map(t => t.name).join(', ');
    teams.push({ id, name: 'Team' });
    const lead = create({ name: 'Director', team: id, lead: true, role: `You direct a team in Batuta: ${names}. When the user describes a problem, hand out separate parts with the assign tool, wait with wait_for_replies, review what they deliver and give a single summary. Do not merge large changes without asking.` });
    startCode(lead);
    for (const t of crewDef) startCode(create({ name: t.name, team: id, pick: models.valid(t.model) || models.valid(config.model), role: `You are ${t.name}, part of a team in Batuta. ${t.role} Do only your part and finish with a short summary of what you found or changed.` }));
    return id;
  },
  closeTeam: id => { for (const s of [...sessions.values()]) if (s.team === id) { stopProcess(s); sessions.delete(s.id); } teams = teams.filter(t => t.id !== id); push(); },
  close: id => { const s = sessions.get(id); if (!s || s.first) return; if (s.lead) return actions.closeTeam(s.team); stopProcess(s); sessions.delete(id); if (loose().length < 3) star = false; push(); },
  input: (id, d) => { const s = sessions.get(id); if (s && typeof d === 'string') input(s, d); },
  resize: (id, c, r) => { const s = sessions.get(id); if (!s || !(c > 1 && r > 1 && c < 1000 && r < 1000)) return; s.cols = c; s.rows = r; if (s.pty) try { s.pty.resize(c, r); } catch {} },
  title: (id, t) => { const s = sessions.get(id); if (!s || s.kind !== 'code') return; const v = String(t).replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 60); if (v !== s.title && !/^claude( code)?$|claude\.(exe|cmd)|^[a-z]:\\|cmd\.exe/i.test(v)) { s.title = v; const m = s.lead && teams.find(x => x.id === s.team); if (m && v) m.name = v; push(); } },
  talk: (id, t, pics) => { const s = sessions.get(id); return !!s && s.kind === 'chat' && talk(s, String(t), '', Array.isArray(pics) ? pics : []); },
  warn: t => say(String(t).slice(0, 200)),
  saveImage: d => { const p = picture(d); if (!p) return ''; const f = path.join(file('images'), crypto.randomUUID() + '.' + p.type.slice(6)); fs.mkdirSync(file('images'), { recursive: true }); fs.writeFileSync(f, Buffer.from(p.data, 'base64')); return f; },
  // Claude Code turns the pasted path of an image into an attachment.
  insert: async (id, list) => {
    const s = sessions.get(id); if (!s || !s.pty || !Array.isArray(list)) return;
    if (s.state !== 'idle' && s.state !== 'working') return say('First answer what that Claudio is asking you.');
    for (const f of list.slice(0, 8)) {
      if (typeof f !== 'string' || /[\x00-\x1f\x7f]/.test(f) || !fs.existsSync(f) || !s.pty) continue;
      s.draft = true; s.pty.write(`\x1b[200~${/\s/.test(f) ? `"${f}"` : f}\x1b[201~`); await wait(300); if (s.pty) s.pty.write(' ');
    }
  },
  chat: id => { const s = sessions.get(id); return s ? s.log : []; },
  stop: id => { const s = sessions.get(id); if (!s || s.kind !== 'chat') return; stopProcess(s); s.live = null; s.state = 'idle'; s.log.push({ who: 'e', text: 'Stopped.' }); chat(s); push(); },
  toCode: async id => { const s = sessions.get(id); if (!s || s.kind !== 'chat' || s.state !== 'idle') return; stopProcess(s); s.kind = 'code'; chats.delete(s.sid); save('chats.json', [...chats]); if (await settle(s)) startCode(s, s.resume); },
  reopen: async id => { const s = sessions.get(id); if (s && s.kind === 'code' && s.state === 'closed' && await settle(s)) startCode(s, s.resume); },
  star: () => { star = !star && loose().length > 2; push(); },
  history: async (q, f) => {
    const mine = new Set(jobs.flatMap(j => j.runs.map(r => r.id))), open = new Set([...sessions.values()].map(s => s.sid));
    return (await history.list(String(q || ''))).filter(h => !mine.has(h.id)).map(h => ({ ...h, chat: chats.has(h.id), open: open.has(h.id) })).filter(h => f === 'chat' ? h.chat : f === 'code' ? !h.chat : true).slice(0, 150);
  },
  recall: async sid => {
    const h = (await history.list()).find(h => h.id === sid);
    const was = [...sessions.values()].find(s => s.sid === sid); if (was) return was.id;
    if (!h || !room()) return null;
    const isChat = chats.has(sid), s = create({ sid, kind: isChat ? 'chat' : 'code', name: freeName(), title: h.title, cwd: h.cwd || config.folder });
    if (isChat) { s.log = await history.read(sid); s.saved = true; s.state = 'idle'; push(); } else startCode(s, true);
    return s.id;
  },
  addJob: j => { try { addJob(j || {}); return ''; } catch (e) { return e.message; } },
  runJob: id => { const j = jobs.find(j => j.id === id); if (j) runJob(j); },
  pauseJob: id => { const j = jobs.find(j => j.id === id); if (!j) return; j.off = !j.off; if (!j.off) j.next = schedule.next(j.when, Date.now()); saveJobs(); },
  deleteJob: id => { jobs = jobs.filter(j => j.id !== id); saveJobs(); },
  run: async (jid, rid) => {
    for (const s of [...sessions.values()]) if (s.run) { stopProcess(s); sessions.delete(s.id); }
    const j = jobs.find(j => j.id === jid), r = j && j.runs.find(r => r.id === rid); push(); if (!r) return null;
    const s = create({ sid: rid, kind: 'chat', run: true, name: j.name, cwd: j.cwd, pick: models.valid(j.model), state: 'idle', saved: true, log: await history.read(rid) });
    if (r.error) s.log.push({ who: 'e', text: r.error });
    if (r.state === 'denied') s.log.push({ who: 'e', text: 'Some actions needed permission and were denied, because this ran unattended.' });
    push(); return s.id;
  },
  // The folder is for new Claudios. The one in focus moves too, but only if it is still empty.
  folder: async id => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: config.folder }); if (r.canceled) return;
    return actions.setFolder(id, r.filePaths[0]);
  },
  setFolder: async (id, dir) => {
    saveConfig({ folder: dir }); push();
    const s = sessions.get(id); let moved = false;
    if (s && !s.team && !s.run && s.cwd !== dir && s.state === 'idle' && !s.draft) {
      if (s.kind === 'chat') { if (!s.log.length) { s.cwd = dir; moved = true; } }
      else if (!s.last && !await history.find(s.sid) && s.state === 'idle' && !s.draft) { s.cwd = dir; moved = true; await restart(s); }
    }
    say(moved ? `${s.name} and the new Claudios now use ${dir}` : `New Claudios will open in ${dir}`);
  },
  // Without an id it is the model for new Claudios.
  model: async (id, m) => {
    const pick = models.valid(m);
    if (!id) { saveConfig({ model: pick }); return push(); }
    const s = sessions.get(id); if (!s || s.pick === pick) return;
    if (s.state !== 'idle' && s.state !== 'closed') { push(); return say(`${s.name} is ${WORD[s.state]}. Change its model when it is free.`); }
    if (s.draft) { push(); return say(`Send or clear what you are typing in ${s.name} before changing its model.`); }
    s.pick = pick;
    if (s.kind === 'code' && s.pty) return restart(s);
    stopProcess(s); s.model = ''; push(); // the next message opens it with the new model
  },
  // Tutti: the same message to several Claudios at once.
  tutti: async (ids, t) => {
    const text = plain(t); if (!text || !Array.isArray(ids)) return 0;
    const sent = [], left = [];
    for (const x of new Set(ids.map(id => sessions.get(id)).filter(Boolean))) { const why = blocked(x); if (why) left.push(why); else sent.push(deliver(x, text)); }
    await Promise.all(sent);
    if (left.length) say(`Sent to ${sent.length}. Skipped: ${left.join(' ')}`);
    return sent.length;
  },
  link: u => { try { if (new URL(u).protocol === 'https:') shell.openExternal(u); } catch {} }
};
for (const [n, f] of Object.entries(actions)) if (n !== 'setFolder') ipcMain.handle(n, (e, ...a) => { if (win && e.senderFrame === win.webContents.mainFrame) return f(...a); });

let polling = false;
async function poll() {
  if (polling) return; polling = true;
  const list = (config.services || services.DEFAULTS).slice(0, 8);
  status = list.map(s => status.find(o => o.name === s.name) || { name: s.name, state: 'off', text: 'checking…' }); push();
  if (config.pet !== false) history.buddy().then(b => { if (b) { buddy = b; push(); } }, () => {});
  try { await Promise.all(list.map(async (s, i) => { status[i] = await services.check(s, claude); push(); })); } finally { polling = false; }
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  config = { folder: os.homedir(), ...load('config.json', {}) };
  if (!fs.existsSync(config.folder)) config.folder = os.homedir();
  limits = load('limits.json', {}); jobs = load('jobs.json', []); chats = new Set(load('chats.json', []));
  fs.rmSync(file('sessions'), { recursive: true, force: true });
  try { for (const f of fs.readdirSync(file('images'))) { const p = path.join(file('images'), f); if (Date.now() - fs.statSync(p).mtimeMs > 7 * 864e5) fs.unlinkSync(p); } } catch {}
  claude = findClaude(config.claudePath);
  srv = await server.start({ byToken: t => [...sessions.values()].find(s => s.token === t), onHook, onStatus, tools, call });
  win = new BrowserWindow({ width: 1440, height: 860, minWidth: 760, minHeight: 520, backgroundColor: '#000000', title: 'Batuta', icon: path.join(__dirname, '..', 'assets', 'batuta.ico'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { actions.link(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  if (claude) startCode(create({ first: true }));
  await win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  warnBroken();
  poll(); setInterval(poll, 60000);
  if (claude) { tick(); setInterval(tick, 15000); }
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { quitting = true; for (const s of sessions.values()) stopProcess(s); for (const p of running.values()) p.kill(); if (srv) srv.close(); });

module.exports = { actions, sessions, call, state, window: () => win };
