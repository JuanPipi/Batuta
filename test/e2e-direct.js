// Live test of the star and the team: npx electron test/e2e-direct.js  (uses some of your limit)
const fs = require('fs'), os = require('os'), path = require('path');
process.env.BATUTA_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'batuta-'));
const { app } = require('electron'), B = require('../src/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, f, ms = 150000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) { console.log('ok  ', what, Date.now() - t + 'ms'); return true; } await wait(250); } console.log('FAIL', what); return false; };
const shot = async n => fs.writeFileSync(path.join(process.env.BATUTA_DATA, n + '.png'), (await B.window().webContents.capturePage()).toPNG());
const type = async (s, t) => { B.actions.input(s.id, t); await wait(400); B.actions.input(s.id, '\r'); };
app.whenReady().then(async () => {
  try {
    await until('window', () => B.window() && B.window().isVisible());
    B.window().setEnabled(false); // so a stray click does not spoil the test
    const first = [...B.sessions.values()][0], a = B.sessions.get(B.actions.open('code')), b = B.sessions.get(B.actions.open('chat'));
    await until('three open', () => [first, a, b].every(s => s.state === 'idle')); await wait(1500);
    B.actions.star();
    await type(first, 'Batuta test: ask Claudio 2 to reply only RED and Claudio 3 to reply only BLUE. Then tell me what they said.');
    await until('started', () => first.state === 'working', 15000);
    await until('the director finished', () => first.state === 'idle');
    console.log('director:', first.last, '| 2:', a.last, '| 3:', b.last); await wait(800); await shot('star');
    for (const s of [a, b]) B.actions.close(s.id);
    console.log('star off when few remain:', B.state().star === false);
    await B.window().webContents.executeJavaScript(`document.querySelector('#esp').click()`); await wait(1000);
    const team = [...B.sessions.values()].filter(s => s.team), lead = team.find(s => s.lead);
    await until('team ready', () => team.length === 4 && team.every(s => s.state === 'idle')); await wait(1500);
    await type(lead, 'Batuta test, do not touch files: ask Data, Engine and Tests to each reply with only their name. Then summarize in one line.');
    await until('started', () => lead.state === 'working', 15000); await until('team finished', () => lead.state === 'idle');
    console.log(team.map(s => s.name + ': ' + s.last).join(' | ')); await wait(800); await shot('team');
    const pids = team.map(s => s.pty && s.pty.pid).filter(Boolean); B.actions.closeTeam(lead.team); await wait(2500);
    console.log('team processes closed:', pids.every(p => { try { process.kill(p, 0); return false; } catch { return true; } }));
    console.log('SCREENSHOTS', process.env.BATUTA_DATA);
  } catch (e) { console.log('ERROR', e); }
  app.quit();
});
