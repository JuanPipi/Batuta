const { execFile } = require('child_process'), os = require('os'), { command, cleanEnv } = require('./claude');
// Service status. Accepts Statuspage pages (Claude, Cloudflare, GitHub...) or any URL of your own.
const DEFAULTS = [
  { name: 'Claude', statuspage: 'https://status.claude.com' },
  { name: 'Cloudflare', statuspage: 'https://www.cloudflarestatus.com' },
  { name: 'GitHub', statuspage: 'https://www.githubstatus.com' }
];
const TEXT = { none: ['ok', 'online'], minor: ['warn', 'having issues'], major: ['bad', 'major outage'], critical: ['bad', 'down'], maintenance: ['warn', 'in maintenance'] };

// MCP servers: Claude Code connects with your login and reports whether they respond. Does not use the model.
const MCP_EVERY = 5 * 60000, seen = new Map();
function readMcp(out) {
  const m = /^\s*Status:\s*(.+)$/m.exec(out || '');
  if (!m) return ['off', 'no data'];
  if (/needs auth/i.test(m[1])) return ['warn', 'needs sign-in'];
  if (/\bconnected/i.test(m[1]) && !/not connected|disconnected/i.test(m[1])) return ['ok', 'online'];
  return /fail|error|timed? ?out/i.test(m[1]) ? ['bad', 'not responding'] : ['off', 'no data'];
}
const askMcp = (name, claude) => new Promise(done => {
  const c = command(claude, ['mcp', 'get', name]);
  execFile(c.file, c.args, { cwd: os.homedir(), env: cleanEnv(), timeout: 45000, windowsHide: true }, (e, out) => done(readMcp(out)));
});
async function checkMcp(s, claude) {
  const old = seen.get(s.mcp);
  if (old && Date.now() - old.at < MCP_EVERY) return { ...old, name: s.name };
  let r = await askMcp(s.mcp, claude);
  if (r[0] !== 'ok') r = await askMcp(s.mcp, claude); // a single blip is not an outage
  const now = { state: r[0], text: r[1], at: Date.now() };
  if (r[0] === 'ok') seen.set(s.mcp, now); else seen.delete(s.mcp);
  return { ...now, name: s.name };
}

async function check(s, claude) {
  const at = Date.now();
  if (s.mcp) return /^[\w.][\w .-]{0,80}$/.test(s.mcp) && claude ? checkMcp(s, claude) : { name: s.name, state: 'off', text: 'no data' };
  if (!s.statuspage && !s.url) return { name: s.name, state: 'off', text: 'not connected' };
  try {
    const url = s.statuspage ? s.statuspage.replace(/\/$/, '') + '/api/v2/status.json' : s.url;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (s.statuspage) {
      const [state, text] = TEXT[(await r.json()).status.indicator] || ['off', 'no data'];
      return { name: s.name, state, text, at };
    }
    return r.ok ? { name: s.name, state: 'ok', text: `online · ${Date.now() - at} ms`, at } : { name: s.name, state: 'bad', text: `error ${r.status}`, at };
  } catch { return s.statuspage ? { name: s.name, state: 'off', text: 'no data', at } : { name: s.name, state: 'bad', text: 'not responding', at }; }
}

module.exports = { DEFAULTS, check, readMcp };
