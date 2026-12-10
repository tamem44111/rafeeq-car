// Fault history: every code the car has shown, with the first and last day and on how many
// days, so a fault that comes and goes can still be shown to a mechanic. Kept on the phone.

import { explain } from './dtc.js';
import { t } from './i18n.js';

export const MAX_CODES = 50;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^[PCBU][0-3][0-9A-F]{3}$/;

/** Stored data is never trusted as is: anything malformed is dropped. */
export function validHistory(stored) {
  if (!Array.isArray(stored)) return [];
  return stored.filter((e) => e && CODE.test(e.code) && DAY.test(e.first) && DAY.test(e.last)
    && Number.isInteger(e.days) && e.days > 0).slice(0, MAX_CODES);
}

/** A new list with today's codes added; newest "last seen" first, at most MAX_CODES. */
export function mergeHistory(list, codes, dayIso) {
  const out = list.map((e) => ({ ...e }));
  for (const code of new Set(codes)) {
    const e = out.find((x) => x.code === code);
    if (!e) out.push({ code, first: dayIso, last: dayIso, days: 1 });
    else if (e.last !== dayIso) { e.last = dayIso; e.days += 1; }
  }
  out.sort((a, b) => (a.last === b.last ? a.code.localeCompare(b.code) : a.last < b.last ? 1 : -1));
  return out.slice(0, MAX_CODES);
}

export function dayText(iso, lang) {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'));
}

/** Self-tests as "6 of 8 done" plus the names not done yet, or null. */
export function readinessText(monitors, lang) {
  if (!monitors || !monitors.supported.length) return null;
  const done = monitors.supported.length - monitors.incomplete.length;
  const head = t('selfTests', lang, { done, all: monitors.supported.length });
  if (!monitors.incomplete.length) return head;
  return `${head}. ${t('notDone', lang)}: ${monitors.incomplete.map((m) => t('mon_' + m, lang)).join(lang === 'ar' ? '، ' : ', ')}`;
}

/**
 * Plain text for the mechanic: codes now, codes that came and went, the self-tests.
 * No VIN, no odometer, no place. Arabic lines start with an Arabic word (bidi).
 */
export function shareText(current, list, lang, table, dayIso) {
  const l = lang === 'ar' ? 'ar' : 'en';
  const lines = [t('shareHead', l, { date: dayText(dayIso, l) })];
  const now = current ? [...current.stored, ...current.pending] : [];
  const item = (code, extra) => {
    const e = explain(code, l, table);
    return `• ${t('shareCode', l, { code })}${extra}: ${e.title}`;
  };
  if (current) {
    lines.push('', now.length ? t('shareNow', l) : t('noCodes', l));
    for (const code of current.stored) lines.push(item(code, ''));
    for (const code of current.pending) lines.push(item(code, ` (${t('pendingShort', l)})`));
    if (current.milOn) lines.push(t('milOn', l));
  }
  const gone = list.filter((e) => !now.includes(e.code));
  if (gone.length) {
    lines.push('', current ? t('shareGone', l) : t('shareSeen', l));
    for (const e of gone) {
      const when = e.first === e.last ? dayText(e.last, l) : `${dayText(e.first, l)} – ${dayText(e.last, l)}`;
      lines.push(`${item(e.code, '')} (${t('shareDays', l, { n: e.days, when })})`);
    }
  }
  const ready = current && readinessText(current.monitors, l);
  if (ready) lines.push('', ready);
  lines.push('', t('guidance', l));
  return lines.join('\n');
}
