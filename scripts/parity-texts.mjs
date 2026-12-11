#!/usr/bin/env node
// Writes the texts the parity fixture is made from, as a JSON array on
// stdout: every corpus line, every string in the Rust crate's tests, tricky
// strings and seeded random mixtures of rule words, digits and symbols.
// scripts/make-parity.sh feeds them to the Rust crate and records its answers
// in test/rust-parity.json.
//
//   node scripts/parity-texts.mjs ../targa-contacts-rs > texts.json

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const rust = process.argv[2] ?? "../targa-contacts-rs";
const here = fileURLToPath(new URL("..", import.meta.url));
const texts = [];
const add = (t) => texts.push(t);

for (const name of ["positives.json", "positives_2.json", "innocents.json", "innocents_2.json"]) {
  for (const line of JSON.parse(readFileSync(join(here, "test", "data", name), "utf8"))) add(line.text);
}

// String literals in the Rust tests and sources (not raw strings).
const unescape = (s) =>
  s.replace(/\\(u\{([0-9a-fA-F]+)\}|n|r|t|0|\\|"|')/g, (_, e, hex) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : { n: "\n", r: "\r", t: "\t", 0: "\0", "\\": "\\", '"': '"', "'": "'" }[e],
  );
for (const file of ["tests/contacts.rs", "tests/pathological.rs", "src/lib.rs", "README.md"]) {
  const source = readFileSync(join(rust, file), "utf8");
  for (const m of source.matchAll(/(?<![r#\w])"((?:[^"\\\n]|\\.)*)"/g)) add(unescape(m[1]));
}

// The pathological pieces, repeated to a few thousand characters.
const pieces = [];
for (const m of readFileSync(join(rust, "tests/pathological.rs"), "utf8")
  .split("const PIECES")[1]
  .split("];")[0]
  .matchAll(/"((?:[^"\\]|\\.)*)"/g)) {
  pieces.push(unescape(m[1]));
}
for (const piece of pieces) add(piece.repeat(Math.ceil(3000 / piece.length)));
for (const c of ["a", "1", "一", ".", "@", "я", "１", "٣"]) add(c.repeat(5000));

// Tricky strings: emoji, CJK, other scripts, limits of the scanners.
const tricky = [
  "😀 call 😀 +1 912 555 0100 😀",
  "👨‍👩‍👧 wa: 912 555 0100 👍🏽",
  "🇺🇸 +1 (912) 555-0100 🇬🇧",
  "電話番号は１５４−００１３−５６７８です",
  "我的电话是一五四零零一五四零零零，微信 abc_123",
  "加我ＶＸ：ａｂｃ１２３",
  "ｔ．ｍｅ／ａｎｎａ＿ｋ",
  "Ｗｈａｔｓａｐｐ: +１ ９１２ ５５５ ０１００",
  "𝟗𝟏𝟐 𝟓𝟓𝟓 𝟎𝟏𝟎𝟎",
  "٩١٢ ٥٥٥ ٠١٠٠ واتساب",
  "۹۱۲ ۵۵۵ ۰۱۰۰",
  "९१२ ५५५ ०१००",
  "Ⅸ Ⅰ Ⅱ",
  "ŞİMDİ ARA +1 912 555 0100",
  "İnstagram: @İstanbul_99",
  "ΣΊΓΜΑ σίγμα 912 555 0100",
  "e\u0301mail: sample\u0301user@example.com",
  "́́ 912 555 0100",
  "a­912­555­0100",
  "tg: @anna_k_demo",
  "wa: 912 555 0100",
  "call me 912 555 0100",
  "call me　９１２　５５５　０１００",
  "﻿912-555-0100﻿",
  "1️⃣2️⃣3️⃣ 4️⃣5️⃣6️⃣7️⃣8️⃣9️⃣0️⃣",
  "❶❷❸❹❺❻❼❽❾",
  "⑴⑵⑶ ⒈⒉⒊ ⓵⓶⓷⓸⓹⓺⓻",
  "²³¹⁰⁴⁵⁶⁷⁸⁹ ₀₁₂₃₄₅₆₇₈₉",
  "1".repeat(39),
  "1".repeat(40),
  "1".repeat(41),
  "+" + "1".repeat(15),
  "9 1 2 5 5 5 0 1 0 0 9 1 2 5 5 5 0 1 0 0 9 1 2 5 5 5 0 1 0 0 9 1 2 5 5 5 0 1 0 0 1",
  "@" + "a".repeat(31) + "1",
  "@" + "a".repeat(32) + "1",
  "@" + "a_".repeat(20),
  "t.me/" + "a".repeat(32),
  "t.me/" + "a".repeat(33),
  "a".repeat(64) + "@gmail.com",
  "a".repeat(65) + "@gmail.com",
  "sampleuser@" + "a-".repeat(30) + "b.com",
  "sampleuser@a.b.c.d.e.f.g.example",
  "sampleuser@x" + ".y".repeat(10),
  "a.".repeat(30) + "a@mail.ru",
  "h a n n a h @ g m a i l . c o m " + "x ".repeat(50),
  "(".repeat(50) + "912) 555-0100" + ")".repeat(50),
  "[[[[at]]]] {{{dot}}} <<<at>>>",
  "sampleuser <at> gmail <dot> com",
  "sampleuser (at gmail (dot com",
  "wa.me/+19125550100?text=hi",
  "https://wa.me/19125550100",
  "http://t.me/anna_k_demo",
  "www.instagram.com/anna_k_demo",
  "https://www.t.me/anna_k_demo",
  "tg://resolve?domain=a",
  "api.whatsapp.com/send?text=hi&phone=19125550100",
  "line.me/ti/p/@anna99_demo",
  "signal.me/#p/+1048575",
  "instagram.com/explore/",
  "instagram.com/reel/abc",
  "kik me ?",
  "kik me!",
  "add me on whatsapp?",
  "add me on whatsapp: anna",
  "add me on whatsapp please",
  "do you have whatsapp",
  "do you have whatsapp anna_92_demo",
  "my whatsapp is anna",
  "my whatsapp is down",
  "telegram, 912 555 0100",
  "912 555 0100 (whatsapp)",
  "anna_k_demo - telegram",
  "anna_k_demo: telegram",
  "@anna_k_demo, telegram",
  "x@anna_k_demo telegram",
  "plus one nine one two five five five zero one zero zero",
  "más uno nueve uno dos cinco cinco cinco cero uno cero cero",
  "twenty twenty twenty twenty",
  "nine hundred twelve five hundred fifty five zero one hundred",
  "double double five",
  "triple",
  "double",
  "twenty-three forty-five sixty-seven eighty-nine",
  "oh oh oh oh oh oh oh oh oh",
  "o 1 o 2 o 3 o 4 o 5",
  "1, 2, 3, 4, 5, 6, 7, 8, 9, 0",
  "702,555,0138",
  "702, 555, 0138",
  "+1 912 555 0100 +1 912 555 0101 +1 912 555 0102",
  "C++ 1+1=2 +1",
  "price: $912 555 0100",
  "912 555 0100%",
  "912 555 0100 km",
  "order 912 555 0100",
  "order #912 555 0100",
  "10:30 912-555-0100",
  "v1.912.555.0100",
  "AB-9125550100",
  "\n912\n555\n0100\n",
  "912\r\n555 0100",
  "",
  " ",
  "\t\t",
];
tricky.forEach(add);

// Seeded random mixtures (xorshift), so the fixture is the same every time.
let seed = 0x9e3779b9;
const rand = (n) => {
  seed ^= seed << 13;
  seed >>>= 0;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  seed >>>= 0;
  return seed % n;
};
const vocab = [
  "call", "me", "on", "my", "number", "is", "add", "find", "text", "write", "whatsapp", "wa", "tg", "telegram",
  "signal", "line", "insta", "ig", "snap", "kik", "wechat", "微信", "加我", "v信", "тг", "вацап", "zap", "id",
  ":", "@", "(", ")", "[", "]", "-", ".", ",", "/", "+", "_", "!", "?", "'", "at", "dot", "(at)", "(dot)",
  "arroba", "punto", "ponto", "собака", "точка", "艾特", "点", "gmail", "yahoo", "mail", "qq", "com", "ru", "br",
  "net", "anna", "anna_92_demo", "demo.it", "x", "a", "b", "one", "two", "nine", "five", "oh", "o", "zero", "double",
  "triple", "twenty", "hundred", "uno", "dos", "cinco", "y", "treinta", "один", "два", "девятьсот", "一", "三",
  "八", "零", "幺", "912", "555", "0100", "0", "1", "7", "2024", "12", "07700", "900123", "+1", "+44", "order",
  "km", "$", "€", "%", "#", "t.me/", "wa.me/", "https://", "www.", "instagram.com/", "😀", "１２３", "٩١٢",
  "①②③", "1️⃣", "​", "\n", "please", "too", "do", "you", "have", "the", "and",
];
const seps = [" ", " ", " ", "", "", "\n", ", ", ". ", "-"];
for (let i = 0; i < 3000; i++) {
  const n = 2 + rand(14);
  let t = "";
  for (let j = 0; j < n; j++) t += vocab[rand(vocab.length)] + seps[rand(seps.length)];
  add(t);
}

const unique = [...new Set(texts)];
process.stdout.write(JSON.stringify(unique));
console.error(`${unique.length} texts`);
