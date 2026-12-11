#!/bin/sh
# Records the Rust crate's answers in test/rust-parity.json. Needs Rust and
# the repositories targa-contacts-rs and targa-rs next to this one. Build
# output goes to a temporary directory; nothing is written in the Rust
# repositories.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
node "$here/scripts/parity-texts.mjs" "$here/../targa-contacts-rs" > "$work/texts.json"
CARGO_TARGET_DIR="$work/target" cargo run --quiet --release \
  --manifest-path "$here/scripts/rust-dump/Cargo.toml" < "$work/texts.json" > "$here/test/rust-parity.json"
echo "wrote test/rust-parity.json"
