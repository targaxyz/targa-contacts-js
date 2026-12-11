// The rules read from the files under data/: app names and links, number
// words, "at" and "dot" words, invitation phrases and the words that tell a
// phone number from an order number.
//
// Every phrase is stored as the tokens it is made of, keyed by its first
// token, so looking up what starts at a position in a message is one map
// lookup and a few short comparisons.

import * as json from "./json.js";
import { phrase } from "./token.js";

/** A phrase asking to call or text stands near. */
export const CUE_PHONE = 1;
/** A word for email stands near. */
export const CUE_EMAIL = 2;
/** A phrase asking to add, find or follow stands near. */
export const CUE_CONTACT = 4;
/** A word such as "order" that makes the number after it not a phone number. */
export const NOT_BEFORE = 8;
/** A unit such as "km" that makes the number before it not a phone number. */
export const NOT_AFTER = 16;

/** How sure a name is to mean the app. */
export const NAME = "name";
export const ABBREVIATION = "abbreviation";
export const COMMON_WORD = "common_word";

// What a phrase means: objects { t, ... } with these tags.
export const DIGIT = "digit"; // { digits, weak }
export const TENS = "tens"; // { digit }
export const HUNDREDS = "hundreds"; // { digit }
export const HUNDRED_WORD = "hundred_word";
export const MULTIPLIER = "multiplier"; // { times }
export const CONNECTOR = "connector";
export const PLUS = "plus";
export const AT = "at"; // { strong }
export const DOT = "dot"; // { strong }
export const SYMBOL = "symbol"; // { symbol }
export const CUE = "cue"; // { bits }
export const ALIAS = "alias"; // { app, cls, verb }
export const HANDLE_WORD = "handle_word";
export const COPULA = "copula";
export const JOINER = "joiner";
export const NOT_HANDLE = "not_handle";
export const STOP_LOCAL = "stop_local";
export const CLOSER = "closer";
export const LINK = "link"; // { app, param, ignore }

const LANGUAGE_KEYS = [
  "version",
  "language",
  "digits",
  "weak_digits",
  "tens",
  "hundreds",
  "hundred_words",
  "multipliers",
  "connectors",
  "plus",
  "at_strong",
  "at_weak",
  "dot_strong",
  "dot_weak",
  "symbols",
  "stop_locals",
  "phone_cues",
  "email_cues",
  "contact_cues",
  "not_phone_before",
  "not_phone_after",
  "invitations",
  "soft_invitations",
  "closers",
  "handle_words",
  "copulas",
  "joiners",
  "not_handles",
  "comment",
];

const debug = (s) => JSON.stringify(s);

function digitsOnly(text, max) {
  return text.length > 0 && text.length <= max && /^[0-9]+$/.test(text);
}

function oneDigit(text) {
  return /^[0-9]$/.test(text) ? text : null;
}

// Two meanings are the same: the tag and every field.
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function sameList(want, tokens, from) {
  for (let i = 0; i < want.length; i++) if (want[i] !== tokens[from + i].text) return false;
  return true;
}

/** All rules, ready for matching. */
export class Rules {
  constructor() {
    /** The label of each app, in file order. */
    this.labels = [];
    /** First token -> [{ rest, what }], longest first. */
    this.phrases = new Map();
    this.templates = [];
    /** Templates by the token just before the slot. */
    this.byBefore = new Map();
    /** Templates that start with the slot, by the token just after it. */
    this.byAfter = new Map();
    /** Top-level domains accepted after a written dot. */
    this.tlds = new Set();
    /** Top-level domains accepted after a spoken or spaced dot. */
    this.spokenTlds = new Set();
    /** First labels of well-known mail providers. */
    this.providers = new Set();
  }

  /**
   * Builds the rules from `[name, contents]` pairs with names relative to
   * data/. Throws an Error naming the file and line on any mistake.
   */
  static load(files) {
    const rules = new Rules();
    for (const [name, text] of files) {
      const fail = (e) => {
        throw new Error(`data/${name}: ${e instanceof Error ? e.message : e}`);
      };
      let doc;
      try {
        doc = json.parse(text);
      } catch (e) {
        fail(e);
      }
      if (json.get(doc, "version") !== 1) fail('"version" must be 1');
      try {
        if (name === "apps.json") rules.loadApps(doc);
        else if (name === "email.json") rules.loadEmail(doc);
        else if (name.startsWith("languages/")) rules.loadLanguage(doc);
        else throw "not a known rule file (apps.json, email.json, languages/*.json)";
      } catch (e) {
        fail(e);
      }
    }
    if (rules.labels.length === 0) throw new Error("data/apps.json is missing or names no app");
    for (const entries of rules.phrases.values()) {
      // Longest first, so the first match is the longest one. Stable.
      entries.sort((a, b) => b.rest.length - a.rest.length);
    }
    return rules;
  }

  add(text, what) {
    const tokens = phrase(text);
    if (tokens.length === 0) throw `the phrase ${debug(text)} is empty`;
    const first = tokens.shift();
    let entries = this.phrases.get(first);
    if (!entries) {
      entries = [];
      this.phrases.set(first, entries);
    }
    const equal = (rest) => rest.length === tokens.length && rest.every((t, i) => t === tokens[i]);
    if (!entries.some((e) => equal(e.rest) && same(e.what, what))) {
      entries.push({ rest: tokens, what });
    }
  }

  addAll(doc, key, what) {
    for (const text of json.strings(doc, key)) this.add(text, what);
  }

  loadApps(doc) {
    const apps = json.get(doc, "apps");
    for (const app of apps === undefined ? [] : json.items(apps)) {
      const label = json.get(app, "label");
      if (typeof label !== "string") throw 'an app needs a "label"';
      const plain = label.length > 0 && /^[a-z_]+$/.test(label);
      if (!plain || ["phone", "email", "handle"].includes(label) || this.labels.includes(label)) {
        throw `the label ${debug(label)} is taken or not lower-case letters`;
      }
      const index = this.labels.length;
      this.labels.push(label);
      const verbs = json.strings(app, "verbs");
      for (const [key, cls] of [
        ["names", NAME],
        ["abbreviations", ABBREVIATION],
        ["common_words", COMMON_WORD],
      ]) {
        for (const name of json.strings(app, key)) {
          this.add(name, { t: ALIAS, app: index, cls, verb: verbs.includes(name) });
        }
      }
      const links = json.get(app, "links");
      for (const link of links === undefined ? [] : json.items(links)) {
        const prefix = json.get(link, "prefix");
        if (typeof prefix !== "string") throw 'a link needs a "prefix"';
        const param = json.get(link, "param");
        const ignore = json.strings(link, "ignore").map((s) => s.toLowerCase());
        this.add(prefix, {
          t: LINK,
          app: index,
          param: typeof param === "string" ? param.toLowerCase() : null,
          ignore,
        });
      }
    }
  }

  loadEmail(doc) {
    for (const s of json.strings(doc, "tlds")) this.tlds.add(s.toLowerCase());
    for (const s of json.strings(doc, "spoken_tlds")) this.spokenTlds.add(s.toLowerCase());
    for (const s of json.strings(doc, "providers")) this.providers.add(s.toLowerCase());
  }

  loadLanguage(doc) {
    const unknown = json.members(doc).find(([key]) => !LANGUAGE_KEYS.includes(key));
    if (unknown) throw `unknown key "${unknown[0]}"`;
    for (const [key, weak] of [
      ["digits", false],
      ["weak_digits", true],
    ]) {
      for (const [word, digits] of json.pairs(doc, key)) {
        if (!digitsOnly(digits, 3)) throw `"${key}"."${word}" must be one to three digits`;
        this.add(word, { t: DIGIT, digits, weak });
      }
    }
    for (const [word, d] of json.pairs(doc, "tens")) {
      const digit = oneDigit(d);
      if (digit === null) throw `"tens"."${word}" must be one digit`;
      this.add(word, { t: TENS, digit });
    }
    for (const [word, d] of json.pairs(doc, "hundreds")) {
      const digit = oneDigit(d);
      if (digit === null) throw `"hundreds"."${word}" must be one digit`;
      this.add(word, { t: HUNDREDS, digit });
    }
    for (const [word, d] of json.pairs(doc, "multipliers")) {
      const times = oneDigit(d);
      if (times === null || times < "2" || times > "4") throw `"multipliers"."${word}" must be 2, 3 or 4`;
      this.add(word, { t: MULTIPLIER, times: Number(times) });
    }
    for (const [word, symbol] of json.pairs(doc, "symbols")) {
      if (symbol !== "_" && symbol !== "-" && symbol !== ".") {
        throw `"symbols"."${word}" must be "_", "-" or "."`;
      }
      this.add(word, { t: SYMBOL, symbol });
    }
    for (const [key, what] of [
      ["hundred_words", { t: HUNDRED_WORD }],
      ["connectors", { t: CONNECTOR }],
      ["plus", { t: PLUS }],
      ["at_strong", { t: AT, strong: true }],
      ["at_weak", { t: AT, strong: false }],
      ["dot_strong", { t: DOT, strong: true }],
      ["dot_weak", { t: DOT, strong: false }],
      ["stop_locals", { t: STOP_LOCAL }],
      ["phone_cues", { t: CUE, bits: CUE_PHONE }],
      ["email_cues", { t: CUE, bits: CUE_EMAIL }],
      ["contact_cues", { t: CUE, bits: CUE_CONTACT }],
      ["not_phone_before", { t: CUE, bits: NOT_BEFORE }],
      ["not_phone_after", { t: CUE, bits: NOT_AFTER }],
      ["handle_words", { t: HANDLE_WORD }],
      ["copulas", { t: COPULA }],
      ["joiners", { t: JOINER }],
      ["not_handles", { t: NOT_HANDLE }],
      ["closers", { t: CLOSER }],
    ]) {
      this.addAll(doc, key, what);
    }
    const lines = [
      ...json.strings(doc, "invitations").map((line) => [line, false]),
      ...json.strings(doc, "soft_invitations").map((line) => [line, true]),
    ];
    for (const [line, soft] of lines) {
      const app = line.indexOf("{app}");
      const verbAt = line.indexOf("{verb}");
      let slot;
      let verb;
      if (app >= 0 && verbAt < 0) {
        slot = [app, app + 5];
        verb = false;
      } else if (app < 0 && verbAt >= 0) {
        slot = [verbAt, verbAt + 6];
        verb = true;
      } else {
        throw `the invitation ${debug(line)} needs one {app} or {verb}`;
      }
      const before = phrase(line.slice(0, slot[0]));
      const after = phrase(line.slice(slot[1]));
      if (before.length === 0 && after.length === 0) {
        throw `the invitation ${debug(line)} needs words around the app`;
      }
      const index = this.templates.length;
      const [map, key] =
        before.length > 0 ? [this.byBefore, before[before.length - 1]] : [this.byAfter, after[0]];
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
      }
      list.push(index);
      this.templates.push({ before, after, verb, soft });
    }
  }

  /**
   * Calls `visit(what, len)` with every phrase that starts at token `at` and
   * how many tokens it covers, longest first.
   */
  each(tokens, at, visit) {
    const first = tokens[at];
    if (!first) return;
    const entries = this.phrases.get(first.text);
    if (!entries) return;
    for (const entry of entries) {
      const end = at + 1 + entry.rest.length;
      if (end <= tokens.length && sameList(entry.rest, tokens, at + 1)) visit(entry.what, 1 + entry.rest.length);
    }
  }

  /**
   * The longest phrase starting at token `at` that `pick` accepts (returns
   * anything but undefined for), as [value, len]; undefined when none.
   */
  find(tokens, at, pick) {
    const first = tokens[at];
    if (!first) return undefined;
    const entries = this.phrases.get(first.text);
    if (!entries) return undefined;
    for (const entry of entries) {
      const end = at + 1 + entry.rest.length;
      if (end <= tokens.length && sameList(entry.rest, tokens, at + 1)) {
        const value = pick(entry.what);
        if (value !== undefined) return [value, 1 + entry.rest.length];
      }
    }
    return undefined;
  }

  /** The length in tokens of a phrase with this tag (a meaning with no fields) at `at`; undefined when none. */
  is(tokens, at, tag) {
    const found = this.find(tokens, at, (what) => (what.t === tag ? true : undefined));
    return found === undefined ? undefined : found[1];
  }

  /** True when any phrase at all starts with this token. */
  knows(token) {
    return this.phrases.has(token.text);
  }

  /** The invitation phrase around the app name at tokens `from..to`: { from, to, soft, verb } or null. */
  invitation(tokens, from, to, verb) {
    let best = null;
    const before = from >= 1 ? this.byBefore.get(tokens[from - 1].text) : undefined;
    const after = to < tokens.length ? this.byAfter.get(tokens[to].text) : undefined;
    for (const list of [before, after]) {
      if (!list) continue;
      for (const index of list) {
        const template = this.templates[index];
        if (template.verb && !verb) continue;
        const start = from - template.before.length;
        const end = to + template.after.length;
        if (start < 0 || end > tokens.length) continue;
        if (
          sameList(template.before, tokens, start) &&
          sameList(template.after, tokens, to) &&
          (best === null || end - start > best.to - best.from)
        ) {
          best = { from: start, to: end, soft: template.soft, verb: template.verb };
        }
      }
    }
    return best;
  }
}
