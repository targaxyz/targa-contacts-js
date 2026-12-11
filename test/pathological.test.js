// Inputs built to make a careless scanner slow: the Rust crate's
// tests/pathological.rs. Every scanner reads each token a bounded number of
// times, so 100 kB of any of these takes milliseconds, and four times the
// input takes about four times as long. The limits leave room for a slow
// machine.

import assert from "node:assert/strict";
import { test } from "node:test";

import { find } from "targa-contacts";

const SIZE = 100_000;
const LIMIT_MS = 2000;

const fill = (piece, size) => piece.repeat(Math.floor(size / piece.length) + 1);

const PIECES = [
  // Runs of one thing.
  "1", "1 ", "12 ", "1-", "1.", "1,", "1, ", "1/", "(1)", "(1) ", "+1", "+1 ", "+", "(", ")", "-", ".", " ", "\n",
  "@", "@a", "a@", "a.", "a.a@", "a@a.", "a@a.a", "a @ a . a ", "a_", "/", ":", "１", "1️⃣", "​",
  // Words the rule files know.
  "at ", "dot ", "at dot ", "a at a dot ", "(at)", "(at", "[dot]", "arroba ", "punto ", "собака ", "点", "艾特",
  "one ", "oh ", "o ", "um ", "double ", "double one ", "twenty ", "twenty-", "hundred ", "nine hundred ", "plus ",
  "plus one ", "一", "加", "加一", "девятьсот ", "treinta y ",
  // App names, invitations and links.
  "wa ", "wa: ", "wa @", "whatsapp ", "whats app ", "add me on ", "add me on whatsapp ", "kik me ", "is ", "id ",
  "id: ", "my ", "on ", "微信", "加我微信", "v信", "t.me/", "t.me/a ", "wa.me/1", "https://", "https://t.me/",
  "api.whatsapp.com/send?", "api.whatsapp.com/send?a=1&", "www.", "call ", "call me ", "order ",
  // Mixtures that keep several scanners busy at once.
  "nine 1 two 555 0100 ", "9 1 2 5 5 5 0 1 0 0 ", "sampleuser at gmail dot com ", "wa: +1 912 555 0100 ",
  "@a_b on telegram ", "912 555 0100 is my whatsapp ", "a.b-c_d@", "1 one (2) two +3 ",
  // JavaScript only: lone surrogates, many emoji, nested brackets.
  "\ud800", "\udc00 ", "😀", "😀 ", "👨‍👩‍👧", "((((", "))))", "[(<{", "(at) (dot) ",
];

// The best of three runs, to keep a busy machine from failing the test.
function time(input) {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    find(input);
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

test("long inputs finish fast", () => {
  for (const piece of PIECES) {
    const input = fill(piece, SIZE);
    const start = performance.now();
    const found = find(input);
    const took = performance.now() - start;
    assert.ok(took < LIMIT_MS, `${JSON.stringify(piece)} repeated took ${took.toFixed(0)} ms`);
    assert.ok(found.length <= input.length);
  }
});

test("time grows in step with length", () => {
  for (const piece of PIECES) {
    // 50 kB and 200 kB: the same ratio as the Rust test, in half the time.
    const small = time(fill(piece, SIZE / 2));
    const large = time(fill(piece, SIZE * 2));
    // Linear is 4 times; quadratic would be 16. Short runs are noisy, so only
    // a clear break of the bound fails.
    const bound = small * 10 + 40;
    assert.ok(large < bound, `${JSON.stringify(piece)}: ${small.toFixed(1)} ms for 50 kB, ${large.toFixed(1)} ms for 200 kB`);
  }
});

test("one long token of each kind", () => {
  for (const c of ["a", "1", "一", ".", "@", "я", "１", "٣", "😀"]) {
    const input = c.repeat(SIZE);
    const start = performance.now();
    find(input);
    assert.ok(performance.now() - start < LIMIT_MS, c);
  }
});
