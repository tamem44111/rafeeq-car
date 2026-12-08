// Fault codes: turn the car's bytes into "P0300"-style codes and explain them in plain words.

const LETTERS = ['P', 'C', 'B', 'U'];

/** Two bytes → "P0133": top 2 bits the letter, next 2 bits the first digit, then 3 hex digits. */
export function decodeDtc(b1, b2) {
  const letter = LETTERS[(b1 >> 6) & 0x03];
  const first = (b1 >> 4) & 0x03;
  const rest = ((b1 & 0x0f).toString(16) + b2.toString(16).padStart(2, '0')).toUpperCase();
  return `${letter}${first}${rest}`;
}

/**
 * The codes in a mode 03 / 07 answer. `bytes` start with the mode byte (0x43 or 0x47).
 * CAN: mode byte, a count, then that many pairs; several computers may answer one after another.
 * Older protocols: lines of the mode byte and 3 pairs each.
 */
export function parseDtcBytes(bytes, isCan) {
  const mode = bytes[0];
  if (mode !== 0x43 && mode !== 0x47) return [];
  const pairs = [];
  let i = 0;
  while (i < bytes.length && bytes[i] === mode) {
    if (isCan) {
      const count = bytes[i + 1] ?? 0;
      for (let k = 0; k < count && i + 3 + k * 2 < bytes.length; k++) pairs.push([bytes[i + 2 + k * 2], bytes[i + 3 + k * 2]]);
      i += 2 + count * 2;
    } else {
      for (let k = 0; k < 3; k++) if (i + 2 + k * 2 < bytes.length) pairs.push([bytes[i + 1 + k * 2], bytes[i + 2 + k * 2]]);
      i += 7;
    }
  }
  const codes = [];
  for (const [a, b] of pairs) {
    if (a === 0 && b === 0) continue;
    const code = decodeDtc(a, b);
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

const FAMILY = [
  [/^P0[0-2]/, 'Fuel and air metering problem', 'خلل في ضبط الوقود والهواء'],
  [/^P03/, 'Ignition or misfire problem', 'خلل في الإشعال أو تقطيع في المحرك'],
  [/^P04/, 'Emissions control problem', 'خلل في نظام التحكم بالعادم'],
  [/^P05/, 'Speed, idle or input problem', 'خلل في السرعة أو في دوران المحرك وهو واقف'],
  [/^P06/, 'Engine computer or output circuit problem', 'خلل في كمبيوتر المحرك أو دوائره'],
  [/^P0[7-9]/, 'Transmission problem', 'خلل في القير'],
  [/^P0A/, 'Hybrid system problem', 'خلل في نظام الهايبرد'],
  [/^P[13]/, 'Manufacturer-specific engine code (Ford)', 'كود خاص بالشركة المصنعة (فورد)'],
  [/^P2/, 'Fuel, air or emissions problem', 'خلل في الوقود أو الهواء أو العادم'],
  [/^B/, 'Body system problem (doors, airbags, lights, seats)', 'خلل في أنظمة الهيكل (الأبواب، الوسائد الهوائية، الإضاءة، المقاعد)'],
  [/^C/, 'Chassis problem (brakes, steering, suspension)', 'خلل في الشاصي (الفرامل، التوجيه، المساعدات)'],
  [/^U/, 'Communication problem between the car\'s computers', 'خلل في الاتصال بين كمبيوترات السيارة'],
];

const FALLBACK_ADVICE = {
  en: 'Have it checked this week. A diagnostic shop can read the exact meaning.',
  ar: 'افحصها عند فني خلال هذا الأسبوع، وورشة الفحص تقدر تقرأ المعنى الدقيق.',
};

/** @returns {{title: string, advice: string, severity: 1|2|3}} */
export function explain(code, lang, table) {
  const l = lang === 'ar' ? 'ar' : 'en';
  const e = table && table[code];
  if (e) return { title: e[l].title, advice: e[l].advice, severity: e.sev };
  const fam = FAMILY.find(([re]) => re.test(code));
  const title = fam ? (l === 'ar' ? fam[2] : fam[1]) : (l === 'ar' ? 'كود غير معروف' : 'Unknown code');
  return { title, advice: FALLBACK_ADVICE[l], severity: 2 };
}
