// Every text in test/rust-parity.json gives exactly the findings the Rust
// crate gives: same labels, values, confidence, reasons and byte spans. The
// texts are the corpora, every string in the Rust tests, tricky strings
// (emoji, CJK, other digit scripts, the limits of the scanners) and seeded
// random mixtures. scripts/make-parity.sh records them.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";

import { slice, toRust } from "targa-finding";

import { find, labels } from "targa-contacts";

const fixture = JSON.parse(readFileSync(new URL("rust-parity.json", import.meta.url), "utf8"));

test("labels are Rust's", () => {
  assert.deepEqual(labels(), fixture.labels);
});

test("every finding is Rust's", () => {
  let same = 0;
  const differ = [];
  for (const { text, found } of fixture.cases) {
    const mine = find(text);
    const rust = mine.map(toRust);
    if (isDeepStrictEqual(rust, found)) same += 1;
    else differ.push({ text: text.length > 200 ? `${text.slice(0, 200)}…` : text, js: rust, rust: found });
    // The string-index span covers what the byte span covers.
    for (const f of mine) {
      assert.equal(
        Buffer.from(text, "utf8").subarray(f.span.byteStart, f.span.byteEnd).toString("utf8"),
        slice(text, f.span),
      );
    }
  }
  console.log(`${same} of ${fixture.cases.length} texts give exactly the Rust findings`);
  assert.deepEqual(differ.slice(0, 5), []);
  assert.ok(fixture.cases.length >= 5000);
});
