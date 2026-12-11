# targa-contacts (JavaScript)

[![Tests](https://github.com/targaxyz/targa-contacts-js/actions/workflows/test.yml/badge.svg)](https://github.com/targaxyz/targa-contacts-js/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Find attempts to move a conversation off your platform: phone numbers, emails and messenger handles, including the ones written to get past a filter, in JavaScript and TypeScript.

Most romance, investment and job scams start the same way: "let's talk
somewhere else". The contact is rarely written plainly. It comes as "nine 1
two 555 0100", "sampleuser at gmail dot com", "add me on whatsapp", "v信 abc123".
This library reads a message and returns every contact in it with a label,
the contact in plain form, where it sits, how sure it is and why.

It works on plain strings and assumes no platform: chat apps, dating apps,
job boards, marketplaces, comment sections. Honest text is full of numbers
(prices, dates, order numbers), so it is built first of all to stay quiet on
those.

ES modules, TypeScript types included, one dependency
([`targa-finding`](https://github.com/targaxyz/targa-finding-js), the result
type shared by the Targa tools). Node.js 18+, Deno, Bun and browsers. The
JavaScript port of the Rust crate
[`targa-contacts`](https://github.com/targaxyz/targa-contacts-rs): the same
rule files, tokenizer and scanners, and the tests check that both give the
same findings on more than 5,000 texts.

## Install

```sh
npm install targa-contacts
```

It works with pnpm, yarn, Bun and Deno (`npm:targa-contacts`).

## Example

```js
import { find, findWith } from "targa-contacts";

const text = "call me on nine one two 555 0100 or sampleuser (at) gmail (dot) com";
const [phone, email] = find(text);

phone.label;                                 // 'phone'
phone.value;                                 // '9125550100'
phone.confidence;                            // 'high'
phone.reasons.map((r) => r.code);            // ['mixed_digits_and_words', 'invitation_phrase']
text.slice(phone.span.start, phone.span.end); // 'nine one two 555 0100'
email.value;                                 // 'sampleuser@gmail.com'

// An app name and its handle are one finding, labelled with the app.
find("加我微信 abc_123")[0];                  // { label: 'wechat', value: 'abc_123', ... }

// Honest numbers are left alone.
find("order 4471902288317 ships on 2026-12-11 for $1,299.00"); // []

// Your own contacts are never reported.
findWith("Questions? Call 1-800-555-0199 or write to billing@example.com", {
  handles: false,
  minConfidence: "medium",
  allow: { phones: ["+1 800 555 0199"], domains: ["example.com"] },
}); // []
```

## What it finds

`find(text)` returns an array of findings sorted by position, never
overlapping. A finding is a plain object from
[`targa-finding`](https://github.com/targaxyz/targa-finding-js), the same for
every Targa tool:

| Field | Meaning |
|---|---|
| `kind` | Always `"contact"`. |
| `label` | What it is: one of the labels below. |
| `value` | The contact in plain form: a phone number as digits, with a leading "+" when one was written; an email in lower case; a handle without "@"; empty for an invitation that gives no handle. |
| `span` | Where it sits: `start` and `end` are string indices (`text.slice(start, end)`), `byteStart`/`byteEnd` UTF-8 bytes as the Rust crate counts, `charStart`/`charEnd` code points. |
| `confidence` | `"low"`, `"medium"` or `"high"`: see [Confidence](#confidence). |
| `reasons` | Why: `{ code, detail }`, stable codes with one plain sentence each. |

`toRust(finding)` from `targa-finding` gives the exact JSON the Rust crate
writes.

| `label` | What is found |
|---|---|
| `phone` | A phone number in digits ("+1 (912) 555-0100", "912.555.0100"), in words ("nine one two five five five oh one hundred", "double five", "triple 0"), mixed ("nine 1 two 555 0100") or separated digit by digit ("5 5 5 - 0 1 0 0"). Digits of any script (fullwidth, Arabic-Indic and every other Unicode decimal digit), keycap emoji and circled digits. Number words in English, Spanish, Portuguese, Russian and Chinese (一二三, 零 〇, 幺). |
| `email` | An email, plain or disguised: "sampleuser at gmail dot com", "sampleuser(at)gmail(dot)com", "sampleuser [at] gmail [dot] com", "sampleuser @ gmail . com", "s a m p l e @ gmail . com", arroba / punto / ponto, собака / точка, 艾特 / 点. |
| `whatsapp` `telegram` `signal` `wechat` `line` `instagram` `snapchat` `kik` | The app named with a handle or number ("my tg is @name", "wa: +1 912 555 0100", "微信 abc123", "912 555 0100 is my whatsapp"), an invitation ("add me on whatsapp", "加我微信", "напиши в вацап"), or the app's own link (`wa.me/…`, `t.me/…`, `signal.me/#p/…`, `line.me/ti/p/…`, `instagram.com/…`, `snapchat.com/add/…`, `kik.me/…`, `tg://resolve?domain=…`). Names include the slang and short forms people use: wa, tg, ig, insta, snap, sc, wx, vx, v信, 威信, тг, телега, ватсап, zap, wasap. |
| `handle` | An @handle with no app named. |

Reason codes:

| Code | Meaning |
|---|---|
| `plain_number` | Written in a common phone number format. |
| `international_prefix` | Starts with a plus sign and a country code. |
| `bare_digits` | A run of digits as long as a phone number, with nothing else to go on. |
| `digits_as_words` | The digits are written as words. |
| `mixed_digits_and_words` | Digits and number words are mixed. |
| `spaced_digits` | The digits are separated one by one. |
| `emoji_digits` | The digits are keycap emoji or styled characters. |
| `unicode_digits` | The digits are not the ASCII ones. |
| `plain_email` | An email address written plainly. |
| `spelled_out_email` | The @ or a dot is written as a word or in brackets. |
| `spaced_email` | The @ or a dot is set apart with spaces. |
| `spaced_letters` | The letters are spaced out one by one. |
| `app_named` | A messaging app is named next to it. |
| `app_link` | A link in the app's own form. |
| `invitation_phrase` | A phrase asking to call, write or add stands next to it. |
| `at_handle` | A handle that starts with @. |

Codes do not change between releases; the sentences may.

## API

| Function | What it returns |
|---|---|
| `find(text)` | Every contact in `text`, with the default options. |
| `findWith(text, options)` | The same, with options (below). Throws a `TypeError` for a malformed option. |
| `defaultOptions()` | A fresh options object with every default filled in. |
| `labels()` | The labels a finding can carry: `phone`, `email`, `handle`, then one per app. |

Options, every one optional:

| Option | Default | Meaning |
|---|---|---|
| `phones` | `true` | Report phone numbers. |
| `emails` | `true` | Report emails. |
| `messengers` | `true` | Report app names, invitations and app links. When off, a number next to an app name is still a `phone`. |
| `handles` | `true` | Report @handles that name no app. |
| `minConfidence` | `"low"` | Leave out findings below this. |
| `allow` | empty | Your platform's own contacts, never reported: `{ phones, emails, handles, domains }`, arrays of strings. |

The allow list: `phones` in any format (only digits are compared, and a
number matches with or without its country code when seven or more digits
agree from the end); `emails` and `handles` without regard to case, handles
with or without "@" and under every app; `domains` allow every email at the
domain and its subdomains.

## Confidence

| Level | When | What to do with it |
|---|---|---|
| `high` | Honest text almost never looks like this: a number of phone length written with words or digit by digit, an international or bracketed format, a disguised email with a known ending, an app name with a handle or number, an app link. | Safe to act on automatically: hide, hold, warn. |
| `medium` | Likely a contact, but honest text can look like it: a national number in groups with spaces, a seven-digit local number, an invitation that names an app and gives no handle, an @handle after "find me". | Count it as a signal, or send it to review. |
| `low` | Possible: a bare run of ten digits, an @mention, "word at word dot com" with an unknown domain. | Use only together with other signals. |

A phrase such as "call me" or "my number is" next to a number lifts it one
level. A word such as "order", "tracking" or "invoice" before it, or a unit
or currency after it, lowers or removes it. Dates, times, decimals, IP
addresses, numbers with thousands separators, ISBNs, counting ("1 2 3 4 5",
"ten nine eight…") and digits glued to letters ("abc123", "v2") are not
reported at all.

Measured on the Rust crate's four corpora, replayed by `test/corpus.test.js`
(the Rust crate gives the same figures):

| Corpus | Lines | Result |
|---|---|---|
| `innocents.json`: honest messages full of numbers, dates, "at", "dot" and app names | 394 | 0 findings at medium or high, 2 at low |
| `positives.json`: messages that share a contact | 371 (378 contacts) | 100% found, 96.8% at medium or high |
| `innocents_2.json` | 276 | 0 findings at medium or high, 0 at low |
| `positives_2.json` | 232 (234 contacts) | 95.3% found, 94.4% at medium or high |

The rules were tuned on the first pair; the second was written afterwards by
someone who had not seen them. Expect something between the two on text of
your own.

## Limits

- **Input length.** There is no cap: the scanners read each token a bounded
  number of times, so the time grows in step with the length of the text
  (about 0.1 to 0.2 seconds per 100 kB on a laptop for the worst inputs in
  `test/pathological.test.js`). Cap the text yourself if you need a fixed
  bound. Inside a text, as in the Rust crate: a phone number has 7 to 15
  digits and a run of more than 40 digits is no number; a handle has at most
  32 characters; an email name at most 64; a domain at most five labels.
- **A contact split across messages.** It reads one string at a time.
- **Homophones and filler.** "for" for 4, "ate" for 8, and words between the
  groups ("area code 617 then triple five then…") end the number.
- **Disguised app names.** "w h a t s a p p", "sn@p", a link spelled out as
  "t dot me slash name". Look-alike letters (Cyrillic "а" in a Latin word)
  are not undone either; run
  [targa-unmask](https://github.com/targaxyz/targa-unmask-js) first if you
  need that, and note that spans then refer to the unmasked text.
- **Names that are ordinary words.** "signal" and "line" count as apps only
  with an invitation ("text me on signal") or a marked handle ("line id:
  name"). "hit my line 912 555 0100" is a `phone`.
- **A plain word as a handle.** "snap: anna" and "kik me anna" are found at
  medium confidence; "my telegram is down" is told apart by word lists, which
  cannot be complete.
- **Images, QR codes, voice.** Text only.
- **Other languages.** Number words, "at"/"dot" words and invitations exist
  for English, Spanish, Portuguese, Russian and Chinese. Digits, plain
  emails, app names and links work in any language.
- **Numbers are not validated.** There is no per-country numbering plan: the
  value is the digits as written. A placeholder such as "123-456-7890" is
  reported; a bare "1234567890" or digits that count up one by one are not.
- **Compound number words** in Spanish and Portuguese beyond tens
  ("seiscientos cincuenta y cinco") give the wrong digits.
- **Wrong label.** "whatsapp is down, call 912 555 0100" is reported as
  `whatsapp` with that number: the number is right, the app is a guess.
- **Honest text that looks like a contact.** Ten spaced digits that are not
  a phone number (digits of pi) come out as `high`. A ten-digit order number
  with no word such as "order" near it comes out as `low`.
- **Emails in honest text are still emails.** "write to support@example.com"
  is reported; put your own addresses and domains in the allow list.
- **Lone surrogates.** A JavaScript string can hold half of a surrogate
  pair, which a Rust string cannot; it is read as U+FFFD.
- **Letters and white space** are told apart with your JavaScript engine's
  Unicode tables (`\p{Alphabetic}`, `\p{White_Space}`), so a letter added in
  a very recent Unicode version depends on the engine version.

## Alternatives

- [`libphonenumber-js`](https://www.npmjs.com/package/libphonenumber-js)
  (a port of Google's libphonenumber) parses, validates and formats phone
  numbers written in digits, with per-country numbering plans, and can find
  them in text. Choose it when you have a number and need to know whether it
  is valid, its country or its E.164 form. Number words, digits spaced out to
  dodge a filter, emails and messenger handles are outside its scope. The two
  fit together: find here, validate there.
- [`linkifyjs`](https://www.npmjs.com/package/linkifyjs) finds URLs and
  plainly written email addresses. It does not read "sampleuser at gmail dot com".
- This library finds contacts as people write them when they do not want a
  filter to see them, names the messenger, and says how sure it is.

## Rule files

The rules are data: `data/apps.json`, `data/email.json` and one file per
language under `data/languages/`, the Rust crate's files as they are (its
README describes the format). `npm run build:data` checks them with the same
strict loader the package uses and bundles them into `src/data.js`, so no
file system is needed at run time. To take new rules from the Rust crate:
`node scripts/build-data.mjs ../targa-contacts-rs/data && npm test`.

`test/rust-parity.json` holds the Rust crate's answers for every corpus
line, every string in its tests, tricky strings and seeded random mixtures
(`sh scripts/make-parity.sh`, which needs Rust and the Rust repositories next
to this one).

## Unicode data

`src/token.js` holds a table of the Unicode decimal digit blocks, from the
Unicode Character Database, **Unicode version 16.0.0**, © Unicode, Inc., used
under the Unicode License v3 ([LICENSE-UNICODE](LICENSE-UNICODE)).

## License

MIT, see [LICENSE](LICENSE). Unicode data under the Unicode License v3, see
[LICENSE-UNICODE](LICENSE-UNICODE).

Built and used by [Targa](https://targa.dev)
