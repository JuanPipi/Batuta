// Live test with Claude: npx electron test/e2e.js  (uses a little of your limit)
const fs = require('fs'), os = require('os'), path = require('path');
process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 90000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FAIL', what); return false; };
const shot = async n => { const i = await B.window().webContents.capturePage(); fs.writeFileSync(path.join(process.env.BATUTA_DATA, n + '.png'), i.toPNG()); };
app.whenReady().then(async () => {
  try {
    await until('window', () => B.window() && B.window().isVisible());
    B.window().webContents.on('console-message', e => console.log('console:', e.message));
    B.window().setEnabled(false); // so a stray click does not spoil the test
    const first = [...B.sessions.values()][0];
    await until('first Claudio ready', () => first.state === 'idle', 40000);
    await shot('1-start');
    const chat = B.actions.open('chat'); await wait(500); B.actions.talk(chat, 'Reply with only the word: ready');
    const c = B.sessions.get(chat); await until('chat replies', () => c.state === 'idle' && c.last);
    console.log('     ', JSON.stringify(c.last), 'ctx', c.ctx, JSON.stringify(B.state().limits));
    const code = B.actions.open('code'), k = B.sessions.get(code); await until('second code session ready', () => k.state === 'idle', 40000);
    await B.call(first, 'assign', { claudio: k.name, task: 'x' }).then(() => console.log('FAIL directs without the star'), e => console.log('ok   without the star:', e.message));
    B.actions.star();
    console.log(await B.call(first, 'list_claudios', {}));
    console.log(await B.call(first, 'assign', { claudio: k.name, task: 'Reply with only the word: received' }));
    await wait(1000); console.log(await B.call(first, 'wait_for_replies', { claudios: [k.name] }));
    await until('model and context of the code session', () => k.ctx != null, 10000);
    await wait(800); await shot('2-grid');
    await B.actions.toCode(chat); await until('chat switches to code', () => c.state === 'idle' && c.kind === 'code', 40000); await wait(1500); await shot('3-to-code');
    console.log('history:', (await B.actions.history('', '')).length);
    console.log('task:', JSON.stringify(B.actions.addJob({ name: 'Test', prompt: 'Reply with only: done', when: { type: 'daily', time: '09:00' } })));
    const j = B.state().jobs[0]; B.actions.runJob(j.id);
    await until('task runs', () => B.state().jobs[0].runs.length); console.log(JSON.stringify(B.state().jobs[0].runs[0]));
    await B.window().webContents.executeJavaScript(`document.querySelector('[data-v=jobs]').click();document.querySelector('[data-do=job]').click();new Promise(r=>setTimeout(r,300)).then(()=>{document.querySelector('[data-do=run]').click()})`);
    await wait(1200); await shot('4-scheduled');
    console.log('SCREENSHOTS', process.env.BATUTA_DATA);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
