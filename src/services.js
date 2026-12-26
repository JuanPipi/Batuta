// Estado de servicios. Acepta páginas de Statuspage (Claude, Cloudflare, GitHub...) o cualquier URL propia.
const DEFAULTS = [
  { name: 'Claude', statuspage: 'https://status.claude.com' },
  { name: 'Cloudflare', statuspage: 'https://www.cloudflarestatus.com' },
  { name: 'GitHub', statuspage: 'https://www.githubstatus.com' }
];
const TEXT = { none: ['ok', 'en línea'], minor: ['warn', 'con problemas'], major: ['bad', 'falla importante'], critical: ['bad', 'caído'], maintenance: ['warn', 'en mantenimiento'] };

async function check(s) {
  const at = Date.now();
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

module.exports = { DEFAULTS, check };
