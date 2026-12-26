// Schedule calculations. No side effects, so it can be tested.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;

function check(w) {
  if (!w || typeof w !== 'object') return 'The schedule is missing.';
  if (w.type === 'every') return Number.isInteger(w.min) && w.min >= 5 && w.min <= 10080 ? '' : 'The interval must be between 5 and 10080 minutes.';
  if (w.type === 'daily') return HOUR.test(w.time) ? '' : 'The time must be HH:MM.';
  if (w.type === 'weekly') return HOUR.test(w.time) && Number.isInteger(w.day) && w.day >= 0 && w.day <= 6 ? '' : 'The day (0 Sunday to 6 Saturday) or the time (HH:MM) is missing.';
  if (w.type === 'once') return Number.isFinite(Date.parse(w.date)) ? '' : 'The date is not valid.';
  return 'Unknown schedule type.';
}

function next(w, from) {
  if (w.type === 'every') return from + w.min * 60000;
  if (w.type === 'once') { const t = Date.parse(w.date); return t > from ? t : null; }
  const [h, m] = w.time.split(':').map(Number), d = new Date(from);
  d.setHours(h, m, 0, 0);
  if (w.type === 'weekly') d.setDate(d.getDate() + (w.day - d.getDay() + 7) % 7);
  if (d.getTime() <= from) d.setDate(d.getDate() + (w.type === 'weekly' ? 7 : 1));
  return d.getTime();
}

function label(w) {
  if (w.type === 'every') return w.min % 60 ? `Every ${w.min} minutes` : w.min === 60 ? 'Every hour' : `Every ${w.min / 60} hours`;
  if (w.type === 'daily') return `Every day at ${w.time}`;
  if (w.type === 'weekly') return `Every ${DAYS[w.day]} at ${w.time}`;
  return 'Once';
}

module.exports = { check, next, label };
