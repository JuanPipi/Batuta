// Prueba real de la estrella y del equipo: npx electron test/e2e-dirigir.js  (gasta de tu límite)
const fs = require('fs'), os = require('os'), path = require('path');
process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 150000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FALLA', what); return false; };
const shot = async n => fs.writeFileSync(path.join(process.env.BATUTA_DATA, n + '.png'), (await B.window().webContents.capturePage()).toPNG());
const type = async (s, t) => { B.actions.input(s.id, t); await wait(400); B.actions.input(s.id, '\r'); };
app.whenReady().then(async () => {
  try {
    await until('ventana', () => B.window() && B.window().isVisible());
    B.window().setEnabled(false); // que un clic no ensucie la prueba
    const first = [...B.sessions.values()][0], a = B.sessions.get(B.actions.open('code')), b = B.sessions.get(B.actions.open('chat'));
    await until('tres abiertos', () => [first, a, b].every(s => s.state === 'idle')); await wait(1500);
    B.actions.star();
    await type(first, 'Prueba de Batuta: pídele a Claudio 2 que responda solo ROJO y a Claudio 3 que responda solo AZUL. Luego dime qué dijeron.');
    await until('empezó', () => first.state === 'working', 15000);
    await until('el director terminó', () => first.state === 'idle');
    console.log('director:', first.last, '| 2:', a.last, '| 3:', b.last); await wait(800); await shot('estrella');
    for (const s of [a, b]) B.actions.close(s.id);
    console.log('estrella apagada al quedar pocos:', B.state().star === false);
    await B.window().webContents.executeJavaScript(`document.querySelector('#esp').click()`); await wait(1000);
    const team = [...B.sessions.values()].filter(s => s.team), lead = team.find(s => s.lead);
    await until('equipo listo', () => team.length === 4 && team.every(s => s.state === 'idle')); await wait(1500);
    await type(lead, 'Prueba de Batuta, sin tocar archivos: pide a Datos, Motor y Pruebas que cada uno responda solo con su nombre. Luego resume en una línea.');
    await until('empezó', () => lead.state === 'working', 15000); await until('equipo terminó', () => lead.state === 'idle');
    console.log(team.map(s => s.name + ': ' + s.last).join(' | ')); await wait(800); await shot('equipo');
    const pids = team.map(s => s.pty && s.pty.pid).filter(Boolean); B.actions.closeTeam(lead.team); await wait(2500);
    console.log('procesos del equipo cerrados:', pids.every(p => { try { process.kill(p, 0); return false; } catch { return true; } }));
    console.log('CAPTURAS', process.env.BATUTA_DATA);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
