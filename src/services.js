const { execFile } = require('child_process'), os = require('os'), { command, cleanEnv } = require('./claude');
// Estado de servicios. Acepta páginas de Statuspage (Claude, Cloudflare, GitHub...) o cualquier URL propia.
const DEFAULTS = [
  { name: 'Claude', statuspage: 'https://status.claude.com' },
  { name: 'Cloudflare', statuspage: 'https://www.cloudflarestatus.com' },
  { name: 'GitHub', statuspage: 'https://www.githubstatus.com' }
];
const TEXT = { none: ['ok', 'en línea'], minor: ['warn', 'con problemas'], major: ['bad', 'falla importante'], critical: ['bad', 'caído'], maintenance: ['warn', 'en mantenimiento'] };

// Servidores MCP: Claude Code se conecta con tu acceso y dice si responden. No usa el modelo.
const MCP_EVERY = 5 * 60000, seen = new Map();
function readMcp(out) {
  const m = /^\s*Status:\s*(.+)$/m.exec(out || '');
  if (!m) return ['off', 'sin datos'];
  if (/needs auth/i.test(m[1])) return ['warn', 'pide iniciar sesión'];
  if (/\bconnected/i.test(m[1]) && !/not connected|disconnected/i.test(m[1])) return ['ok', 'en línea'];
  return /fail|error|timed? ?out/i.test(m[1]) ? ['bad', 'no responde'] : ['off', 'sin datos'];
}
const askMcp = (name, claude) => new Promise(done => {
  const c = command(claude, ['mcp', 'get', name]);
  execFile(c.file, c.args, { cwd: os.homedir(), env: cleanEnv(), timeout: 45000, windowsHide: true }, (e, out) => done(readMcp(out)));
});
async function checkMcp(s, claude) {
  const old = seen.get(s.mcp);
  if (old && Date.now() - old.at < MCP_EVERY) return { ...old, name: s.name };
  let r = await askMcp(s.mcp, claude);
  if (r[0] !== 'ok') r = await askMcp(s.mcp, claude); // un corte suelto no es una caída
  const now = { state: r[0], text: r[1], at: Date.now() };
  if (r[0] === 'ok') seen.set(s.mcp, now); else seen.delete(s.mcp);
  return { ...now, name: s.name };
}

async function check(s, claude) {
  const at = Date.now();
  if (s.mcp) return /^[\w.][\w .-]{0,80}$/.test(s.mcp) && claude ? checkMcp(s, claude) : { name: s.name, state: 'off', text: 'sin datos' };
  if (!s.statuspage && !s.url) return { name: s.name, state: 'off', text: 'sin conectar' };
  try {
    const url = s.statuspage ? s.statuspage.replace(/\/$/, '') + '/api/v2/status.json' : s.url;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (s.statuspage) {
      const [state, text] = TEXT[(await r.json()).status.indicator] || ['off', 'sin datos'];
      return { name: s.name, state, text, at };
    }
    return r.ok ? { name: s.name, state: 'ok', text: `en línea · ${Date.now() - at} ms`, at } : { name: s.name, state: 'bad', text: `error ${r.status}`, at };
  } catch { return s.statuspage ? { name: s.name, state: 'off', text: 'sin datos', at } : { name: s.name, state: 'bad', text: 'no responde', at }; }
}

module.exports = { DEFAULTS, check, readMcp };
