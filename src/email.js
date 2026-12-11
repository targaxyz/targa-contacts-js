// Email addresses, plain and written to dodge filters: "sampleuser at gmail
// dot com", "sampleuser(at)gmail(dot)com", "sampleuser @ gmail . com".
//
// The scanner looks for something that can stand for "@", then reads a few
// tokens to the left for the name and a few to the right for the domain. The
// work per "@" is bounded, so the time is linear in the message.

import { AT, DOT, STOP_LOCAL, SYMBOL } from "./rules.js";
import { EMAIL_CUES, NEAR_CUE, handleLike } from "./scan.js";
import { DIGITS, HAN, PUNCT, WORD, byteLength, is, isAny } from "./token.js";

// How an "@" or a "." was written.
/** The symbol, with nothing around it. */
const PLAIN = 0;
/** The symbol, with spaces around it. */
const SPACED = 1;
/** In brackets, or a word that means nothing else: "(at)", "arroba". */
const STRONG = 2;
/** A word that is also an ordinary word: "at", "dot". */
const WEAK = 3;

const OPEN = "([{<";
const CLOSE = { "(": ")", "[": "]", "{": "}", "<": ">" };

// Rust's to_ascii_lowercase: only A to Z change.
const asciiLower = (s) => (/[A-Z]/.test(s) ? s.replace(/[A-Z]+/g, (c) => c.toLowerCase()) : s);
const isLetters = (s) => /^[A-Za-z]*$/.test(s);

class Reader {
  constructor(scan) {
    this.scan = scan;
  }

  /** A mark for `symbol` ("@" or ".") at token `at`: [how it was written, how many tokens it covers], or null. */
  mark(at, symbol) {
    const scan = this.scan;
    const tokens = scan.tokens;
    const token = tokens[at];
    if (token === undefined) return null;
    const tag = symbol === "@" ? AT : DOT;
    const word = (i) => scan.rules.find(tokens, i, (w) => (w.t === tag ? w.strong : undefined));
    if (is(token, symbol)) {
      const tight = at > 0 && !token.space && scan.glued(at + 1);
      return [tight ? PLAIN : SPACED, 1];
    }
    if (isAny(token, OPEN)) {
      const close = CLOSE[token.text[0]];
      let inner;
      const next = tokens[at + 1];
      if (next !== undefined && is(next, symbol)) {
        inner = 1;
      } else {
        const w = word(at + 1);
        if (w === undefined) return null;
        inner = w[1];
      }
      const t = tokens[at + 1 + inner];
      return t !== undefined && is(t, close) ? [STRONG, inner + 2] : null;
    }
    if (token.kind !== WORD && token.kind !== HAN) return null;
    const w = word(at);
    return w === undefined ? null : [w[0] ? STRONG : WEAK, w[1]];
  }

  /**
   * A mark that ends just before token `end`, looking at most four tokens
   * back: the dot or symbol word inside a spelled-out name. [symbol, at] or null.
   */
  markBefore(end) {
    const { tokens, rules } = this.scan;
    const most = Math.min(4, end);
    for (let len = 1; len <= most; len++) {
      const at = end - len;
      const m = this.mark(at, ".");
      if (m) {
        // "sorry. nora" is the end of a sentence, not a spelled dot.
        const stop = is(tokens[at], ".") && !tokens[at].space;
        if (m[1] === len && m[0] !== PLAIN && !stop) return [".", at];
      }
      const symbol = rules.find(tokens, at, (w) => (w.t === SYMBOL ? w.symbol : undefined));
      if (symbol !== undefined && symbol[1] === len) return [symbol[0], at];
    }
    return null;
  }

  /**
   * A piece of a name that ends just before token `end`: letters, digits and
   * `._+-` with nothing between them. Gives its first token, or -1.
   */
  pieceBefore(end) {
    const tokens = this.scan.tokens;
    let from = end;
    let firstGood = -1;
    while (from > 0 && end - from < 24) {
      const token = tokens[from - 1];
      if (from < end && tokens[from].space) break;
      if (!token.ascii) break;
      if (token.kind === WORD || token.kind === DIGITS) firstGood = from - 1;
      else if (!(token.kind === PUNCT && isAny(token, "._+-") && from < end)) break;
      from -= 1;
    }
    return firstGood;
  }

  /** True for a token that is one ASCII letter or digit. */
  single(at) {
    const t = this.scan.tokens[at];
    return t !== undefined && (t.kind === WORD || t.kind === DIGITS) && t.text.length === 1 && t.ascii;
  }

  /**
   * Letters spaced out one by one that end just before token `end`: "h a n n
   * a h". Gives the first token when there are three or more, or -1.
   */
  lettersBefore(end) {
    const tokens = this.scan.tokens;
    let from = end;
    while (from > 0 && end - from < 40 && this.single(from - 1) && (from === end || tokens[from].space)) from -= 1;
    return end - from >= 3 ? from : -1;
  }

  /** Letters spaced out one by one from token `at` on, as one word: [word, the token after them] or null. */
  lettersFrom(at) {
    const tokens = this.scan.tokens;
    let to = at;
    let word = "";
    while (to - at < 40 && this.single(to) && (to === at || tokens[to].space)) {
      word += tokens[to].text;
      to += 1;
    }
    return to - at >= 2 ? [word, to] : null;
  }

  /** The name before the mark at token `at`: [text, first token, letters spaced out] or null. */
  local(at, mark) {
    const scan = this.scan;
    const tokens = scan.tokens;
    if (at === 0 || (mark === PLAIN && tokens[at].space)) return null;
    if (mark !== PLAIN) {
      const from = this.lettersBefore(at);
      if (from >= 0) {
        let local = "";
        for (let i = from; i < at; i++) local += tokens[i].text;
        return [local, from, true];
      }
    }
    let from = this.pieceBefore(at);
    if (from < 0) return null;
    let local = asciiLower(scan.written(from, at));
    // "test dot buyer", "demo guion bajo 92".
    for (let i = 0; i < 3; i++) {
      const m = this.markBefore(from);
      if (!m) break;
      const [symbol, markAt] = m;
      const piece = this.pieceBefore(markAt);
      if (piece < 0) break;
      const part = asciiLower(scan.written(piece, markAt));
      local = part + symbol + local;
      from = piece;
    }
    // "I'm at risk": the "m" is the end of another word.
    const cut = from > 0 && !tokens[from].space && isAny(tokens[from - 1], "'’");
    return byteLength(local) <= 64 && !cut ? [local, from, false] : null;
  }

  /** The domain after token `at`: [label, how its dot was written, the token after it] for each label. */
  domain(at, firstTight) {
    const scan = this.scan;
    const tokens = scan.tokens;
    const labels = [];
    let mark = PLAIN;
    let tight = firstTight;
    while (labels.length < 5) {
      const from = at;
      if (!tight) {
        const letters = this.lettersFrom(at);
        if (letters) {
          labels.push([letters[0], mark, letters[1]]);
          at = letters[1];
          const next = this.mark(at, ".");
          if (!next) break;
          mark = next[0];
          tight = next[0] === PLAIN;
          at += next[1];
          continue;
        }
      }
      while (at < tokens.length) {
        const token = tokens[at];
        const inside = at > from;
        if ((token.space && (inside || tight)) || at - from >= 12) break;
        const good =
          token.ascii && (token.kind === WORD || token.kind === DIGITS || (inside && is(token, "-")));
        if (!good) break;
        at += 1;
      }
      // A label does not end with a hyphen.
      while (at > from && is(tokens[at - 1], "-")) at -= 1;
      if (at === from) break;
      labels.push([asciiLower(scan.written(from, at)), mark, at]);
      const next = this.mark(at, ".");
      if (!next) break;
      mark = next[0];
      tight = next[0] === PLAIN;
      at += next[1];
    }
    return labels;
  }

  /** The email around the "@" mark at token `at`, or null. */
  email(at) {
    const scan = this.scan;
    const { rules, tokens } = scan;
    const m = this.mark(at, "@");
    if (!m) return null;
    const [atMark, atLen] = m;
    const l = this.local(at, atMark);
    if (!l) return null;
    const [local, from, spacedLetters] = l;
    const labels = this.domain(at + atLen, atMark === PLAIN);
    // "look up @quiet.harbordemo": an @ glued to what follows starts a handle,
    // unless a mail provider follows.
    const tag = is(tokens[at], "@") && tokens[at].space && scan.glued(at + 1);
    if (tag && !(labels.length > 0 && rules.providers.has(labels[0][0]))) return null;
    // The longest domain that ends in a top-level domain.
    let cut = null;
    let allPlain = true;
    for (let i = 1; i < labels.length; i++) {
      const [label, mark] = labels[i];
      allPlain = allPlain && mark === PLAIN;
      const letters = label.length >= 2 && isLetters(label);
      const provider = rules.providers.has(labels[0][0]);
      let known;
      if (!allPlain) known = rules.spokenTlds.has(label) || (provider && rules.tlds.has(label));
      else if (atMark === PLAIN) known = letters;
      // "see you @ work.it": only a real ending counts.
      else known = rules.tlds.has(label);
      if (known) cut = [i, allPlain];
    }
    if (cut === null) return null;
    const [last, plainDots] = cut;
    const domain = labels.slice(0, last + 1).map(([label]) => label);
    const to = labels[last][2];
    const marks = [atMark, ...labels.slice(1, last + 1).map(([, mark]) => mark)];
    const reasons = [];
    let level;
    if (atMark === WEAK) {
      const stop = from + 1 === at && rules.is(tokens, from, STOP_LOCAL) !== undefined;
      if (stop || byteLength(local) < 2 || !/[A-Za-z]/.test(local)) return null;
      reasons.push("spelled_out_email");
      const cue = scan.near(from, to, EMAIL_CUES) === NEAR_CUE;
      if (cue) reasons.push("invitation_phrase");
      if (rules.providers.has(domain[0]) || cue) level = 3;
      else if (handleLike(local)) level = 2;
      else level = 1;
    } else if (atMark === PLAIN && plainDots) {
      reasons.push("plain_email");
      level = 3;
    } else {
      if (marks.some((x) => x === STRONG || x === WEAK)) reasons.push("spelled_out_email");
      if (marks.some((x) => x === SPACED)) reasons.push("spaced_email");
      level = 3;
    }
    if (spacedLetters) reasons.push("spaced_letters");
    return {
      label: "email",
      value: `${local}@${domain.join(".")}`,
      start: tokens[from].start,
      end: tokens[to - 1].end,
      byteStart: tokens[from].byteStart,
      byteEnd: tokens[to - 1].byteEnd,
      level,
      reasons,
      rank: 2,
    };
  }
}

/** Every email candidate in the message. */
export function candidates(scan) {
  const reader = new Reader(scan);
  const found = [];
  for (let at = 0; at < scan.tokens.length; at++) {
    const c = reader.email(at);
    if (c) found.push(c);
  }
  return found;
}
