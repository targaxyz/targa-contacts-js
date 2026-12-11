# Changelog

All notable changes to this package. Versions follow [semantic versioning](https://semver.org).

## 0.1.0 (2026-12-11)

- JavaScript port of targa-contacts 0.1.0 (Rust): `find`, `findWith`,
  `defaultOptions` and `labels`, with the same rule files, tokenizer and
  scanners. Findings are `targa-finding` objects; `toRust` gives exactly the
  Rust crate's JSON, checked on 5,009 texts.
- Phone numbers in digits, in words, mixed, or separated digit by digit, with
  digits of any script, keycap emoji and circled digits; number words in
  English, Spanish, Portuguese, Russian and Chinese.
- Emails, plain and disguised: "at"/"dot" as words or in brackets, spaced
  symbols, spaced letters, and the words used in the five languages.
- Messenger apps (WhatsApp, Telegram, Signal, WeChat, LINE, Instagram,
  Snapchat, Kik): names and short forms with a handle or number, invitation
  phrases, and the apps' own links.
- Options: each family on or off, a minimum confidence, and an allow list of
  the platform's own phone numbers, emails, handles and domains.
- The rule files are bundled as `src/data.js` (no file system needed) and
  checked when it is built.
