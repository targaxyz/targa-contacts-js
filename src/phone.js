// Phone numbers: digits, number words, or both, with separators between.
//
// The scanner reads maximal runs of number atoms (a digit token, a number
// word, "double five", "(912)") joined by spaces and separators, then
// decides from the shape of the run whether honest text looks like that.
// Every token is read a bounded number of times.

import {
  CONNECTOR,
  DIGIT,
  HUNDREDS,
  HUNDRED_WORD,
  MULTIPLIER,
  NOT_AFTER,
  PLUS,
  TENS,
} from "./rules.js";
import { CONTACT_CUES, NEAR_CUE, NEAR_NOT } from "./scan.js";
import { DIGITS, HAN, KEYCAP, PUNCT, STYLED, UNICODE_DIGITS, WORD, is, isAny } from "./token.js";

const SPACE = 1;
const HYPHEN = 2;
const DOT = 4;
const COMMA = 8;
const OTHER = 16;
const SLASH = 32;

/** The most digits kept; a longer run is no phone number. */
const MAX_DIGITS = 40;

const MONEY = "$€£¥₽₹₩₴₺";

const wordy = (token) => token.kind === WORD || token.kind === HAN;

class Reader {
  constructor(scan) {
    this.scan = scan;
  }

  /**
   * A number word at token `at`: [digits, the token after it, weak]. Handles
   * "twenty three" and "treinta y cuatro".
   */
  word(at) {
    const { tokens, rules } = this.scan;
    const token = tokens[at];
    if (!token || !wordy(token)) return null;
    const tens = rules.find(tokens, at, (w) => (w.t === TENS ? w.digit : undefined));
    if (tens) {
      const after = at + tens[1];
      let unit = after;
      if (tokens[unit] && is(tokens[unit], "-")) {
        unit += 1;
      } else {
        const len = rules.is(tokens, unit, CONNECTOR);
        if (len !== undefined) unit += len;
      }
      const found = rules.find(tokens, unit, (w) =>
        w.t === DIGIT && w.digits.length === 1 && w.digits !== "0" ? w.digits : undefined,
      );
      if (found) return [tens[0] + found[0], unit + found[1], false];
      return [tens[0] + "0", after, false];
    }
    const found = rules.find(tokens, at, (w) => (w.t === DIGIT ? w : undefined));
    if (!found) return null;
    return [found[0].digits, at + found[1], found[0].weak];
  }

  /** A strong one-word number at `at`: [digits, next]. */
  plainWord(at) {
    const { tokens, rules } = this.scan;
    const token = tokens[at];
    if (!token || !wordy(token)) return null;
    const found = rules.find(tokens, at, (w) => (w.t === DIGIT && !w.weak ? w.digits : undefined));
    return found ? [found[0], at + found[1]] : null;
  }

  /** The two digits that follow a hundred: "twelve" in "nine hundred twelve". */
  twoDigits(at) {
    const w = this.word(at);
    return w && w[0].length === 2 ? [w[0], w[1]] : null;
  }

  /**
   * One number atom at token `at`: [digits, written as a word, weak, the
   * token after it, how the digits were written], or null.
   */
  atom(at) {
    const { tokens, rules } = this.scan;
    const token = tokens[at];
    if (!token || token.kind === PUNCT) return null;
    if (token.kind === DIGITS) {
      // "abc123", "4k", "2nd": part of a word, not a number.
      // "six4six" is fine: the word is itself a number.
      let before = false;
      if (at > 0 && !token.space && tokens[at - 1].kind === WORD) {
        const w = this.plainWord(at - 1);
        before = w === null || w[1] !== at;
      }
      const next = tokens[at + 1];
      const after = next !== undefined && !next.space && next.kind === WORD && this.plainWord(at + 1) === null;
      return !before && !after ? [token.text, false, false, at + 1, token.flags] : null;
    }
    const multiplier = rules.find(tokens, at, (w) => (w.t === MULTIPLIER ? w.times : undefined));
    if (multiplier) {
      const next = at + multiplier[1];
      const t = tokens[next];
      let single = null;
      if (t !== undefined && t.kind === DIGITS && t.text.length === 1) {
        single = [t.text, next + 1];
      } else if (t !== undefined) {
        const w = this.word(next);
        if (w && w[0].length === 1) single = [w[0], w[1]];
      }
      if (!single) return null;
      return [single[0].repeat(multiplier[0]), true, false, single[1], 0];
    }
    const hundreds = rules.find(tokens, at, (w) => (w.t === HUNDREDS ? w.digit : undefined));
    if (hundreds) {
      const next = at + hundreds[1];
      const two = this.twoDigits(next);
      return two ? [hundreds[0] + two[0], true, false, two[1], 0] : [hundreds[0] + "00", true, false, next, 0];
    }
    const w = this.word(at);
    if (!w) return null;
    const [digits, next, weak] = w;
    if (digits.length === 1) {
      const len = rules.is(tokens, next, HUNDRED_WORD);
      if (len !== undefined) {
        const after = next + len;
        const two = this.twoDigits(after);
        return two ? [digits + two[0], true, false, two[1], 0] : [digits + "00", true, false, after, 0];
      }
    }
    return [digits, true, weak, next, 0];
  }

  /** An atom, or an atom in round brackets, at token `at`: [atom, flags] or null. */
  group(at) {
    const tokens = this.scan.tokens;
    if (tokens[at] && is(tokens[at], "(")) {
      const a = this.atom(at + 1);
      if (!a) return null;
      const [digits, word, weak, next, flags] = a;
      if (!(tokens[next] && is(tokens[next], ")"))) return null;
      return [{ digits, word, weak, paren: true, from: at, to: next + 1 }, flags];
    }
    const a = this.atom(at);
    if (!a) return null;
    const [digits, word, weak, next, flags] = a;
    return [{ digits, word, weak, paren: false, from: at, to: next }, flags];
  }

  /**
   * Reads the run that starts at token `at`. Gives [run or null, the token to
   * go on from], which is always past `at`.
   */
  run(at) {
    const { tokens, rules } = this.scan;
    let plus = false;
    let cursor = at;
    if (is(tokens[at], "+")) {
      // "+1", not "1+1" and not "C++".
      const math =
        at > 0 && !tokens[at].space && (tokens[at - 1].kind === DIGITS || tokens[at - 1].kind === WORD);
      if (math || !this.scan.glued(at + 1)) return [null, at + 1];
      plus = true;
      cursor += 1;
    } else {
      const len = rules.is(tokens, at, PLUS);
      if (len !== undefined && this.group(at + len) !== null) {
        plus = true;
        cursor += len;
      }
    }
    const atoms = [];
    const gaps = [];
    let flags = 0;
    let next = this.group(cursor);
    while (next !== null) {
      const [atom, atomFlags] = next;
      next = null;
      cursor = atom.to;
      flags |= atomFlags;
      atoms.push(atom);
      // Separators, then another atom, or the run ends here.
      let ahead = cursor;
      let gap = 0;
      while (ahead < tokens.length) {
        const token = tokens[ahead];
        if (token.newline || ahead - cursor >= 3) break;
        if (token.kind !== PUNCT) break;
        const c = token.text.codePointAt(0);
        let bit;
        if (c === 0x2d || (c >= 0x2010 && c <= 0x2015)) bit = HYPHEN;
        else if (c === 0x2e) bit = DOT;
        else if (c === 0x2c) bit = COMMA;
        else if (c === 0x2f) bit = SLASH;
        else if (c === 0xb7 || c === 0x2022 || c === 0x5f || c === 0x2a || c === 0x7c || c === 0x7e) bit = OTHER;
        else break;
        gap |= bit | (token.space ? SPACE : 0);
        ahead += 1;
      }
      const token = tokens[ahead];
      if (token === undefined || token.newline) break;
      if (token.space) gap |= SPACE;
      const following = this.group(ahead);
      if (following === null) break;
      // "call after 6, (212) 555-0187" and "912 555 0100. 2024 was...": a
      // comma or a full stop followed by a space ends the run, unless words
      // or single digits are being listed.
      const last = atoms[atoms.length - 1];
      const single = (a) => !a.word && a.digits.length === 1;
      const breaks = (gap & SPACE) !== 0 && (gap & (COMMA | DOT)) !== 0;
      if (breaks && !(last.word || following[0].word || (single(last) && single(following[0])))) break;
      gaps.push(gap);
      next = following;
    }
    const consumed = Math.max(cursor, at + 1);
    // "oh" and "o" count only inside a number written in words: "555 0100 oh
    // and..." ends at the last digit.
    while (atoms.length > 1 && atoms[atoms.length - 1].weak && !atoms[atoms.length - 2].word) {
      atoms.pop();
      gaps.pop();
    }
    if (atoms.length === 1 && atoms[0].weak) atoms.length = 0;
    let skip = 0;
    while (atoms.length - skip > 1 && atoms[skip].weak && !atoms[skip + 1].word) skip++;
    if (skip) {
      atoms.splice(0, skip);
      gaps.splice(0, skip);
    }
    if (atoms.length === 0) return [null, consumed];
    const first = atoms[0];
    const last = atoms[atoms.length - 1];
    const from = plus ? at : first.from;
    const to = last.to;
    let digits = "";
    for (const atom of atoms) {
      if (digits.length + atom.digits.length > MAX_DIGITS) return [null, consumed];
      digits += atom.digits;
    }
    const [level, plausible, reasons] = this.dead(from, to)
      ? [0, false, []]
      : classify(atoms, gaps, digits, plus, flags);
    const run = {
      from,
      to,
      start: tokens[from].start,
      end: tokens[to - 1].end,
      byteStart: tokens[from].byteStart,
      byteEnd: tokens[to - 1].byteEnd,
      value: plus ? "+" + digits : digits,
      level,
      plausible,
      reasons,
    };
    return [run, consumed];
  }

  /**
   * True when what stands right before or after says this is a price, a part
   * of a longer code, a time, a measurement.
   */
  dead(from, to) {
    const scan = this.scan;
    const tokens = scan.tokens;
    if (from > 0) {
      const before = tokens[from - 1];
      if (isAny(before, MONEY) || isAny(before, "#№")) return true;
      if (scan.glued(from)) {
        if (before.kind === WORD || isAny(before, "=/\\_@%&?^")) return true;
        // "v1.2345678", "AB-1234567", "10:30": the end of a longer thing.
        const gluedTo = (kinds) => from >= 2 && !before.space && kinds.includes(tokens[from - 2].kind);
        if ((isAny(before, ".,-'") && gluedTo([WORD, DIGITS])) || (is(before, ":") && gluedTo([DIGITS]))) {
          return true;
        }
      }
    }
    const after = tokens[to];
    if (after !== undefined) {
      if (isAny(after, MONEY) || isAny(after, "%°")) return true;
      if (!after.space) {
        if (after.kind === WORD || isAny(after, "/=_@#^")) return true;
        const t = tokens[to + 1];
        const joined = t !== undefined && !t.space && (t.kind === WORD || t.kind === DIGITS);
        if (isAny(after, ".,:-") && joined) return true;
      }
      if (scan.starts(to) & NOT_AFTER) return true;
    }
    return false;
  }
}

function isYear(digits) {
  return digits.length === 4 && (digits.startsWith("19") || digits.startsWith("20"));
}

/**
 * Counting up or down, or steps of a fixed size: "1 2 3 4 5", "10 9 8 7",
 * "5 10 15 20 25 30", or lottery-like numbers in rising order.
 */
function isSequence(atoms) {
  // At most 15 digits reach here, so Number is exact.
  const values = atoms.map((a) => (/^[0-9]+$/.test(a.digits) ? Number(a.digits) : 0));
  let sameStep = 1;
  let rising = 1;
  let bestUnit = 1;
  let bestStep = 1;
  let bestRising = 1;
  for (let i = 1; i < values.length; i++) {
    const step = values[i] - values[i - 1];
    const previous = i >= 2 ? values[i - 1] - values[i - 2] : step;
    sameStep = step !== 0 && step === previous ? sameStep + 1 : 2;
    rising = step > 0 ? rising + 1 : 1;
    if (Math.abs(step) === 1) bestUnit = Math.max(bestUnit, sameStep);
    bestStep = Math.max(bestStep, sameStep);
    bestRising = Math.max(bestRising, rising);
  }
  const multi = atoms.some((a) => a.digits.length > 1);
  return (
    bestUnit >= 6 ||
    (bestUnit >= 5 && bestUnit === values.length) ||
    bestStep >= 6 ||
    (multi && bestRising >= 5 && bestRising === values.length)
  );
}

/** "1234567", "9876543210": the digits themselves count up or down. */
function isCounting(digits) {
  let up = 1;
  let down = 1;
  for (let i = 1; i < digits.length; i++) {
    const a = digits.charCodeAt(i - 1) - 48;
    const b = digits.charCodeAt(i) - 48;
    up = (a + 1) % 10 === b ? up + 1 : 1;
    down = (b + 1) % 10 === a ? down + 1 : 1;
    if (up >= 7 || down >= 7) return true;
  }
  return false;
}

const NONE = [0, false, []];

/** [level, can be a phone number at all, reasons]. */
function classify(atoms, gaps, digits, plus, flags) {
  const n = digits.length;
  const seen = new Set(digits);
  const distinct = seen.size;
  if (n < 7 || n > 15 || distinct < 3 || (atoms.length === 1 && isCounting(digits)) || isSequence(atoms)) {
    return NONE;
  }
  const words = atoms.filter((a) => a.word).length;
  const singles = atoms.filter((a) => !a.word && a.digits.length === 1).length;
  const years = atoms.filter((a) => !a.word && isYear(a.digits)).length;
  const reasons = [];
  let level;
  if (words >= 2) {
    const onlyBig = atoms.every((a) => a.digits.length >= 2);
    level = n >= 9 && !onlyBig ? 3 : 2;
    reasons.push(words === atoms.length ? "digits_as_words" : "mixed_digits_and_words");
  } else if (words === 1) {
    const base = plain(atoms, gaps, digits, plus);
    if (base === null) return NONE;
    level = Math.max(base, n >= 9 && n <= 13 ? 2 : 1);
    if (years >= 2) level = 1;
    reasons.push("mixed_digits_and_words");
  } else if (singles >= 5 && singles * 2 >= n) {
    if (n >= 9 && distinct === n) {
      // Each digit once: a puzzle row, not a number.
      return NONE;
    }
    level = n >= 10 || plus ? 3 : 2;
    if (gaps.some((g) => g & COMMA)) level -= 1;
    reasons.push("spaced_digits");
  } else {
    const base = plain(atoms, gaps, digits, plus);
    if (base === null) return NONE;
    level = base;
    if (plus) reasons.push("international_prefix");
    else if (atoms.length === 1) reasons.push("bare_digits");
    else reasons.push("plain_number");
  }
  if (flags & (KEYCAP | STYLED)) {
    level = 3;
    reasons.push("emoji_digits");
  }
  if (flags & UNICODE_DIGITS) reasons.push("unicode_digits");
  return [level, true, reasons];
}

/**
 * The level of a run read as plain digit groups; null when the groups are a
 * date, an IP address, a decimal, a number with thousands separators or an
 * ISBN.
 */
function plain(atoms, gaps, digits, plus) {
  const n = digits.length;
  const k = atoms.length;
  const len = (i) => atoms[i].digits.length;
  const allGaps = (bits) => gaps.length > 0 && gaps.every((g) => g === bits);
  const yearAt = (i) => isYear(atoms[i].digits);
  const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  // Commas: "702,555,0138" can be a number written to dodge a filter;
  // "1,234,567" and any looser list is not.
  if (gaps.some((g) => g & COMMA)) {
    const grouped = range(1, k).every((i) => len(i) === 3);
    return allGaps(COMMA) && !grouped && n >= 10 && n <= 12 && !plus ? 2 : null;
  }
  // A decimal: "40.7128".
  if (k === 2 && gaps[0] === DOT) return null;
  // An IP address.
  if (k === 4 && allGaps(DOT) && atoms.every((a) => Number(a.digits) <= 255)) return null;
  // A fraction or a tyre size: "24/7", "205/55".
  if (k === 2 && gaps[0] & SLASH) return null;
  // A date, or two years.
  const shortDate = gaps.every((g) => g & SLASH) && range(0, k).every((i) => len(i) <= 2);
  if (k === 3 && shortDate) return null;
  if (k === 3 && ((yearAt(0) && len(1) <= 2 && len(2) <= 2) || (yearAt(2) && len(0) <= 2 && len(1) <= 2))) {
    return null;
  }
  if (k === 2 && yearAt(0) && yearAt(1)) return null;
  // An ISBN.
  if ((n === 13 && (digits.startsWith("978") || digits.startsWith("979"))) || (n === 10 && k === 4 && len(3) === 1)) {
    return null;
  }
  if (plus) return n >= 8 ? 3 : 0;
  // Thousands separators: "1.234.567", "12 345 678".
  const thousands = k >= 3 && range(1, k).every((i) => len(i) === 3) && len(0) <= 3 && !digits.startsWith("0");
  if (thousands && (allGaps(DOT) || allGaps(SPACE))) {
    // "750 555 027" may be a Spanish number; "1 234 567" is a quantity.
    return len(0) === 3 && k === 3 ? 1 : null;
  }
  if (atoms.some((a) => a.paren)) return n >= 10 ? 3 : 2;
  if (k === 1) return n >= 9 && n <= 12 ? 1 : 0;
  // Loose single digits in the middle, or only groups of four (a card).
  if (range(1, k).some((i) => len(i) === 1) || range(0, k).every((i) => len(i) === 4)) return 1;
  const trunk = digits.startsWith("0");
  if (k === 2) return trunk && n >= 9 && n <= 11 ? 2 : 1;
  if (n < 9 || n > 13) return 1;
  // Pairs only: French numbers start with 0; anything else is a list.
  if (range(0, k).every((i) => len(i) === 2) && !(trunk && k === 5)) return 1;
  const written = gaps.some((g) => g & (HYPHEN | DOT | SLASH));
  let level = written && n >= 10 && n <= 12 ? 3 : 2;
  if (n < 10 && range(0, k).some(yearAt)) level = 1;
  return level;
}

/** Every run of number atoms in the message, in order. */
export function runs(scan) {
  const reader = new Reader(scan);
  const list = [];
  let at = 0;
  while (at < scan.tokens.length) {
    const [run, next] = reader.run(at);
    if (run) list.push(run);
    at = next;
  }
  return list;
}

/** The run as a phone candidate, once the words around it are weighed; null when not reported. */
export function candidate(scan, run) {
  if (!run.plausible) return null;
  let level = run.level;
  const reasons = run.reasons.slice();
  const near = scan.near(run.from, run.to, CONTACT_CUES);
  if (near === NEAR_NOT) level = Math.max(0, level - 2);
  else if (near === NEAR_CUE) {
    level = Math.min(level + 1, 3);
    reasons.push("invitation_phrase");
  }
  if (level <= 0) return null;
  return {
    label: "phone",
    value: run.value,
    start: run.start,
    end: run.end,
    byteStart: run.byteStart,
    byteEnd: run.byteEnd,
    level,
    reasons,
    rank: 1,
  };
}
