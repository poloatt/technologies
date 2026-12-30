import crypto from 'crypto';
import rruleModule from 'rrule';

const { RRule } = rruleModule;

const RECURRENCE_MARKER = 'Recurrencia:';
const NOTE_END_MARKERS = ['Subtareas:', 'Objetivo:', 'Proyecto:', '---'];

/** Quita bloque Subtareas: y líneas con marcadores ☐/☑. */
export function stripSubtareasBlock(text = '') {
  const lines = String(text).split('\n');
  const kept = [];
  let inSubtasks = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === 'Subtareas:') {
      inSubtasks = true;
      continue;
    }
    if (inSubtasks) continue;
    kept.push(line);
  }

  return kept.join('\n').trim();
}

/** Descripción limpia para guardar en BD (sin recurrencia ni subtareas embebidas). */
export function cleanDescriptionFromGoogleNotes(notes = '') {
  const { descripcionSinRecurrencia } = parseRecurrenceFromNotes(notes);
  const base = descripcionSinRecurrencia || '';
  const lines = base.split('\n');
  const endMarkers = [...NOTE_END_MARKERS, RECURRENCE_MARKER];
  const kept = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (endMarkers.some((m) => trimmed.startsWith(m))) break;
    if (/^RRULE:/i.test(trimmed)) break;
    kept.push(line);
  }

  return stripSubtareasBlock(kept.join('\n').trim());
}

/** RRULE desde notes: bloque Attadia o texto de repetición de Google Tasks. */
export function resolveRruleFromNotes(notes = '') {
  const parsed = parseRecurrenceFromNotes(notes);
  if (parsed.rrule) return parsed.rrule;
  return inferRecurrenceFromGoogleNotes(notes);
}

export function normalizeTitleForSerieKey(title = '') {
  return String(title)
    .replace(/^\s*(\[[^\]]+\]\s*)+/g, '')
    .replace(/\s+(\[[^\]]+\])\s+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Clave de serie Google.
 * Con googleTaskId: una serie por ancla (evita colisión de títulos iguales).
 * Sin id: fallback legacy por título normalizado (series locales / migración).
 */
export function buildGoogleSerieKey(taskListId, title, googleTaskId = null) {
  const list = taskListId || '';
  if (googleTaskId) {
    const raw = `${list}|id:${String(googleTaskId)}`;
    return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
  }
  const raw = `${list}|${normalizeTitleForSerieKey(title)}`;
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 32);
}

/** Title-only key (legacy) para migrar series creadas antes del key por id. */
export function buildLegacyGoogleSerieKey(taskListId, title) {
  return buildGoogleSerieKey(taskListId, title, null);
}

export function parseRecurrenceFromNotes(notes = '') {
  if (!notes) return { rrule: null, descripcionSinRecurrencia: notes };

  const lines = String(notes).split('\n');
  let rrule = null;
  const kept = [];
  let inRecurrence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === RECURRENCE_MARKER) {
      inRecurrence = true;
      continue;
    }
    if (inRecurrence) {
      if (trimmed.startsWith('RRULE:')) {
        rrule = trimmed.slice(6).trim();
        continue;
      }
      if (trimmed === '' || trimmed.startsWith('RRULE:')) {
        continue;
      }
      if (NOTE_END_MARKERS.some((m) => trimmed.startsWith(m))) {
        inRecurrence = false;
        kept.push(line);
        continue;
      }
      if (!rrule && trimmed.includes('FREQ=')) {
        rrule = trimmed;
        continue;
      }
      inRecurrence = false;
    }
    if (!inRecurrence) {
      kept.push(line);
    }
  }

  return {
    rrule,
    descripcionSinRecurrencia: kept.join('\n').trim(),
  };
}

export function appendRecurrenceToNotes(notes = '', rrule) {
  if (!rrule) return notes || '';
  const { descripcionSinRecurrencia } = parseRecurrenceFromNotes(notes);
  const base = descripcionSinRecurrencia || '';
  const block = `${RECURRENCE_MARKER}\nRRULE:${rrule}`;
  return base ? `${base}\n\n${block}` : block;
}

/**
 * Infiere RRULE a partir de fechas de vencimiento (heurística).
 */
const RRULE_WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function weekdayToRruleByday(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return null;
  return RRULE_WEEKDAYS[date.getDay()];
}

/**
 * Detecta patrones de repetición en notes de Google Tasks (UI, sin campo API).
 */
export function inferRecurrenceFromGoogleNotes(notes = '') {
  const text = String(notes || '').toLowerCase();
  if (!text.trim()) return null;

  const everyNDays = text.match(/(?:every|cada)\s+(\d+)\s+(?:d[ií]as?|days?)\b/);
  if (everyNDays) {
    const interval = Math.max(1, Number(everyNDays[1]) || 1);
    return `FREQ=DAILY;INTERVAL=${interval}`;
  }

  if (
    /every\s+day|each\s+day|\bdaily\b|diariamente|cada\s+d[ií]a|todos\s+los\s+d[ií]as|repite\s+cada\s+d[ií]a|se\s+repite\s+diariamente/.test(
      text,
    )
  ) {
    return 'FREQ=DAILY;INTERVAL=1';
  }
  if (
    /every\s+week|\bweekly\b|semanalmente|cada\s+semana|todas\s+las\s+semanas|repite\s+cada\s+semana|se\s+repite\s+(cada\s+)?semana|se\s+repite\s+semanalmente|repetir\s+semanalmente|repeats?\s+weekly|cada\s+semana,\s*el\s+\w+/.test(
      text,
    )
  ) {
    return 'FREQ=WEEKLY;INTERVAL=1';
  }
  if (
    /every\s+month|\bmonthly\b|mensualmente|cada\s+mes|repite\s+cada\s+mes|se\s+repite\s+mensualmente/.test(
      text,
    )
  ) {
    return 'FREQ=MONTHLY;INTERVAL=1';
  }
  if (
    /every\s+year|\byearly\b|anualmente|cada\s+a[nñ]o|repite\s+cada\s+a[nñ]o|se\s+repite\s+anualmente/.test(
      text,
    )
  ) {
    return 'FREQ=YEARLY;INTERVAL=1';
  }
  if (/every\s+2\s+weeks|biweekly|quincenal|cada\s+2\s+semanas/.test(text)) {
    return 'FREQ=WEEKLY;INTERVAL=2';
  }

  // «el lunes» es un día concreto; se repite «cada lunes» o «los lunes»
  const dayMatch = text.match(
    /(?:every|each|cada|los)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)/i,
  );
  if (dayMatch) {
    const map = {
      monday: 'MO', tuesday: 'TU', wednesday: 'WE', thursday: 'TH',
      friday: 'FR', saturday: 'SA', sunday: 'SU',
      lunes: 'MO', martes: 'TU', miercoles: 'WE', miércoles: 'WE',
      jueves: 'TH', viernes: 'FR', sabado: 'SA', sábado: 'SA', domingo: 'SU',
    };
    const byday = map[dayMatch[1].toLowerCase()];
    if (byday) return `FREQ=WEEKLY;INTERVAL=1;BYDAY=${byday}`;
  }

  return null;
}

/** Agrupa fechas únicas por día calendario. */
export function collectDueDatesFromTasks(tasks = []) {
  const seen = new Set();
  const dates = [];

  for (const t of tasks) {
    const candidates = [
      t?.fechaVencimiento,
      t?.fechaInicio,
      ...(Array.isArray(t?.googleDueHistory) ? t.googleDueHistory : []),
    ];
    for (const raw of candidates) {
      if (raw == null) continue; // new Date(null) es 1970
      const d = raw instanceof Date ? raw : new Date(raw);
      if (isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      dates.push(d);
    }
  }

  return dates;
}

/** Valor que se repite en más de la mitad de la lista, o null. */
function majority(values) {
  const count = (value) => values.filter((v) => v === value).length;
  return values.find((value) => count(value) * 2 > values.length) ?? null;
}

/** Lo que tienen en común las fechas: en la mayoría, y en al menos dos de las tres últimas. */
function sharedPattern(dates, patternOf) {
  const values = dates.map(patternOf);
  const value = majority(values);
  return value != null && values.slice(-3).filter((v) => v === value).length >= 2 ? value : null;
}

/**
 * Regla semanal o mensual que siguen los vencimientos aunque alguno se haya movido o falte, o null
 * si no hay un ritmo claro. Más tolerante que `inferRruleFromDueDates`. Una tarea puede cambiar de
 * ritmo: si las últimas seis fechas no lo muestran, se prueba con menos, siempre las más recientes.
 */
export function inferLooseRrule(dates = []) {
  const days = [...new Set(dates.map((d) => new Date(d).setHours(12, 0, 0, 0)))]
    .sort((a, b) => a - b).map((ms) => new Date(ms));
  for (let size = Math.min(6, days.length); size >= 3; size -= 1) {
    const recent = days.slice(-size);
    const gaps = recent.slice(1).map((d, i) => Math.round((d - recent[i]) / 86400000));
    const gap = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    if (gap >= 6 && gap <= 8 && Math.min(...gaps.slice(-2)) <= 8) {
      const weekday = sharedPattern(recent, weekdayToRruleByday);
      if (weekday) return `FREQ=WEEKLY;INTERVAL=1;BYDAY=${weekday}`;
    }
    if (gap >= 28 && gap <= 35) {
      const monthday = sharedPattern(recent, (d) => d.getDate());
      if (monthday) return `FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=${monthday}`;
      // «El cuarto jueves de cada mes»
      const nth = sharedPattern(recent, (d) => `${Math.ceil(d.getDate() / 7)}${weekdayToRruleByday(d)}`);
      if (nth) return `FREQ=MONTHLY;INTERVAL=1;BYDAY=+${nth}`;
    }
  }
  return null;
}

export function inferRruleFromDueDates(dates = []) {
  const sorted = [...dates]
    .filter((d) => d instanceof Date && !isNaN(d.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());

  if (sorted.length < 2) {
    return null;
  }

  const gaps = [];
  for (let i = 1; i < sorted.length; i++) {
    gaps.push(Math.round((sorted[i] - sorted[i - 1]) / (24 * 60 * 60 * 1000)));
  }

  const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const maxDev = Math.max(...gaps.map((g) => Math.abs(g - avgGap)));

  if (maxDev > 2) {
    return null;
  }

  const dtstart = sorted[0];
  let freq = RRule.DAILY;
  let interval = 1;
  let byweekday;

  if (avgGap >= 6 && avgGap <= 8) {
    freq = RRule.WEEKLY;
    interval = 1;
  } else if (avgGap >= 13 && avgGap <= 15) {
    freq = RRule.WEEKLY;
    interval = 2;
  } else if (avgGap >= 28 && avgGap <= 31) {
    freq = RRule.MONTHLY;
    interval = 1;
  } else if (avgGap >= 360 && avgGap <= 370) {
    freq = RRule.YEARLY;
    interval = 1;
  } else if (avgGap >= 1 && avgGap < 6) {
    freq = RRule.DAILY;
    interval = Math.max(1, Math.round(avgGap));
  } else {
    return null;
  }

  if (freq === RRule.WEEKLY) {
    const weekdays = new Set(sorted.map((d) => d.getDay()));
    if (weekdays.size === 1) {
      const byday = weekdayToRruleByday(sorted[0]);
      if (byday && RRule[byday] != null) {
        byweekday = [RRule[byday]];
      }
    }
  }

  const ruleOpts = { freq, interval, dtstart };
  if (byweekday) ruleOpts.byweekday = byweekday;

  const rule = new RRule(ruleOpts);

  return rule.toString().replace(/^RRULE:/, '');
}

/** Añade BYDAY a RRULE semanal cuando falta (p. ej. inferencia genérica). */
export function ensureWeeklyByday(rrule, anchorDate) {
  if (!rrule || /BYDAY=/i.test(rrule)) return rrule;
  if (!/FREQ=WEEKLY/i.test(rrule)) return rrule;
  const d = anchorDate instanceof Date ? anchorDate : new Date(anchorDate);
  const byday = weekdayToRruleByday(d);
  if (!byday) return rrule;
  return `${rrule.replace(/;?\s*$/, '')};BYDAY=${byday}`;
}

export function expandSerie(rruleStr, dtstart, from, to) {
  if (!rruleStr || !dtstart || Number.isNaN(new Date(dtstart).getTime())) return [];

  const lines = String(rruleStr).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const freqLine = lines.find((line) => /FREQ=/i.test(line)) || lines[0] || '';
  const body = freqLine.replace(/^RRULE:/i, '');

  let start = dtstart instanceof Date ? dtstart : new Date(dtstart);
  // Series que quedaron con inicio 0 (una fila sin fecha): a medianoche UTC, aquí es el día anterior
  if (start.getTime() === 0) start = new Date(12 * 60 * 60 * 1000);
  try {
    const rule = new RRule({
      ...RRule.parseString(body),
      dtstart: start,
    });
    return rule.between(from, to, true);
  } catch {
    return [];
  }
}

/** Clave del turno. Día UTC de la ocurrencia RRULE: igual en todos los procesos, sea cual sea su zona horaria. */
export function buildSerieOccurrenceKey(serieId, occurrence) {
  return `${serieId}|${new Date(occurrence).toISOString().slice(0, 10)}`;
}

/** El turno se borró en Foco. */
export function isDeletedOccurrence(serie, occurrence) {
  return Boolean(serie?.turnosBorrados?.includes(new Date(occurrence).toISOString().slice(0, 10)));
}

/** Turno de la serie que cae en el día de `date`, o null. */
export function findSerieOccurrenceOn(serie, date) {
  const from = new Date(date);
  if (!serie?.rrule || Number.isNaN(from.getTime())) return null;
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setHours(23, 59, 59, 999);
  return expandSerie(serie.rrule, new Date(serie.dtstart), from, to)[0] || null;
}

export function sameCalendarDay(a, b) {
  if (!a || !b) return false;
  return (
    a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate()
  );
}
