// Prueba con Claude real: npx electron test/e2e.js  (gasta un poco de tu límite)
const fs = require('fs'), os = require('os'), path = require('path');
process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 90000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FALLA', what); return false; };
const shot = async n => { const i = await B.window().webContents.capturePage(); fs.writeFileSync(path.join(process.env.BATUTA_DATA, n + '.png'), i.toPNG()); };
app.whenReady().then(async () => {
  try {
    await until('ventana', () => B.window() && B.window().isVisible());
    B.window().webContents.on('console-message', e => console.log('consola:', e.message));
    B.window().setEnabled(false); // que un clic no ensucie la prueba
    const first = [...B.sessions.values()][0];
    await until('primer Claudio listo', () => first.state === 'idle', 40000);
    await shot('1-inicio');
    const chat = B.actions.open('chat'); await wait(500); B.actions.talk(chat, 'Responde solo la palabra: listo');
    const c = B.sessions.get(chat); await until('chat responde', () => c.state === 'idle' && c.last);
    console.log('     ', JSON.stringify(c.last), 'ctx', c.ctx, JSON.stringify(B.state().limits));
    const code = B.actions.open('code'), k = B.sessions.get(code); await until('segundo código listo', () => k.state === 'idle', 40000);
    await B.call(first, 'encargar', { claudio: k.name, encargo: 'x' }).then(() => console.log('FALLA dirige sin estrella'), e => console.log('ok   sin estrella:', e.message));
    B.actions.star();
    console.log(await B.call(first, 'listar_claudios', {}));
    console.log(await B.call(first, 'encargar', { claudio: k.name, encargo: 'Responde solo la palabra: recibido' }));
    await wait(1000); console.log(await B.call(first, 'esperar_respuestas', { claudios: [k.name] }));
    await until('modelo y contexto del código', () => k.ctx != null, 10000);
    await wait(800); await shot('2-cuadricula');
    await B.actions.toCode(chat); await until('chat pasa a código', () => c.state === 'idle' && c.kind === 'code', 40000); await wait(1500); await shot('3-a-codigo');
    console.log('historial:', (await B.actions.history('', '')).length);
    console.log('tarea:', JSON.stringify(B.actions.addJob({ name: 'Prueba', prompt: 'Responde solo: hecho', when: { type: 'diario', hora: '09:00' } })));
    const j = B.state().jobs[0]; B.actions.runJob(j.id);
    await until('tarea corre', () => B.state().jobs[0].runs.length); console.log(JSON.stringify(B.state().jobs[0].runs[0]));
    await B.window().webContents.executeJavaScript(`document.querySelector('[data-v=jobs]').click();document.querySelector('[data-do=job]').click();new Promise(r=>setTimeout(r,300)).then(()=>{document.querySelector('[data-do=run]').click()})`);
    await wait(1200); await shot('4-programados');
    console.log('CAPTURAS', process.env.BATUTA_DATA);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
