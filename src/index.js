// Find attempts to move a conversation off a platform.
//
// Most romance, investment and job scams start the same way: "let's talk
// somewhere else". This module reads a message and returns every phone
// number, email address and messenger handle or invitation in it, including
// the ones written to get past a filter: digits as words, digits spaced out,
// "sampleuser at gmail dot com", "add me on whatsapp", wa.me links.
//
// The JavaScript port of the Rust crate targa-contacts: the same rule files,
// the same tokenizer and scanners, the same findings.

import { finding as makeFinding, reason, spans } from "targa-finding";

import * as apps from "./apps.js";
import FILES from "./data.js";
import * as email from "./email.js";
import * as phone from "./phone.js";
import { Rules } from "./rules.js";
import { Scan } from "./scan.js";
import { byteLength, codeAt, digit, isWhitespace } from "./token.js";

let loaded = null;

// The rules, read from the bundled rule files on first use. The build script
// loads the same files with the same code and refuses any error, so this
// does not throw for a published package.
function rules() {
  if (loaded === null) loaded = Rules.load(FILES);
  return loaded;
}

const LEVELS = { low: 1, medium: 2, high: 3 };
const CONFIDENCE = [null, "low", "medium", "high"];

const DETAILS = {
  plain_number: "Written in a common phone number format.",
  international_prefix: "Starts with a plus sign and a country code.",
  bare_digits: "A run of digits as long as a phone number, with nothing else to go on.",
  digits_as_words: "The digits are written as words.",
  mixed_digits_and_words: "Digits and number words are mixed.",
  spaced_digits: "The digits are separated one by one.",
  emoji_digits: "The digits are written as emoji or styled characters.",
  unicode_digits: "The digits are not the plain ASCII ones.",
  invitation_phrase: "A phrase asking to call, write or add stands next to it.",
  app_named: "A messaging app is named next to it.",
  app_link: "A link in the app's own form.",
  plain_email: "An email address written plainly.",
  spelled_out_email: "The @ or a dot is written as a word or in brackets.",
  spaced_email: "The @ or a dot is set apart with spaces.",
  spaced_letters: "The letters are spaced out one by one.",
  at_handle: "A handle that starts with @.",
};

/** Everything on, every confidence, nothing allowed: a fresh object each call. */
export function defaultOptions() {
  return {
    phones: true,
    emails: true,
    messengers: true,
    handles: true,
    minConfidence: "low",
    allow: { phones: [], emails: [], handles: [], domains: [] },
  };
}

function flag(options, key) {
  const value = options[key];
  if (value === undefined) return true;
  if (typeof value !== "boolean") throw new TypeError(`options.${key} must be a boolean`);
  return value;
}

function list(allow, key) {
  const value = allow[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new TypeError(`options.allow.${key} must be an array of strings`);
  return value.map((item) => {
    if (typeof item !== "string") throw new TypeError(`options.allow.${key} must be an array of strings`);
    return item;
  });
}

/** Finds every contact in `text` with the default options. */
export function find(text) {
  return findWith(text, {});
}

/**
 * Finds every contact in `text` with the given options. The findings are
 * sorted by where they start and never overlap. Never throws for a string,
 * and the time taken grows in step with the length of `text`.
 */
export function findWith(text, options = {}) {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  if (options === null || typeof options !== "object") throw new TypeError("options must be an object");
  const phones = flag(options, "phones");
  const emails = flag(options, "emails");
  const messengers = flag(options, "messengers");
  const handles = flag(options, "handles");
  const minConfidence = options.minConfidence ?? "low";
  if (!Object.prototype.hasOwnProperty.call(LEVELS, minConfidence)) {
    throw new TypeError('options.minConfidence must be "low", "medium" or "high"');
  }
  const allowList = options.allow ?? {};
  if (typeof allowList !== "object") throw new TypeError("options.allow must be an object");
  const allow = new Allowed({
    phones: list(allowList, "phones"),
    emails: list(allowList, "emails"),
    handles: list(allowList, "handles"),
    domains: list(allowList, "domains"),
  });

  const scan = new Scan(text, rules());
  const runs = phone.runs(scan);
  let candidates = messengers || handles ? apps.candidates(scan, runs, messengers, handles) : [];
  if (emails) candidates = candidates.concat(email.candidates(scan));
  if (phones) {
    for (const run of runs) {
      const c = phone.candidate(scan, run);
      if (c) candidates.push(c);
    }
  }
  const floor = LEVELS[minConfidence];
  candidates = candidates.filter((c) => c.level >= floor && c.start < c.end && !allow.covers(c));
  // The stronger finding wins where two overlap: an app with its number over
  // the number alone, an email over the handle inside it. Array sort is
  // stable, as Rust's sort_by is.
  candidates.sort(
    (a, b) =>
      b.rank - a.rank ||
      b.level - a.level ||
      b.byteEnd - b.byteStart - (a.byteEnd - a.byteStart) ||
      a.byteStart - b.byteStart,
  );
  // Kept findings never overlap, so a candidate overlaps one exactly when one
  // of the string indices it covers is already taken.
  const taken = new Uint8Array(text.length);
  const kept = [];
  for (const c of candidates) {
    let free = true;
    for (let i = c.start; i < c.end; i++) {
      if (taken[i]) {
        free = false;
        break;
      }
    }
    if (!free) continue;
    taken.fill(1, c.start, c.end);
    kept.push(c);
  }
  kept.sort((a, b) => a.start - b.start);
  const over = spans(text);
  return kept.map((c) => toFinding(c, over));
}

/** The labels a finding can carry: "phone", "email", "handle", then one per app in data/apps.json. */
export function labels() {
  return ["phone", "email", "handle", ...rules().labels];
}

function toFinding(c, over) {
  const seen = [];
  for (const code of c.reasons) if (!seen.includes(code)) seen.push(code);
  return makeFinding("contact", c.label, c.value, {
    span: over.span(c.start, c.end),
    confidence: CONFIDENCE[c.level],
    reasons: seen.map((code) => reason(code, DETAILS[code] ?? "")),
  });
}

// Rust's str::trim: Unicode White_Space at both ends.
function trim(s) {
  let start = 0;
  let end = s.length;
  while (start < end) {
    const [c, units] = codeAt(s, start);
    if (!isWhitespace(c)) break;
    start += units;
  }
  while (end > start) {
    let i = end - 1;
    const low = s.charCodeAt(i);
    if (low >= 0xdc00 && low <= 0xdfff && i > start) {
      const high = s.charCodeAt(i - 1);
      if (high >= 0xd800 && high <= 0xdbff) i -= 1;
    }
    const [c] = codeAt(s, i);
    if (!isWhitespace(c)) break;
    end = i;
  }
  return s.slice(start, end);
}

function trimStart(s, cut) {
  let i = 0;
  while (i < s.length && cut.includes(s[i])) i++;
  return s.slice(i);
}

/** The ASCII digits of a phone number in any format, any digit script. */
function digits(text) {
  let out = "";
  for (let i = 0; i < text.length; ) {
    const [c, units] = codeAt(text, i);
    const d = digit(c);
    if (d) out += String.fromCharCode(0x30 + d[0]);
    i += units;
  }
  return out;
}

/** The allow list in the form it is compared in. */
class Allowed {
  constructor(allow) {
    const lower = (items, cut) => items.map((s) => trimStart(trim(s), cut).toLowerCase()).filter((s) => s.length > 0);
    this.phones = allow.phones.map(digits).filter((p) => p.length > 0);
    this.emails = lower(allow.emails, "");
    this.handles = lower(allow.handles, "@");
    this.domains = lower(allow.domains, "@.");
  }

  covers(c) {
    const value = c.value.toLowerCase();
    if (value.length === 0) return false;
    if (c.label === "email") {
      const domain = value.slice(value.lastIndexOf("@") + 1);
      return (
        this.emails.includes(value) ||
        this.domains.some((d) => domain === d || (domain.endsWith(d) && domain.slice(0, domain.length - d.length).endsWith(".")))
      );
    }
    if (this.handles.includes(value)) return true;
    const number = digits(value);
    return (
      number.length + 1 >= byteLength(value) &&
      number.length >= 7 &&
      this.phones.some((allowed) => {
        const [short, long] = allowed.length <= number.length ? [allowed, number] : [number, allowed];
        return short.length >= 7 && long.endsWith(short);
      })
    );
  }
}
