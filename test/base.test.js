const test = require('node:test'), eq = require('node:assert').strict;
const { next, check, label } = require('../src/schedule'), H = require('../src/history'), { cleanEnv, command } = require('../src/claude');
const at = (...a) => new Date(...a).getTime();

test('horario diario: hoy si falta, mañana si ya pasó', () => {
  eq.equal(next({ type: 'diario', hora: '09:00' }, at(2026, 0, 5, 8)), at(2026, 0, 5, 9));
  eq.equal(next({ type: 'diario', hora: '09:00' }, at(2026, 0, 5, 9)), at(2026, 0, 6, 9));
});
test('horario semanal: mismo día pasado salta una semana', () => {
  eq.equal(next({ type: 'semanal', dia: 1, hora: '09:00' }, at(2026, 0, 5, 10)), at(2026, 0, 12, 9));
  eq.equal(next({ type: 'semanal', dia: 3, hora: '09:00' }, at(2026, 0, 5, 10)), at(2026, 0, 7, 9));
});
test('una vez no se repite', () => eq.equal(next({ type: 'una', fecha: '2026-01-01T10:00' }, at(2026, 0, 2)), null));
test('horarios inválidos', () => {
  for (const w of [null, {}, { type: 'cada', min: 1 }, { type: 'diario', hora: '25:00' }, { type: 'semanal', hora: '09:00' }, { type: 'una', fecha: 'x' }]) eq.ok(check(w));
  eq.equal(check({ type: 'cada', min: 30 }), '');
});
test('etiquetas', () => {
  eq.equal(label({ type: 'semanal', dia: 1, hora: '09:00' }), 'Todos los lunes a las 09:00');
  eq.equal(label({ type: 'semanal', dia: 6, hora: '09:00' }), 'Todos los sábados a las 09:00');
});
test('historial: ignora herramientas, meta y líneas rotas', () => {
  const rows = H.parse([
    '{"type":"user","cwd":"/x","message":{"content":"hola <system-reminder>no</system-reminder>"}}', '{rota',
    '{"type":"user","isMeta":true,"message":{"content":"meta"}}',
    '{"type":"user","message":{"content":[{"type":"tool_result","content":"z"}]}}',
    '{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"t"},{"type":"text","text":"buenas"}]}}',
    '{"type":"ai-title","aiTitle":"Saludo"}'].join('\n'));
  eq.deepEqual(H.messages(rows), [{ who: 'u', text: 'hola' }, { who: 'c', text: 'buenas' }]);
  eq.deepEqual(H.summary(rows), { title: 'Saludo', cwd: '/x' });
});
test('historial: conserva el texto pegado sin la etiqueta', () => eq.equal(H.clean('<pasted_content id="1">hola</pasted_content id="1">'), 'hola'));
test('historial: un mensaje con solo una imagen no se pierde', () => eq.deepEqual(H.messages([{ type: 'user', message: { content: [{ type: 'image' }] } }]), [{ who: 'u', text: '[imagen]' }]));
test('servicios: solo una conexión real cuenta como en línea', () => {
  const st = t => require('../src/services').readMcp(`x:\n  Status: ${t}\n`)[0];
  eq.deepEqual(['✔ Connected', '✘ Failed to connect', '! Needs authentication', '⏸ Not checked', 'Not connected'].map(st), ['ok', 'bad', 'warn', 'off', 'off']);
});
test('entorno limpio y .cmd', () => {
  eq.deepEqual(cleanEnv({ CLAUDECODE: '1', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'p' }), { CLAUDE_CODE_USE_BEDROCK: '1', PATH: 'p' });
  eq.equal(command('C:/x/claude.cmd', ['-p']).file, 'cmd.exe');
});
