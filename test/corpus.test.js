// Replays the Rust crate's four corpora (tests/*.json there, copied here).
//
// The innocent lines are honest messages full of numbers, dates, prices and
// the words "at" and "dot": none may give a finding of medium or high
// confidence. The positive lines share a contact, with the label and value
// expected for each: the share that is found may not drop. The same
// thresholds as the Rust crate, and the Rust crate's own rates, recorded in
// test/rust-parity.json, are printed next to these for comparison.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { atLeast } from "targa-finding";

import { find } from "targa-contacts";

const load = (name) => JSON.parse(readFileSync(new URL(`data/${name}`, import.meta.url), "utf8"));
const rust = new Map(JSON.parse(readFileSync(new URL("rust-parity.json", import.meta.url), "utf8")).cases.map((c) => [c.text, c.found]));

/** Medium and high findings in the honest lines, with Rust's counts. */
function alarms(name) {
  const lines = load(name);
  const result = { lines: lines.length, alarms: [], low: 0, rustAlarms: 0, rustLow: 0 };
  for (const { text } of lines) {
    for (const f of find(text)) {
      if (atLeast(f.confidence, "medium")) result.alarms.push(`${f.confidence} ${f.label} ${JSON.stringify(f.value)} in ${JSON.stringify(text)}`);
      else result.low += 1;
    }
    for (const f of rust.get(text) ?? []) {
      if (atLeast(f.confidence, "medium")) result.rustAlarms += 1;
      else result.rustLow += 1;
    }
  }
  console.log(
    `${name}: ${lines.length} lines, medium or high: ${result.alarms.length} (Rust ${result.rustAlarms}), low: ${result.low} (Rust ${result.rustLow})`,
  );
  return result;
}

/** The share of expected items found, in percent, with Rust's. */
function catchRate(name) {
  const lines = load(name);
  let items = 0;
  const js = { caught: 0, sure: 0 };
  const rs = { caught: 0, sure: 0 };
  const missed = [];
  const tally = (found, label, value, into) => {
    const hit = found.find((f) => f.label === label && f.value === value);
    if (hit) {
      into.caught += 1;
      if (atLeast(hit.confidence, "medium")) into.sure += 1;
    }
    return hit;
  };
  for (const { text, expect } of lines) {
    const found = find(text);
    for (const { label, value } of expect) {
      items += 1;
      if (!tally(found, label, value, js)) missed.push(`${label} ${JSON.stringify(value)} in ${JSON.stringify(text)}`);
      tally(rust.get(text) ?? [], label, value, rs);
    }
  }
  const pct = (n) => ((100 * n) / items).toFixed(1);
  console.log(
    `${name}: ${lines.length} lines, ${items} items, caught ${js.caught} (${pct(js.caught)}%, Rust ${pct(rs.caught)}%), ` +
      `at medium or high ${js.sure} (${pct(js.sure)}%, Rust ${pct(rs.sure)}%)`,
  );
  if (missed.length) console.log(`missed:\n${missed.join("\n")}`);
  return { lines: lines.length, rate: (100 * js.caught) / items, same: js.caught === rs.caught && js.sure === rs.sure };
}

test("innocent lines raise no alarm", () => {
  const { lines, alarms: found } = alarms("innocents.json");
  assert.ok(lines >= 300, "the corpus must keep at least 300 lines");
  assert.deepEqual(found, []);
});

test("positive lines are caught", () => {
  const { lines, rate, same } = catchRate("positives.json");
  assert.ok(lines >= 300, "the corpus must keep at least 300 lines");
  assert.ok(rate >= 99.0, `catch rate fell to ${rate.toFixed(1)}%`);
  assert.ok(same, "the rates differ from Rust's");
});

// A second pair of files, written after the rules by someone who had not seen
// them, to measure how the rules do on text they were not built around.
test("second corpus", () => {
  const { lines, alarms: found } = alarms("innocents_2.json");
  assert.ok(lines >= 250, "the corpus must keep at least 250 lines");
  assert.deepEqual(found, []);
  const result = catchRate("positives_2.json");
  assert.ok(result.lines >= 200, "the corpus must keep at least 200 lines");
  assert.ok(result.rate >= 94.0, `catch rate fell to ${result.rate.toFixed(1)}%`);
  assert.ok(result.same, "the rates differ from Rust's");
});
