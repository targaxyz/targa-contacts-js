// What the scanners share: the tokens of one message with the cue words
// marked, and the candidate findings they hand back.
//
// A candidate is { label, value, start, end, byteStart, byteEnd, level,
// reasons, rank }: string indices and UTF-8 byte offsets of its range, level
// 1 low, 2 medium, 3 high (0 is not reported), reason codes in the order
// found, and the rank that decides which of two overlapping candidates wins.

import { CUE, CUE_CONTACT, CUE_EMAIL, CUE_PHONE, NOT_BEFORE } from "./rules.js";
import { DIGITS, HAN, PUNCT, WORD, byteLength, codeAt, is, isAny, isIgnored, tokenize } from "./token.js";

/** Nothing stands around a span. */
export const NOTHING = 0;
/** A phrase that asks for contact stands around it. */
export const NEAR_CUE = 1;
/** A word that says the number is something else stands before it. */
export const NEAR_NOT = 2;

/** The cue kinds that lift a phone number or a handle. */
export const CONTACT_CUES = CUE_PHONE | CUE_CONTACT;
/** The cue kind that lifts an email. */
export const EMAIL_CUES = CUE_EMAIL;

const STOPS = ".!?。;";

/** One message, split into tokens, with what the rule files say about them. */
export class Scan {
  constructor(text, rules) {
    this.text = text;
    this.rules = rules;
    const tokens = tokenize(text);
    this.tokens = tokens;
    /** For each token, the cues that start there. */
    this.cueStart = new Uint8Array(tokens.length);
    /** For each token, the cues that end there. */
    this.cueEnd = new Uint8Array(tokens.length);
    for (let at = 0; at < tokens.length; at++) {
      rules.each(tokens, at, (what, len) => {
        if (what.t === CUE) {
          this.cueStart[at] |= what.bits;
          this.cueEnd[at + len - 1] |= what.bits;
        }
      });
    }
  }

  /** True when the token at `at` exists and has no white space before it. */
  glued(at) {
    const token = this.tokens[at];
    return token !== undefined && !token.space;
  }

  /** The cues that start at token `at`. */
  starts(at) {
    return at < this.cueStart.length ? this.cueStart[at] : 0;
  }

  /**
   * Looks up to three tokens before `from` and after `to` for a cue from
   * `mask`, without crossing the end of a sentence or a line. A word that
   * says "not a phone number" before wins over any cue.
   */
  near(from, to, mask) {
    const tokens = this.tokens;
    let cue = false;
    let at = from;
    for (let i = 0; i < 4; i++) {
      if (at === 0 || tokens[at].newline) break;
      at -= 1;
      if (isAny(tokens[at], STOPS)) break;
      if (mask & CUE_PHONE && this.cueEnd[at] & NOT_BEFORE) return NEAR_NOT;
      if (this.cueEnd[at] & mask) cue = true;
    }
    if (cue) return NEAR_CUE;
    const last = Math.min(to + 4, tokens.length);
    for (let i = to; i < last; i++) {
      const token = tokens[i];
      if (token.newline || isAny(token, STOPS)) break;
      if (this.cueStart[i] & mask) return NEAR_CUE;
    }
    return NOTHING;
  }

  /**
   * The original text of tokens `from..to`, without the characters that take
   * no room (zero-width characters and the like).
   */
  written(from, to) {
    const text = this.text;
    const end = this.tokens[to - 1].end;
    let out = "";
    for (let i = this.tokens[from].start; i < end; ) {
      const [c, units] = codeAt(text, i);
      if (!isIgnored(c)) out += String.fromCodePoint(c);
      i += units;
    }
    return out;
  }

  /**
   * A run of handle characters that starts at token `at`, with nothing
   * between its tokens: letters, digits, `_`, `.` and `-`, all ASCII, at most
   * 32 characters, ending on a letter, digit or `_`. Gives [handle as
   * written, the token after it], or null.
   */
  handle(at) {
    const tokens = this.tokens;
    if (at >= tokens.length) return null;
    let end = at;
    let lastGood = -1;
    while (end < tokens.length) {
      const token = tokens[end];
      if ((end > at && token.space) || end - at >= 40) break;
      let good;
      if (!token.ascii) {
        // "＿" reads as "_" for matching but is not part of a handle.
        good = false;
      } else if (token.kind === WORD || token.kind === DIGITS) {
        good = true;
      } else if (token.kind === PUNCT && is(token, "_")) {
        good = true;
      } else if (token.kind === PUNCT) {
        if (!isAny(token, ".-") || end === at) break;
        end += 1;
        continue;
      } else {
        good = false; // HAN
      }
      if (!good) break;
      end += 1;
      lastGood = end;
    }
    if (lastGood < 0) return null;
    const handle = this.written(at, lastGood);
    return byteLength(handle) <= 32 ? [handle, lastGood] : null;
  }
}

/**
 * True when a handle is more than a plain word: it has a digit, an
 * underscore or a dot next to its letters.
 */
export function handleLike(handle) {
  return /[A-Za-z]/.test(handle) && /[0-9_.]/.test(handle);
}

export { DIGITS, HAN, PUNCT, WORD };
