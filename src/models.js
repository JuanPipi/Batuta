// Models you can choose. The aliases always point to the latest version of each one.
const MODELS = [
  { id: 'fable', name: 'Fable' },
  { id: 'opus', name: 'Opus' },
  { id: 'sonnet', name: 'Sonnet' },
  { id: 'haiku', name: 'Haiku' }
];
const valid = m => MODELS.some(x => x.id === m) ? m : ''; // '' is whatever Claude Code uses by default
const args = m => valid(m) ? ['--model', m] : [];
const family = name => (MODELS.find(x => String(name || '').toLowerCase().includes(x.id)) || { id: '' }).id;

module.exports = { MODELS, valid, args, family };
