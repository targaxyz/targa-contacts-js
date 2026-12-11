// Messenger apps: a name next to a handle or number, an invitation phrase
// around a name, the apps' own links, and @handles with no app named.

import { ALIAS, COMMON_WORD, COPULA, CLOSER, CUE_CONTACT, HANDLE_WORD, JOINER, LINK, NAME } from "./rules.js";
import { NEAR_CUE, handleLike } from "./scan.js";
import { DIGITS, HAN, PUNCT, WORD, byteLength, is, isAny } from "./token.js";

// What stands with an app name: { text, reasons, from, to, kind, solid, far }.
const PHONE = "phone";
/** Written with "@". */
const AT_HANDLE = "at_handle";
/** Has digits, "_" or "." among its letters. */
const HANDLE = "handle";
/** A plain word; a handle only by its place in the sentence. */
const PLAIN_WORD = "word";

const NO_REASONS = Object.freeze([]);

// Rust's to_ascii_lowercase: only A to Z change.
const asciiLower = (s) => (/[A-Z]/.test(s) ? s.replace(/[A-Z]+/g, (c) => c.toLowerCase()) : s);

class Reader {
  constructor(scan, runs) {
    this.scan = scan;
    this.runs = runs;
    this.runFrom = new Map();
    this.runTo = new Map();
    runs.forEach((run, i) => {
      this.runFrom.set(run.from, i);
      this.runTo.set(run.to, i);
    });
  }

  phone(index) {
    if (index === undefined) return null;
    const run = this.runs[index];
    if (!run.plausible) return null;
    return {
      text: run.value,
      reasons: run.reasons,
      from: run.from,
      to: run.to,
      kind: PHONE,
      solid: run.level >= 2 || run.value.length >= 10,
      far: false,
    };
  }

  /**
   * The handle or number after an app name, starting at token `at`: "is
   * @name", ": name_92", "id: name", "+1 912 555 0100". `invited` says an
   * invitation phrase came before, which lets a plain last word count.
   */
  after(at, invited, nameEnd) {
    const scan = this.scan;
    const { tokens, rules } = scan;
    const start = at;
    let marked = false;
    let tagged = false;
    // A "?" or "!" was passed: what follows is another sentence.
    let crossed = false;
    let far = false;
    while (at - start < 5) {
      const token = tokens[at];
      if (token === undefined || token.newline) return null;
      if (this.runFrom.has(at)) break;
      let len = rules.is(tokens, at, HANDLE_WORD);
      if (len !== undefined) {
        at += len;
        continue;
      }
      len = rules.is(tokens, at, COPULA);
      if (len !== undefined) {
        marked = true;
        at += len;
      } else if (isAny(token, ",(?!")) {
        crossed ||= isAny(token, "?!");
        far ||= isAny(token, ",?!");
        at += 1;
      } else if (is(token, "@") && scan.glued(at + 1)) {
        tagged = true;
        at += 1;
        break;
      } else {
        break;
      }
    }
    const value = this.phone(this.runFrom.get(at));
    if (value) return { ...value, far };
    // "wx123": one word, not a name and a handle.
    if (at === nameEnd && scan.glued(at) && at > 0 && tokens[at - 1].kind === WORD) return null;
    const found = scan.handle(at);
    if (!found) return null;
    const [handle, to] = found;
    if (byteLength(handle) < 2 || !/[A-Za-z]/.test(handle)) return null;
    let kind;
    if (tagged) {
      kind = AT_HANDLE;
    } else if (handleLike(handle)) {
      kind = HANDLE;
    } else {
      // A plain word. It is a handle when it was introduced ("is", ":") or
      // follows an invitation, is not a word the rule files know, and the
      // sentence does not simply go on after it.
      let known = false;
      for (let i = at; i < to; i++) if (rules.knows(tokens[i])) known = true;
      const t = tokens[to];
      let goesOn = false;
      if (t !== undefined) {
        const word = (t.kind === WORD || t.kind === HAN) && scan.starts(to) === 0;
        goesOn = !t.newline && (word || (isAny(t, "'’") && !t.space));
      }
      if (byteLength(handle) < 3 || known || goesOn || !(marked || (invited && !crossed))) return null;
      kind = PLAIN_WORD;
    }
    return { text: handle, reasons: NO_REASONS, from: at, to, kind, solid: true, far };
  }

  /**
   * The number or @handle before an app name that starts at token `at`: "912
   * 555 0100 is my whatsapp", "@anna_92_demo on telegram". Gives [value, whether
   * joining words stood between], or null.
   */
  before(at) {
    const scan = this.scan;
    const { tokens, rules } = scan;
    const start = at;
    while (at > 0 && start - at < 3) {
      const token = tokens[at - 1];
      const joiner = isAny(token, "(-:,") || rules.is(tokens, at - 1, JOINER) === 1;
      if (!joiner || tokens[at].newline) break;
      at -= 1;
    }
    const joined = at < start;
    const value = this.phone(this.runTo.get(at));
    if (value) return [value, joined];
    // Walk back over a handle to its "@", or to its start when joining words
    // stand between: "anna_k_demo on telegram".
    let from = at;
    while (from > 0 && at - from < 40) {
      const token = tokens[from - 1];
      if (from < at && tokens[from].space) return null;
      if (is(token, "@")) {
        const found = scan.handle(from);
        if (!found) return null;
        const [handle, to] = found;
        const free = from < 2 || tokens[from - 1].space || tokens[from - 2].kind === PUNCT;
        if (!(to === at && free)) return null;
        return [{ text: handle, reasons: NO_REASONS, from: from - 1, to, kind: AT_HANDLE, solid: true, far: false }, joined];
      }
      const part = token.kind === WORD || token.kind === DIGITS || isAny(token, "_.-");
      if (!part || token.space || from === 1) {
        // The start of a word: a handle when it looks like one.
        const first = part ? from - 1 : from;
        const found = scan.handle(first);
        if (!found) return null;
        const [handle, to] = found;
        const free = first === 0 || tokens[first].space;
        if (!(to === at && free && joined && first < at && handle.includes("_"))) return null;
        return [{ text: handle, reasons: NO_REASONS, from: first, to, kind: HANDLE, solid: true, far: false }, joined];
      }
      from -= 1;
    }
    return null;
  }

  /** The candidate for the app name at tokens `at..end`, or null. */
  named(at, end, app, cls, verb) {
    const scan = this.scan;
    const tokens = scan.tokens;
    // Part of a link, a handle or a host name: not a name in a sentence.
    if (at > 0 && scan.glued(at) && isAny(tokens[at - 1], "@./\\_-")) return null;
    if (scan.glued(end) && isAny(tokens[end], "./_") && scan.glued(end + 1)) return null;
    let invitation = scan.rules.invitation(tokens, at, end, verb);
    let from = invitation ? invitation.from : at;
    let to = invitation ? invitation.to : end;
    const soft = invitation !== null && invitation.soft;
    // Only a plain request ("add me on ...", "kik me") lets a plain last word
    // be the handle, and not across a question mark.
    const direct = invitation !== null && (!invitation.soft || invitation.verb);
    let invited = direct && !isAny(tokens[to - 1], "?!");
    let joined = false;
    let value = this.after(to, invited, end);
    // "anna_k_demo on telegram, 912 555 0100 (whatsapp)": what stands right before
    // the name is closer than what follows a comma.
    if (value === null || value.far) {
      const found = this.before(from);
      if (found) {
        const [before, withWords] = found;
        // "2025550123 line": a common word needs joining words.
        if (withWords || (value === null && (cls !== COMMON_WORD || invited))) {
          joined = true;
          value = before;
        }
      }
    }
    if (value === null && (invitation !== null || cls === NAME)) {
      // "better on signal, more private, my number +34 757 555 090".
      value = this.nearby(to);
      joined ||= value !== null;
    }
    const common = cls === COMMON_WORD;
    const afterAll = value === null ? to : Math.max(value.to, to);
    if (soft && this.goesOn(afterAll) && (value === null || value.kind === PLAIN_WORD)) {
      // "do you have whatsapp installed", "telegram me gusta": the words after
      // make it another sentence.
      invitation = null;
      from = at;
      to = end;
      if (value !== null && value.kind === PLAIN_WORD) value = null;
    }
    invited = invitation !== null;
    // "Seattle WA 98101-1234": a short code and a weak number say little.
    const loose = !invited && !joined && !this.marked(end);
    if (cls !== NAME && loose && value !== null && !value.solid) return null;
    let level;
    if (value === null) {
      if (!invited) return null;
      level = 2;
    } else if (value.kind === PHONE && common && !invited && !joined && !this.marked(end)) {
      // "hit my line 912 555 0100": the word is not the app.
      return null;
    } else if (value.kind === PHONE || value.kind === AT_HANDLE) {
      level = 3;
    } else if (value.kind === HANDLE) {
      level = common && !invited && !this.marked(end) ? 2 : 3;
    } else {
      level = 2;
    }
    const reasons = ["app_named"];
    if (invited) reasons.push("invitation_phrase");
    let text = "";
    if (value !== null) {
      from = Math.min(from, value.from);
      to = Math.max(to, value.to);
      for (const r of value.reasons) if (r !== "bare_digits" && r !== "plain_number") reasons.push(r);
      text = value.text;
    }
    return {
      label: scan.rules.labels[app],
      value: text,
      start: tokens[from].start,
      end: tokens[to - 1].end,
      byteStart: tokens[from].byteStart,
      byteEnd: tokens[to - 1].byteEnd,
      level,
      reasons,
      rank: 3,
    };
  }

  /**
   * A number, an @handle or "id: name" within ten tokens after an app name,
   * on the same line and before any other app name.
   */
  nearby(to) {
    const scan = this.scan;
    const { tokens, rules } = scan;
    const last = Math.min(to + 10, tokens.length);
    for (let at = to; at < last; at++) {
      const token = tokens[at];
      if (token.newline || rules.find(tokens, at, (w) => (w.t === ALIAS ? true : undefined)) !== undefined) {
        return null;
      }
      const value = this.phone(this.runFrom.get(at));
      if (value && value.solid) return { ...value, far: true };
      const free = at === 0 || token.space || tokens[at - 1].kind === PUNCT;
      if (is(token, "@") && free && scan.glued(at + 1)) {
        const found = scan.handle(at + 1);
        if (!found) return null;
        return { text: found[0], reasons: NO_REASONS, from: at, to: found[1], kind: AT_HANDLE, solid: true, far: true };
      }
      const len = rules.is(tokens, at, HANDLE_WORD);
      if (len !== undefined) {
        // Only "id: name" and "id = name"; "the app is dead" has no handle.
        const t = tokens[at + len];
        if (t !== undefined && isAny(t, ":=")) {
          const found = scan.handle(at + len + 1);
          if (!found) return null;
          const [text, end] = found;
          return byteLength(text) >= 3
            ? { text, reasons: NO_REASONS, from: at, to: end, kind: HANDLE, solid: true, far: true }
            : null;
        }
      }
    }
    return null;
  }

  /**
   * True when the sentence goes on after token `to` with a word that is not
   * one of the closers ("please", "too").
   */
  goesOn(to) {
    const { tokens, rules } = this.scan;
    const t = tokens[to];
    return t !== undefined && !t.newline && (t.kind === WORD || t.kind === HAN) && rules.is(tokens, to, CLOSER) === undefined;
  }

  /** True when the token after an app name introduces a value: "is", ":", "id", "@". */
  marked(at) {
    const { tokens, rules } = this.scan;
    return (
      rules.is(tokens, at, COPULA) !== undefined ||
      rules.is(tokens, at, HANDLE_WORD) !== undefined ||
      (tokens[at] !== undefined && is(tokens[at], "@"))
    );
  }

  /** The candidate for an app link whose fixed part is tokens `at..end`, or null. */
  link(at, end, app, param, ignore) {
    const scan = this.scan;
    const tokens = scan.tokens;
    // "https://", "www." and nothing else may stand right before.
    let from = at;
    if (from >= 2 && scan.glued(from) && is(tokens[from - 1], ".") && !tokens[from - 1].space) {
      if (tokens[from - 2].text !== "www") return null;
      from -= 2;
    }
    if (from > 0 && scan.glued(from)) {
      const scheme =
        from >= 4 &&
        !tokens[from].space &&
        !tokens[from - 1].space &&
        !tokens[from - 2].space &&
        is(tokens[from - 1], "/") &&
        is(tokens[from - 2], "/") &&
        is(tokens[from - 3], ":") &&
        (tokens[from - 4].text === "http" || tokens[from - 4].text === "https");
      if (scheme) {
        from -= 4;
      } else if (
        tokens[from - 1].kind === WORD ||
        tokens[from - 1].kind === DIGITS ||
        isAny(tokens[from - 1], "@.-_")
      ) {
        return null;
      }
    }
    let valueAt = end;
    if (param !== null) {
      // "...?phone=123": find the parameter within the link.
      let found = -1;
      for (let i = end; scan.glued(i) && i - end < 60; i++) {
        if (tokens[i].text === param && scan.glued(i + 1) && is(tokens[i + 1], "=")) {
          found = i + 2;
          break;
        }
      }
      if (found < 0) return null;
      valueAt = found;
    }
    if (!scan.glued(valueAt)) return null;
    while (scan.glued(valueAt) && isAny(tokens[valueAt], "~@")) valueAt += 1;
    const plus = scan.glued(valueAt) && is(tokens[valueAt], "+");
    const handleAt = valueAt + (plus ? 1 : 0);
    if (!scan.glued(handleAt)) return null;
    const found = scan.handle(handleAt);
    if (!found) return null;
    const [handle, to] = found;
    const folded = asciiLower(handle);
    if (ignore.some((word) => asciiLower(word) === folded)) return null;
    return {
      label: scan.rules.labels[app],
      value: (plus ? "+" : "") + handle,
      start: tokens[from].start,
      end: tokens[to - 1].end,
      byteStart: tokens[from].byteStart,
      byteEnd: tokens[to - 1].byteEnd,
      level: 3,
      reasons: ["app_link"],
      rank: 4,
    };
  }

  /** The candidate for an "@" at token `at` that starts a handle, or null. */
  handle(at) {
    const scan = this.scan;
    const tokens = scan.tokens;
    if (!is(tokens[at], "@") || !scan.glued(at + 1)) return null;
    // "sampleuser@gmail.com" is an email, not a handle.
    if (at > 0 && scan.glued(at) && (tokens[at - 1].kind === WORD || tokens[at - 1].kind === DIGITS)) return null;
    const found = scan.handle(at + 1);
    if (!found) return null;
    const [handle, to] = found;
    if (byteLength(handle) < 2 || !/[A-Za-z]/.test(handle)) return null;
    const reasons = ["at_handle"];
    let level = 1;
    if (scan.near(at, to, CUE_CONTACT) === NEAR_CUE) {
      reasons.push("invitation_phrase");
      level = 2;
    }
    return {
      label: "handle",
      value: handle,
      start: tokens[at].start,
      end: tokens[to - 1].end,
      byteStart: tokens[at].byteStart,
      byteEnd: tokens[to - 1].byteEnd,
      level,
      reasons,
      rank: 0,
    };
  }
}

/**
 * Every app candidate and every @handle in the message. `runs` are the number
 * runs already read, so a number next to an app name is taken from there.
 */
export function candidates(scan, runs, messengers, handles) {
  const reader = new Reader(scan, runs);
  const found = [];
  for (let at = 0; at < scan.tokens.length; at++) {
    if (handles) {
      const c = reader.handle(at);
      if (c) found.push(c);
    }
    if (!messengers) continue;
    scan.rules.each(scan.tokens, at, (what, len) => {
      let c = null;
      if (what.t === ALIAS) c = reader.named(at, at + len, what.app, what.cls, what.verb);
      else if (what.t === LINK) c = reader.link(at, at + len, what.app, what.param, what.ignore);
      if (c) found.push(c);
    });
  }
  return found;
}
