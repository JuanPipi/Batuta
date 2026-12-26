// Reads and writes the JSON files in the data folder. A file that cannot be read is never overwritten without a copy.
const fs = require('fs'), path = require('path');
const locked = new Set();

function read(file, fallback, onBad = () => {}) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code !== 'ENOENT') { locked.add(file); onBad(file, ''); } return fallback; }
  try {
    const v = JSON.parse(text.replace(/^\ufeff/, ''));
    if (!v || typeof v !== 'object' || Array.isArray(v) !== Array.isArray(fallback)) throw Error('unexpected content');
    locked.delete(file); return v;
  } catch {
    const copy = `${file}.${Date.now()}.bad`;
    try { fs.copyFileSync(file, copy); onBad(file, copy); } catch { locked.add(file); onBad(file, ''); }
    return fallback;
  }
}

function write(file, value) {
  if (locked.has(file)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2)); fs.renameSync(file + '.tmp', file);
  return true;
}

module.exports = { read, write };
