// Prueba real de imágenes: npx electron test/e2e-imagenes.js  (gasta un poco de tu límite)
const fs = require('fs'), os = require('os'), path = require('path');
const dir = process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ pet: { name: 'Tetera' } }));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 90000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FALLA', what); return false; };
const shot = async n => fs.writeFileSync(path.join(dir, n + '.png'), (await B.window().webContents.capturePage()).toPNG());
const paste = (id, color) => B.window().webContents.executeJavaScript(`(async () => { const c = document.createElement('canvas'); c.width = 2600; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '${color}'; x.fillRect(0, 0, 2600, 600);
  const b = await new Promise(r => c.toBlob(r)), d = new DataTransfer(); d.items.add(new File([b], 'a.png', { type: 'image/png' }));
  document.querySelector('[data-id="${id}"] textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); })()`);
app.whenReady().then(async () => {
  try {
    await until('ventana', () => B.window() && B.window().isVisible()); const W = B.window(); W.setEnabled(false);
    W.webContents.on('console-message', e => console.log('consola:', e.message));
    const code = [...B.sessions.values()][0], chat = B.sessions.get(B.actions.open('chat'));
    await until('listos', () => code.state === 'idle'); await wait(2000);
    await paste(chat.id, '#ff0000'); await until('miniatura', () => W.webContents.executeJavaScript(`document.querySelectorAll('.att img').length === 1`), 8000);
    await W.webContents.executeJavaScript(`(() => { const t = document.querySelector('[data-id="${chat.id}"] textarea'); t.value = '¿De qué color es? Una palabra.'; t.form.requestSubmit(); })()`);
    await paste(code.id, '#0000ff'); await wait(2500); await shot('adjunto');
    await until('chat respondió', () => chat.state === 'idle' && chat.last); console.log('      chat vio:', chat.last);
    B.actions.input(code.id, '¿De qué color es la imagen? Una palabra.'); await wait(400); B.actions.input(code.id, '\r');
    await until('código empezó', () => code.state === 'working', 10000); await until('código respondió', () => code.state === 'idle'); console.log('      código vio:', code.last);
    chat.state = 'waiting'; B.actions.warn('Aviso de prueba'); await wait(800); await shot('silba');
    console.log('SESIONES', code.sid, chat.sid); console.log('CAPTURAS', dir);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
