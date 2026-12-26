// Lee las conversaciones que Claude Code guarda en ~/.claude/projects. Nunca las modifica.
const fs = require('fs'), fsp = fs.promises, path = require('path'), os = require('os');
const root = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const parse = text => text.split('\n').flatMap(l => { if (!l) return []; try { return [JSON.parse(l)]; } catch { return []; } });

function clean(t) {
  return t.replace(/<(system-reminder|local-command-[a-z]+|command-[a-z]+)\b[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<\/?pasted_content\b[^>]*>/g, '').trim();
}

function textOf(row) {
  if (!row.message || row.isMeta || row.isSidechain) return '';
  const c = row.message.content;
  if (typeof c === 'string') return clean(c);
  if (!Array.isArray(c)) return '';
  const t = clean(c.filter(b => b.type === 'text').map(b => b.text).join('\n'));
  return c.some(b => b.type === 'image') && !/\[Image/.test(t) ? `[imagen] ${t}`.trim() : t;
}

function messages(rows) {
  const out = [];
  for (const r of rows) {
    if (r.type !== 'user' && r.type !== 'assistant') continue;
    const text = textOf(r);
    if (text) out.push({ who: r.type === 'user' ? 'u' : 'c', text });
  }
  return out;
}

function summary(rows) {
  let title = '', first = '', cwd = '';
  for (const r of rows) {
    if (r.type === 'ai-title' && r.aiTitle) title = r.aiTitle;
    if (!cwd && r.cwd) cwd = r.cwd;
    if (!first && r.type === 'user') first = textOf(r).replace(/^\[imagen\] /, '');
  }
  return { title: title || first.split('\n')[0].slice(0, 70), cwd };
}

// Alcanza con el principio y el final: ahí están el título, la carpeta y el primer mensaje.
async function edges(file, size, n = 128 * 1024) {
  if (size <= n * 2) return fsp.readFile(file, 'utf8');
  const h = await fsp.open(file);
  try {
    const a = Buffer.alloc(n), b = Buffer.alloc(n);
    await h.read(a, 0, n, 0); await h.read(b, 0, n, size - n);
    return a.toString('utf8') + '\n' + b.toString('utf8');
  } finally { await h.close(); }
}

const cache = new Map(), texts = new Map();

async function files() {
  const out = [];
  for (const d of await fsp.readdir(root(), { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue;
    for (const f of await fsp.readdir(path.join(root(), d.name)).catch(() => [])) {
      const id = f.replace(/\.jsonl$/, '');
      if (id === f || !ID.test(id)) continue;
      const file = path.join(root(), d.name, f), st = await fsp.stat(file).catch(() => null);
      if (st) out.push({ id, file, at: st.mtimeMs, size: st.size });
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 300);
}

async function list(query = '') {
  const q = query.trim().toLowerCase(), out = [];
  for (const f of await files()) {
    let c = cache.get(f.id);
    if (!c || c.at !== f.at) {
      c = { id: f.id, at: f.at, ...summary(parse(await edges(f.file, f.size).catch(() => ''))) };
      cache.set(f.id, c);
    }
    if (!c.title) continue;
    if (q && !(c.title + ' ' + c.cwd).toLowerCase().includes(q)) {
      let t = texts.get(f.id);
      if (!t || t.at !== f.at) {
        const all = f.size < 20e6 ? messages(parse(await fsp.readFile(f.file, 'utf8').catch(() => ''))) : [];
        t = { at: f.at, s: all.map(m => m.text).join('\n').toLowerCase().slice(0, 300000) };
        texts.set(f.id, t);
      }
      if (!t.s.includes(q)) continue;
    }
    out.push(c);
  }
  return out;
}

async function find(id) { return ID.test(id) ? (await files()).find(f => f.id === id) : undefined; }
async function read(id) {
  const f = await find(id);
  return f ? messages(parse(await fsp.readFile(f.file, 'utf8'))) : [];
}

module.exports = { list, find, read, parse, messages, summary, clean };
