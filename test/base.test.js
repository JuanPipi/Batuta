const test = require('node:test'), eq = require('node:assert').strict;
const { next, check, label } = require('../src/schedule'), H = require('../src/history'), { cleanEnv, command } = require('../src/claude');
const at = (...a) => new Date(...a).getTime();

test('daily schedule: today if still ahead, tomorrow if already past', () => {
  eq.equal(next({ type: 'daily', time: '09:00' }, at(2026, 0, 5, 8)), at(2026, 0, 5, 9));
  eq.equal(next({ type: 'daily', time: '09:00' }, at(2026, 0, 5, 9)), at(2026, 0, 6, 9));
});
test('weekly schedule: same day already past skips a week', () => {
  eq.equal(next({ type: 'weekly', day: 1, time: '09:00' }, at(2026, 0, 5, 10)), at(2026, 0, 12, 9));
  eq.equal(next({ type: 'weekly', day: 3, time: '09:00' }, at(2026, 0, 5, 10)), at(2026, 0, 7, 9));
});
test('once does not repeat', () => eq.equal(next({ type: 'once', date: '2026-01-01T10:00' }, at(2026, 0, 2)), null));
test('invalid schedules', () => {
  for (const w of [null, {}, { type: 'every', min: 1 }, { type: 'daily', time: '25:00' }, { type: 'weekly', time: '09:00' }, { type: 'once', date: 'x' }]) eq.ok(check(w));
  eq.equal(check({ type: 'every', min: 30 }), '');
});
test('labels', () => {
  eq.equal(label({ type: 'weekly', day: 1, time: '09:00' }), 'Every Monday at 09:00');
  eq.equal(label({ type: 'weekly', day: 6, time: '09:00' }), 'Every Saturday at 09:00');
});
test('history: ignores tools, meta and broken lines', () => {
  const rows = H.parse([
    '{"type":"user","cwd":"/x","message":{"content":"hello <system-reminder>no</system-reminder>"}}', '{broken',
    '{"type":"user","isMeta":true,"message":{"content":"meta"}}',
    '{"type":"user","message":{"content":[{"type":"tool_result","content":"z"}]}}',
    '{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"t"},{"type":"text","text":"hi there"}]}}',
    '{"type":"ai-title","aiTitle":"Greeting"}'].join('\n'));
  eq.deepEqual(H.messages(rows), [{ who: 'u', text: 'hello' }, { who: 'c', text: 'hi there' }]);
  eq.deepEqual(H.summary(rows), { title: 'Greeting', cwd: '/x' });
});
test('history: keeps pasted text without the tag', () => eq.equal(H.clean('<pasted_content id="1">hello</pasted_content id="1">'), 'hello'));
test('history: a message with only an image is not lost', () => eq.deepEqual(H.messages([{ type: 'user', message: { content: [{ type: 'image' }] } }]), [{ who: 'u', text: '[image]' }]));
test('services: only a real connection counts as online', () => {
  const st = t => require('../src/services').readMcp(`x:\n  Status: ${t}\n`)[0];
  eq.deepEqual(['✔ Connected', '✘ Failed to connect', '! Needs authentication', '⏸ Not checked', 'Not connected'].map(st), ['ok', 'bad', 'warn', 'off', 'off']);
});
test('pet: reads the newest /buddy note, not what people type', () => {
  const P = require('../src/pet'), note = t => ({ attachment: { type: 'hook_additional_context', content: [t] } });
  const rows = [note('The user has a /buddy pet, a kettle named Trevor, beside the prompt.'), note('The user has a /buddy pet, an arctic fox named Pip, beside the prompt.'), { type: 'user', message: { content: 'The user has a /buddy pet, a cat named No, beside' } }];
  eq.deepEqual(P.fromRows(rows), { kind: 'arctic fox', name: 'Pip' });
  eq.equal(P.fromRows([rows[2]]), null);
  eq.deepEqual(P.choose(undefined, P.fromRows(rows)), { name: 'Pip', kettle: false, emoji: '🦊' });
  eq.deepEqual(P.choose(undefined, { kind: 'kettle', name: 'Trevor' }), { name: 'Trevor', kettle: true, emoji: '' });
  eq.equal(P.choose(undefined, { kind: 'constructor', name: '' }).emoji, '🐾');
  eq.equal(P.choose({ name: 'Pip', emoji: '🐙' }, null).emoji, '🐙');
  eq.deepEqual([P.choose(false, { kind: 'cat' }), P.choose(undefined, null)], [null, null]);
});
test('models: only known ones reach the command line', () => {
  const M = require('../src/models');
  eq.deepEqual([M.args('opus'), M.args(''), M.args('x & calc'), M.args(undefined)], [['--model', 'opus'], [], [], []]);
  eq.deepEqual(['Opus 5.6', 'claude-haiku-5-5', 'other', null].map(M.family), ['opus', 'haiku', '', '']);
});
test('store: a broken file is copied, never lost', () => {
  const fs = require('node:fs'), path = require('node:path'), { read, write } = require('../src/store');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'batuta-')), f = path.join(dir, 'config.json'), bad = [];
  const get = d => read(f, d, (_, copy) => bad.push(copy));
  eq.deepEqual(get({}), {}); eq.equal(bad.length, 0);
  fs.writeFileSync(f, '\ufeff{"team":[1]}'); eq.deepEqual(get({}), { team: [1] });
  eq.deepEqual(get([]), []); eq.equal(bad.length, 1);
  fs.writeFileSync(f, '{"team":[1],}'); eq.deepEqual(get({}), {}); eq.equal(fs.readFileSync(bad[1], 'utf8'), '{"team":[1],}');
  eq.ok(write(f, { a: 1 })); eq.deepEqual(get({}), { a: 1 });
  fs.rmSync(dir, { recursive: true });
});
test('clean environment and .cmd', () => {
  eq.deepEqual(cleanEnv({ CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'p' }), { CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'p' });
  eq.equal(command('C:/x/claude.cmd', ['-p']).file, require('node:path').join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'));
});
