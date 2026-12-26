const { contextBridge, ipcRenderer, webUtils } = require('electron');
const names = ['init', 'open', 'team', 'closeTeam', 'close', 'input', 'resize', 'title', 'talk', 'chat', 'stop', 'toCode', 'reopen', 'star', 'history', 'recall', 'addJob', 'runJob', 'pauseJob', 'deleteJob', 'run', 'folder', 'model', 'tutti', 'link', 'warn', 'saveImage', 'insert'];
const api = Object.fromEntries(names.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)]));
for (const ch of ['state', 'data', 'chat']) api['on' + ch[0].toUpperCase() + ch.slice(1)] = f => ipcRenderer.on(ch, (e, ...a) => f(...a));
api.pathOf = f => { try { return webUtils.getPathForFile(f); } catch { return ''; } };
contextBridge.exposeInMainWorld('batuta', api);
