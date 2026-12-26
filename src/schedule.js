// Cálculo de horarios. Sin efectos, para poder probarlo.
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;

function check(w) {
  if (!w || typeof w !== 'object') return 'Falta el horario.';
  if (w.type === 'cada') return Number.isInteger(w.min) && w.min >= 5 && w.min <= 10080 ? '' : 'El intervalo va de 5 a 10080 minutos.';
  if (w.type === 'diario') return HOUR.test(w.hora) ? '' : 'La hora va como HH:MM.';
  if (w.type === 'semanal') return HOUR.test(w.hora) && Number.isInteger(w.dia) && w.dia >= 0 && w.dia <= 6 ? '' : 'Falta el día (0 domingo a 6 sábado) o la hora HH:MM.';
  if (w.type === 'una') return Number.isFinite(Date.parse(w.fecha)) ? '' : 'La fecha no es válida.';
  return 'Tipo de horario desconocido.';
}

function next(w, from) {
  if (w.type === 'cada') return from + w.min * 60000;
  if (w.type === 'una') { const t = Date.parse(w.fecha); return t > from ? t : null; }
  const [h, m] = w.hora.split(':').map(Number), d = new Date(from);
  d.setHours(h, m, 0, 0);
  if (w.type === 'semanal') d.setDate(d.getDate() + (w.dia - d.getDay() + 7) % 7);
  if (d.getTime() <= from) d.setDate(d.getDate() + (w.type === 'semanal' ? 7 : 1));
  return d.getTime();
}

function label(w) {
  if (w.type === 'cada') return w.min % 60 ? `Cada ${w.min} minutos` : w.min === 60 ? 'Cada hora' : `Cada ${w.min / 60} horas`;
  if (w.type === 'diario') return `Todos los días a las ${w.hora}`;
  if (w.type === 'semanal') return `Todos los ${DAYS[w.dia]}${/s$/.test(DAYS[w.dia]) ? '' : 's'} a las ${w.hora}`;
  return 'Una sola vez';
}

module.exports = { check, next, label };
