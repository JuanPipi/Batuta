// Where Claude Code is and which environment it opens with.
const fs = require('fs'), path = require('path'), os = require('os');

function findClaude(custom) {
  if (custom) return custom;
  const names = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const dirs = [...(process.env.PATH || '').split(path.delimiter), path.join(os.homedir(), '.local', 'bin')];
  for (const n of names) for (const d of dirs) {
    if (!d) continue;
    const f = path.join(d, n);
    try { if (fs.statSync(f).isFile()) return f; } catch {}
  }
  return null;
}

// Windows .cmd files (npm installs) have to go through cmd.exe. The full path avoids one planted in the project.
function command(file, args) {
  return /\.cmd$/i.test(file) ? { file: path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'), args: ['/d', '/c', file, ...args] } : { file, args };
}

// If Batuta is launched from a Claude Code, its internal variables would confuse the new ones.
function cleanEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (/^(CLAUDECODE|CLAUDE_PID|CLAUDE_JOB_DIR|CLAUDE_EFFORT|ELECTRON_RUN_AS_NODE|CLAUDE_CODE_(ENTRYPOINT|SSE_PORT|SESSION.*|CHILD.*|EXECPATH|MESSAGING.*|ALT_SCREEN.*|STARTER.*|HOST_.*))$/.test(k)) continue;
    out[k] = v;
  }
  return out;
}

module.exports = { findClaude, command, cleanEnv };
