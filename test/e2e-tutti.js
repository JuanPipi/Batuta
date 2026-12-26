// Live test of models, folder and Tutti: npx electron test/e2e-tutti.js  (uses a little of your limit)
const fs = require('fs'), os = require('os'), path = require('path');
const dir = process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 90000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FAIL', what); return false; };
const is = (what, ok) => console.log(ok ? 'ok  ' : 'FAIL', what);
const shot = async n => fs.writeFileSync(path.join(dir, n + '.png'), (await B.window().webContents.capturePage()).toPNG());
app.whenReady().then(async () => {
  try {
    await until('window', () => B.window() && B.window().isVisible()); const W = B.window(), js = c => W.webContents.executeJavaScript(c); W.setEnabled(false);
    W.webContents.on('console-message', e => console.log('console:', e.message));
    const code = [...B.sessions.values()][0]; await until('ready', () => code.state === 'idle', 40000); await wait(1500);
    const pick = (sel, v) => js(`(() => { const s = document.querySelector('${sel}'); s.value = '${v}'; s.dispatchEvent(new Event('change')); })()`);
    await pick('#model', 'haiku');
    await until('code reopens with haiku', () => code.state === 'idle' && /haiku/i.test(code.model), 40000);
    const before = B.state().folder; await B.actions.setFolder(code.id, path.parse(os.homedir()).root); // Claude Code must already trust it
    is('empty Claudio moves to the new folder', code.cwd !== before && code.cwd === B.state().folder);
    await until('ready in the new folder', () => code.state === 'idle' && code.model, 40000); await wait(1500);
    await pick('#mnew', 'sonnet'); await until('model for new ones', () => B.state().model === 'sonnet', 3000);
    const chat = B.sessions.get(B.actions.open('chat')); is('new one uses it', chat.pick === 'sonnet'); await wait(500);
    await js(`document.querySelector('#tu').click(); document.querySelector('#tp').value = 'Reply with only the word: tutti'`); await wait(400); await shot('1-tutti');
    await js(`document.querySelector('#tf').requestSubmit()`);
    await until('both reply', () => [code, chat].every(s => s.state === 'idle' && /tutti/i.test(s.last)));
    console.log('      models:', code.model, '|', chat.model); is('chat used sonnet', /sonnet/.test(chat.model)); await wait(1000); await shot('2-replies');
    await B.actions.model(chat.id, 'haiku'); B.actions.talk(chat.id, 'What word did you just say? Only the word.');
    await until('chat keeps its memory with another model', () => chat.state === 'idle' && /tutti/i.test(chat.last)); is('chat used haiku', /haiku/.test(chat.model));
    const sid = code.sid; await B.actions.model(code.id, 'sonnet');
    await until('code changes model mid-conversation', () => code.state === 'idle' && /sonnet/i.test(code.model), 40000); is('same conversation', code.sid === sid);
    await wait(2000); await B.actions.setFolder(code.id, before); is('a used Claudio stays in its folder', code.cwd !== before); await wait(500); await shot('3-end');
    console.log('SCREENSHOTS', dir);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
