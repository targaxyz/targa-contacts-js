// The rule files and the strict reader for them: the Rust crate's unit tests
// in src/lib.rs, src/json.rs and src/token.rs.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import FILES from "../src/data.js";
import { parse, get, items, pairs, strings } from "../src/json.js";
import { Rules } from "../src/rules.js";
import { KEYCAP, STYLED, digit, phrase, tokenize } from "../src/token.js";

test("the rule files load", () => {
  const rules = Rules.load(FILES);
  assert.equal(rules.labels.length, 8);
  assert.ok(FILES.some(([name]) => name === "languages/zh.json"));
});

test("src/data.js is built from data/", () => {
  const dir = new URL("../data/", import.meta.url);
  const names = [
    ...readdirSync(dir).filter((n) => n.endsWith(".json")),
    ...readdirSync(new URL("languages/", dir))
      .filter((n) => n.endsWith(".json"))
      .map((n) => `languages/${n}`),
  ].sort();
  assert.deepEqual(
    FILES,
    names.map((name) => [name, readFileSync(new URL(name, dir), "utf8")]),
    "run npm run build:data",
  );
});

test("bad rule files are refused", () => {
  const apps = '{"version": 1, "apps": [{"label": "x", "names": ["x"]}]}';
  for (const [name, text] of [
    ["apps.json", '{"version": 2, "apps": []}'],
    ["apps.json", '{"version": 1, "apps": [{"label": "phone", "names": ["x"]}]}'],
    ["apps.json", '{"version": 1, "apps": [{"names": ["x"]}]}'],
    ["other.json", '{"version": 1}'],
    ["languages/xx.json", '{"version": 1, "digit": {"one": "1"}}'],
    ["languages/xx.json", '{"version": 1, "digits": {"one": "x"}}'],
    ["languages/xx.json", '{"version": 1, "tens": {"twenty": "20"}}'],
    ["languages/xx.json", '{"version": 1, "invitations": ["add me"]}'],
    ["languages/xx.json", '{"version": 1, "invitations": ["{app}"]}'],
    ["languages/xx.json", '{"version": 1, "phone_cues": [""]}'],
    ["languages/xx.json", '{"version": 1, "phone_cues": "call"}'],
    ["languages/xx.json", "{"],
  ]) {
    const files = name === "apps.json" ? [[name, text]] : [["apps.json", apps], [name, text]];
    assert.throws(() => Rules.load(files), Error, text);
  }
  assert.throws(() => Rules.load([]), /apps.json is missing/);
  assert.ok(Rules.load([["apps.json", apps]]));
  assert.throws(() => Rules.load([["apps.json", '{"version": 1,\n "apps": [1,]}']]), /data\/apps.json: line 2: /);
});

test("the reader reads values", () => {
  const doc = parse(' {"a": [1, -2.5, true, null], "b": {"c": "d\\n\\u00e9\\ud83d\\ude00"}, "e": []} ');
  assert.equal(items(get(doc, "a")).length, 4);
  assert.equal(items(get(doc, "a"))[1], -2.5);
  assert.equal(get(get(doc, "b"), "c"), "d\né😀");
  assert.deepEqual(pairs(doc, "b"), [["c", "d\né😀"]]);
  assert.deepEqual(strings(doc, "e"), []);
  assert.deepEqual(strings(doc, "missing"), []);
  assert.throws(() => strings(doc, "a"));
});

test("the reader refuses bad documents", () => {
  for (const bad of [
    "",
    "{",
    "[1,]",
    '{"a":1,}',
    '{"a":1,"a":2}',
    '"abc',
    '"\\x"',
    '"\\u12"',
    '"\\ud800\\u0041"',
    '"\\ud800"',
    "tru",
    "1 2",
    "{a:1}",
    '"a\tb"',
    "-",
  ]) {
    assert.throws(() => parse(bad), undefined, JSON.stringify(bad));
  }
  assert.throws(() => parse("[".repeat(100_000)), /nested too deeply/);
});

test("the splitter splits by kind", () => {
  assert.deepEqual(phrase("Call ME at 555-0100!"), ["call", "me", "at", "555", "-", "0100", "!"]);
  assert.deepEqual(phrase("加我v信abc123"), ["加", "我", "v", "信", "abc", "123"]);
  assert.deepEqual(phrase("ＡＢＣ＠１２３"), ["abc", "@", "123"]);
});

test("digits of any script", () => {
  assert.deepEqual(phrase("٩١٢ ۵۵۵ ９１２ 𝟗𝟏𝟐"), ["912", "555", "912", "912"]);
  const text = "1️⃣2️⃣3️⃣ x";
  const keycaps = tokenize(text);
  assert.equal(keycaps[0].text, "123");
  assert.equal(keycaps[0].flags, KEYCAP);
  assert.equal(text.slice(keycaps[0].start, keycaps[0].end), "1️⃣2️⃣3️⃣");
  assert.equal(keycaps[0].byteEnd, Buffer.byteLength("1️⃣2️⃣3️⃣"));
  const styled = tokenize("①②③⁴₅");
  assert.equal(styled[0].text, "12345");
  assert.equal(styled[0].flags, STYLED);
  assert.equal(digit("a".codePointAt(0)), null);
  assert.equal(digit("一".codePointAt(0)), null);
});

test("spaces and skipped characters", () => {
  const tokens = tokenize("a​b  c\nd");
  assert.equal(tokens.length, 3);
  assert.equal(tokens[0].text, "ab");
  assert.ok(tokens[1].space && !tokens[1].newline);
  assert.ok(tokens[2].space && tokens[2].newline);
});
