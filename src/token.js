// Splits text into tokens: words, digit runs, single Han characters and
// single symbols, each with its range in the original text.
//
// The same splitter reads the phrases in the rule files, so a phrase matches
// text exactly when their tokens are equal. Each token carries both its
// string indices (UTF-16, for slicing) and its UTF-8 byte offsets (to rank
// overlapping findings by length exactly as the Rust crate does).

/** A run of letters of one alphabet, lower-cased. */
export const WORD = 0;
/** A run of decimal digits of any script, as ASCII digits. */
export const DIGITS = 1;
/** One Han character. */
export const HAN = 2;
/** Any other single character. */
export const PUNCT = 3;

/** The digits were not all ASCII. */
export const UNICODE_DIGITS = 1;
/** Keycap emoji digits. */
export const KEYCAP = 2;
/** Circled, superscript and other styled digits. */
export const STYLED = 4;

/** True for a symbol token that is exactly this character. */
export function is(token, c) {
  return token.kind === PUNCT && token.text.startsWith(c);
}

/** True for a symbol token that is one of these characters. */
export function isAny(token, set) {
  if (token.kind !== PUNCT) return false;
  const c = String.fromCodePoint(token.text.codePointAt(0));
  return set.includes(c);
}

// The code point of zero in every block of decimal digits (Unicode 16). The
// nine digits after each one follow it in order.
const ZEROS = [
  0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0,
  0xf20, 0x1040, 0x1090, 0x17e0, 0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620,
  0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10, 0x104a0, 0x10d30, 0x10d40, 0x11066, 0x110f0, 0x11136,
  0x111d0, 0x112f0, 0x11450, 0x114d0, 0x11650, 0x116c0, 0x116d0, 0x116da, 0x11730, 0x118e0, 0x11950, 0x11bf0,
  0x11c50, 0x11d50, 0x11da0, 0x11f50, 0x16130, 0x16a60, 0x16ac0, 0x16b50, 0x16d70, 0x1ccf0, 0x1d7ce, 0x1d7d8,
  0x1d7e2, 0x1d7ec, 0x1d7f6, 0x1e140, 0x1e2f0, 0x1e4f0, 0x1e5f1, 0x1e950, 0x1fbf0,
];

// Styled digits outside the decimal blocks: first code point, the digit it
// stands for, how many follow in order.
const STYLED_RUNS = [
  [0xb2, 2, 2], // ² ³
  [0xb9, 1, 1], // ¹
  [0x2070, 0, 1], // ⁰
  [0x2074, 4, 6], // ⁴ to ⁹
  [0x2080, 0, 10], // ₀ to ₉
  [0x2460, 1, 9], // ① to ⑨
  [0x2474, 1, 9], // ⑴ to ⑼
  [0x2488, 1, 9], // ⒈ to ⒐
  [0x24ea, 0, 1], // ⓪
  [0x24f5, 1, 9], // ⓵ to ⓽
  [0x24ff, 0, 1], // ⓿
  [0x2776, 1, 9], // ❶ to ❾
  [0x2780, 1, 9], // ➀ to ➈
  [0x278a, 1, 9], // ➊ to ➒
];

/** The value of a digit code point and how it was written, as [value, flags]; null for no digit. */
export function digit(code) {
  if (code >= 0x30 && code <= 0x39) return [code - 0x30, 0];
  if (code < 0xb2) return null;
  // The last block whose zero is at or below `code`.
  let lo = 0;
  let hi = ZEROS.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ZEROS[mid] <= code) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && code - ZEROS[lo - 1] < 10) return [code - ZEROS[lo - 1], UNICODE_DIGITS];
  for (const [first, value, count] of STYLED_RUNS) {
    if (code >= first && code - first < count) return [value + (code - first), STYLED];
  }
  return null;
}

function isHan(c) {
  return (
    c === 0x3007 ||
    (c >= 0x3400 && c <= 0x4dbf) ||
    (c >= 0x4e00 && c <= 0x9fff) ||
    (c >= 0xf900 && c <= 0xfaff) ||
    (c >= 0x20000 && c <= 0x323af)
  );
}

/**
 * Characters that take no room and are skipped: zero-width characters, the
 * soft hyphen, variation selectors and the keycap mark.
 */
export function isIgnored(c) {
  return (
    c === 0xad ||
    (c >= 0x200b && c <= 0x200f) ||
    (c >= 0x2060 && c <= 0x2064) ||
    (c >= 0xfe00 && c <= 0xfe0f) ||
    c === 0xfeff ||
    c === 0x20e3
  );
}

const ALPHABETIC = /\p{Alphabetic}/u;
const WHITE_SPACE = /\p{White_Space}/u;

function isAlphabetic(c) {
  if (c < 0x80) return (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
  return ALPHABETIC.test(String.fromCodePoint(c));
}

/** Unicode White_Space, as Rust's char::is_whitespace. */
export function isWhitespace(c) {
  if (c < 0x80) return c === 0x20 || (c >= 0x09 && c <= 0x0d);
  return WHITE_SPACE.test(String.fromCodePoint(c));
}

const lowerCache = new Map();

function lower(c) {
  if (c < 0x80) return String.fromCharCode(c >= 0x41 && c <= 0x5a ? c + 32 : c);
  let s = lowerCache.get(c);
  if (s === undefined) {
    s = String.fromCodePoint(c).toLowerCase();
    if (lowerCache.size < 4096) lowerCache.set(c, s);
  }
  return s;
}

/** UTF-8 length of a code point (a lone surrogate counts as U+FFFD, three bytes). */
export function utf8Len(c) {
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
}

/** UTF-8 length of a string, as Rust's str::len. */
export function byteLength(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        i++;
      } else n += 3;
    } else n += 3;
  }
  return n;
}

/**
 * The code point at string index i and how many UTF-16 units it takes. A lone
 * surrogate reads as U+FFFD, the way a Rust string would hold it.
 */
export function codeAt(text, i) {
  const c = text.charCodeAt(i);
  if (c < 0xd800 || c > 0xdfff) return [c, 1];
  if (c <= 0xdbff && i + 1 < text.length) {
    const d = text.charCodeAt(i + 1);
    if (d >= 0xdc00 && d <= 0xdfff) return [0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00), 2];
  }
  return [0xfffd, 1];
}

/**
 * Splits `text` into tokens: { kind, text, start, end, byteStart, byteEnd,
 * space, newline, flags, ascii }. `start` and `end` are string indices.
 */
export function tokenize(text) {
  const tokens = [];
  let space = false;
  let newline = false;
  // True while the last token can still grow: nothing but skipped
  // characters since it ended.
  let open = false;
  let byte = 0;
  for (let i = 0; i < text.length; ) {
    const [raw, units] = codeAt(text, i);
    const start = i;
    const end = i + units;
    const byteStart = byte;
    const byteEnd = byte + utf8Len(raw);
    i = end;
    byte = byteEnd;
    if (isIgnored(raw)) {
      if (open && tokens.length) {
        const last = tokens[tokens.length - 1];
        if (last.kind === DIGITS) {
          if (raw === 0x20e3) last.flags |= KEYCAP;
          last.end = end;
          last.byteEnd = byteEnd;
        }
      }
      continue;
    }
    if (isWhitespace(raw)) {
      space = true;
      if (raw === 0x0a || raw === 0x0d || raw === 0x2028 || raw === 0x2029) newline = true;
      open = false;
      continue;
    }
    // Fullwidth ASCII forms as their ASCII characters.
    const c = raw >= 0xff01 && raw <= 0xff5e ? raw - 0xfee0 : raw;
    const d = digit(raw);
    let kind;
    if (d) kind = DIGITS;
    else if (isHan(c)) kind = HAN;
    else if (isAlphabetic(c) || (open && c >= 0x300 && c <= 0x36f)) kind = WORD;
    else kind = PUNCT;
    const last = tokens.length ? tokens[tokens.length - 1] : null;
    const grows = open && (kind === WORD || kind === DIGITS) && last !== null && last.kind === kind;
    let token = last;
    if (!grows) {
      token = { kind, text: "", start, end, byteStart, byteEnd, space, newline, flags: 0, ascii: true };
      tokens.push(token);
    }
    token.end = end;
    token.byteEnd = byteEnd;
    if (d) {
      token.flags |= d[1];
      token.text += String.fromCharCode(0x30 + d[0]);
    } else if (kind === WORD) {
      token.text += lower(c);
    } else {
      token.text += String.fromCodePoint(c);
    }
    if (raw >= 0x80) token.ascii = false;
    space = false;
    newline = false;
    open = true;
  }
  return tokens;
}

/** The matching forms of the tokens of a phrase from a rule file. */
export function phrase(text) {
  return tokenize(text).map((token) => token.text);
}
