// What the package finds, case by case: the Rust crate's tests/contacts.rs.

import assert from "node:assert/strict";
import { test } from "node:test";

import { atLeast, hasReason, slice } from "targa-finding";

import { defaultOptions, find, findWith, labels } from "targa-contacts";

/** The findings as "label value" strings. */
const found = (text) => find(text).map((f) => `${f.label} ${f.value}`);

function one(text) {
  const all = find(text);
  assert.equal(all.length, 1, `${JSON.stringify(text)} gave ${JSON.stringify(all)}`);
  return all[0];
}

const codes = (f) => f.reasons.map((r) => r.code);

/** No finding of medium or high confidence. */
function quiet(text) {
  const loud = find(text).filter((f) => atLeast(f.confidence, "medium"));
  assert.deepEqual(loud, [], JSON.stringify(text));
}

test("phones in digits", () => {
  for (const [text, value, confidence] of [
    ["+1 (912) 555-0100", "+19125550100", "high"],
    ["(912) 555-0100", "9125550100", "high"],
    ["912-555-0100", "9125550100", "high"],
    ["912.555.0100", "9125550100", "high"],
    ["912/555/0100", "9125550100", "high"],
    ["912 555 0100", "9125550100", "medium"],
    ["+44 7700 900123", "+447700900123", "high"],
    ["07700 900123", "07700900123", "medium"],
    ["+7 912 555-01-07", "+79125550107", "high"],
    ["8 (912) 555-01-07", "89125550107", "high"],
    ["154 0015 4000", "15400154000", "medium"],
    ["06 39 98 56 18", "0639985618", "medium"],
    ["9125550100", "9125550100", "low"],
    ["call me 9125550100", "9125550100", "medium"],
    ["call me on 912 555 0100", "9125550100", "high"],
    ["555-0100", "5550100", "low"],
  ]) {
    const f = one(text);
    assert.deepEqual([f.label, f.value], ["phone", value], text);
    assert.equal(f.confidence, confidence, text);
    assert.equal(f.kind, "contact");
  }
});

test("phones in words and tricks", () => {
  for (const [text, value, code] of [
    ["nine 1 two 555 0100", "9125550100", "mixed_digits_and_words"],
    ["nine one two five five five zero one zero zero", "9125550100", "digits_as_words"],
    ["nine one two five five five oh one oh oh", "9125550100", "digits_as_words"],
    ["nine one two double five five o one double o", "9125550100", "digits_as_words"],
    ["nine one two triple 5 zero one zero zero", "9125550100", "digits_as_words"],
    ["one eight hundred five five five zero one nine nine", "18005550199", "digits_as_words"],
    ["nine twelve, five five five, oh one twenty four", "9125550124", "digits_as_words"],
    ["six4six 555 zero1 two8", "6465550128", "mixed_digits_and_words"],
    ["9 1 2 5 5 5 0 1 0 0", "9125550100", "spaced_digits"],
    ["9-1-2-5-5-5-0-1-0-0", "9125550100", "spaced_digits"],
    ["9.1.2.5.5.5.0.1.0.0", "9125550100", "spaced_digits"],
    ["1️⃣5️⃣4️⃣0️⃣0️⃣1️⃣5️⃣4️⃣0️⃣0️⃣0️⃣", "15400154000", "emoji_digits"],
    ["①⑤④⓪⓪①⑤④⓪⓪⓪", "15400154000", "emoji_digits"],
    ["siete cinco cero, cinco cinco cinco, cero dos tres", "750555023", "digits_as_words"],
    ["más treinta y cuatro 750 555 018", "+34750555018", "mixed_digits_and_words"],
    ["dois zero nove oito sete meia cinco zero um zero quatro", "20987650104", "digits_as_words"],
    ["восемь девятьсот семьдесят 555 ноль один двенадцать", "89705550112", "mixed_digits_and_words"],
    ["плюс семь девять семь ноль пять пять пять ноль один один три", "+79705550113", "digits_as_words"],
    ["幺五四零零一五四零零零", "15400154000", "digits_as_words"],
    ["一五四 0015 四零一一", "15400154011", "mixed_digits_and_words"],
  ]) {
    const f = one(text);
    assert.deepEqual([f.label, f.value], ["phone", value], text);
    assert.ok(hasReason(f, code), `${text}: ${codes(f)}`);
    assert.equal(f.confidence, "high", text);
  }
  // Seven digits is a local number: possible, less sure.
  const short = one("5 5 5 - 0 1 0 0");
  assert.deepEqual([short.value, short.confidence], ["5550100", "medium"]);
});

test("digits of other scripts", () => {
  const fullwidth = one("电话：１５４００１５４０００");
  assert.equal(fullwidth.value, "15400154000");
  assert.ok(hasReason(fullwidth, "unicode_digits"));
  const arabic = one("call ٩١٢٥٥٥٠١٢٩ please");
  assert.equal(arabic.value, "9125550129");
  assert.equal(arabic.confidence, "medium");
});

test("emails", () => {
  for (const [text, value, code] of [
    ["sampleuser@gmail.com", "sampleuser@gmail.com", "plain_email"],
    ["Sample.User+x@Mail.Example.com.", "sample.user+x@mail.example.com", "plain_email"],
    ["sampleuser at gmail dot com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser(at)gmail(dot)com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser [at] gmail [dot] com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser {at} gmail {dot} com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser @ gmail . com", "sampleuser@gmail.com", "spaced_email"],
    ["sampleuser AT gmail DOT com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser@gmail dot com", "sampleuser@gmail.com", "spelled_out_email"],
    ["sampleuser at gmail.com", "sampleuser@gmail.com", "spelled_out_email"],
    ["test dot buyer at yahoo dot com", "test.buyer@yahoo.com", "spelled_out_email"],
    ["sampleuser arroba hotmail punto com", "sampleuser@hotmail.com", "spelled_out_email"],
    ["sampleuser arroba gmail ponto com ponto br", "sampleuser@gmail.com.br", "spelled_out_email"],
    ["sampleuser собака mail точка ru", "sampleuser@mail.ru", "spelled_out_email"],
    ["sampleuser艾特qq点com", "sampleuser@qq.com", "spelled_out_email"],
    ["s a m p l e @ g m a i l . c o m", "sample@gmail.com", "spaced_letters"],
  ]) {
    const f = one(text);
    assert.deepEqual([f.label, f.value], ["email", value], text);
    assert.ok(hasReason(f, code), `${text}: ${codes(f)}`);
    assert.equal(f.confidence, "high", text);
  }
  // An unknown domain behind the bare words "at" and "dot" is less sure.
  assert.equal(one("john dot doe at example dot com").confidence, "medium");
  assert.equal(one("download at example dot com").confidence, "low");
});

test("messengers", () => {
  for (const [text, expected, confidence] of [
    ["add me on whatsapp", "whatsapp ", "medium"],
    ["my tg is @name", "telegram name", "high"],
    ["wa: +1 912 555 0100", "whatsapp +19125550100", "high"],
    ["text me on signal", "signal ", "medium"],
    ["weixin: abc123", "wechat abc123", "high"],
    ["微信 abc123", "wechat abc123", "high"],
    ["加我微信", "wechat ", "medium"],
    ["snap: anna", "snapchat anna", "medium"],
    ["IG @name", "instagram name", "high"],
    ["kik me anna_92_demo", "kik anna_92_demo", "high"],
    ["kik me anna", "kik anna", "medium"],
    ["v信 abc123", "wechat abc123", "high"],
    ["威信abc123", "wechat abc123", "high"],
    ["vx: momo9527，加一下", "wechat momo9527", "high"],
    ["912 555 0100 is my whatsapp", "whatsapp 9125550100", "high"],
    ["@anna_92_demo on telegram", "telegram anna_92_demo", "high"],
    ["line id: mint.tea", "line mint.tea", "high"],
    ["mi insta es @caro.dibuja.demo", "instagram caro.dibuja.demo", "high"],
    ["me chama no zap 20 98765-0126", "whatsapp 20987650126", "high"],
    ["напиши в вацап, пожалуйста", "whatsapp ", "medium"],
    ["тг @roma_it_demo", "telegram roma_it_demo", "high"],
    ["better on signal, more private, my number +34 757 555 090", "signal +34757555090", "high"],
  ]) {
    const f = one(text);
    assert.equal(`${f.label} ${f.value}`, expected, text);
    assert.equal(f.confidence, confidence, text);
    assert.ok(hasReason(f, "app_named"), text);
  }
  assert.ok(hasReason(one("add me on whatsapp"), "invitation_phrase"));
  assert.ok(hasReason(one("wa: nine one two 555 0100"), "mixed_digits_and_words"));
});

test("app links", () => {
  for (const [text, expected] of [
    ["wa.me/19125550100", "whatsapp 19125550100"],
    ["https://api.whatsapp.com/send?phone=447700900567 tap", "whatsapp 447700900567"],
    ["t.me/anna_k_demo", "telegram anna_k_demo"],
    ["https://telegram.me/anna_k_demo", "telegram anna_k_demo"],
    ["tg://resolve?domain=anna_k_demo", "telegram anna_k_demo"],
    ["signal.me/#p/+19125550149", "signal +19125550149"],
    ["line.me/ti/p/~anna99_demo", "line anna99_demo"],
    ["https://www.instagram.com/olive_and_ink_demo/", "instagram olive_and_ink_demo"],
    ["snapchat.com/add/anna.b.demo", "snapchat anna.b.demo"],
    ["kik.me/anna99_demo", "kik anna99_demo"],
  ]) {
    const f = one(text);
    assert.equal(`${f.label} ${f.value}`, expected, text);
    assert.deepEqual(codes(f), ["app_link"], text);
    assert.equal(f.confidence, "high");
  }
  // A post is not a contact, and a look-alike host is not the app.
  assert.deepEqual(find("https://www.instagram.com/p/Cxyz123/ check this reel"), []);
  assert.deepEqual(found("nott.me/anna_k_demo and evilwa.me/123"), []);
});

test("one finding for app and number", () => {
  assert.deepEqual(found("whatsapp +44 7700 900123"), ["whatsapp +447700900123"]);
  assert.deepEqual(found("anna_k_demo on telegram, 912 555 0100 (whatsapp)"), ["telegram anna_k_demo", "whatsapp 9125550100"]);
  assert.deepEqual(found("email test.seller@gmail.com or snap livvy_h_demo"), ["email test.seller@gmail.com", "snapchat livvy_h_demo"]);
  // "line" here is a phone line.
  assert.deepEqual(found("hit my line 912 555 0133"), ["phone 9125550133"]);
});

test("bare handles", () => {
  const lead = one("find me @harbor_lights_demo");
  assert.deepEqual([lead.label, lead.value], ["handle", "harbor_lights_demo"]);
  assert.equal(lead.confidence, "medium");
  assert.deepEqual(codes(lead), ["at_handle", "invitation_phrase"]);
  assert.equal(one("thanks @anna for the help").confidence, "low");
  assert.deepEqual(found("look up @quiet.harbordemo.co"), ["handle quiet.harbordemo.co"]);
});

test("honest numbers", () => {
  for (const text of [
    "order 4471902288317 ships tomorrow",
    "tracking number 880012345672",
    "invoice 2026121100457 attached",
    "the meeting is on 2026-12-11 at 10:30",
    "12/11/2026 or 11.12.2026",
    "from 2019 to 2024, the 2024-2025 season",
    "$1,299.00 or 1 299 000 rubles or 1.234.567",
    "population 24,870,895",
    "192.168.100.200 is the router",
    "version 10.15.7",
    "coordinates 40.7128, -74.0060",
    "ISBN 978-3-16-148410-0 and ISBN 0-306-40615-2",
    "card 4000 1234 5678 9010",
    "one two three go",
    "I have two cats and three dogs",
    "one, two, three, four, five, six, seven, eight",
    "ten nine eight seven six five four three two one liftoff",
    "1 2 3 4 5 6 7 8 9 10",
    "10 9 8 7 6 5 4 3 2 1 happy new year",
    "sudoku row 5 3 4 6 7 8 9 1 2",
    "binary 1011001110",
    "lottery numbers 04 11 23 31 38 07",
    "pages 12 14 16 18 20 22 24",
    "weight 2025550123 kg",
    "https://example.com/item/9125550100?ref=2025550123",
    "file_9125550100.jpg and user_9125550100 and #9125550100",
    "part no. 6ES7214-1AG40-0XB0",
    "uno dos tres cuatro cinco seis siete ocho",
    "tengo dos gatos y tres perros",
    "раз два три, семь раз отмерь",
    "一二三四五六七 二零二四年十二月十一日 三心二意",
    "订单号2026121100457",
    "Seattle WA 98101-1234",
  ]) {
    quiet(text);
  }
});

test("honest words", () => {
  for (const text of [
    "I am at home. Dot the i's",
    "look at gmail",
    "look at gmail dot com for the login page",
    "sign in at the front desk",
    "see you at work. it was fun",
    "I work at google.com as an engineer",
    "I'm at risk. Net loss was 3",
    "my whatsapp is down again",
    "my telegram is not working",
    "telegram is better than signal",
    "I saw it on instagram yesterday",
    "she blocked me on whatsapp",
    "the wifi signal is weak",
    "wait in line 3 please",
    "snap decision",
    "do you have whatsapp installed on this phone",
    "telegram me gusta más que signal",
    "微信支付很方便",
    "我的微信登不上了",
    "whats up bro",
    "call me maybe",
    "we will call you tomorrow",
  ]) {
    quiet(text);
  }
});

test("spans are ranges into the original", () => {
  for (const [text, slices] of [
    ["日本語 call +1 (912) 555-0100 ありがとう", ["+1 (912) 555-0100"]],
    ["ñandú: sampleuser (at) gmail (dot) com, grüße", ["sampleuser (at) gmail (dot) com"]],
    ["😀😀 加我微信 abc_123 吧 😀", ["加我微信 abc_123"]],
    ["号码是1️⃣5️⃣4️⃣0️⃣0️⃣1️⃣3️⃣8️⃣0️⃣1️⃣0️⃣。", ["1️⃣5️⃣4️⃣0️⃣0️⃣1️⃣3️⃣8️⃣0️⃣1️⃣0️⃣"]],
    ["привет, тг @roma_it_demo или почта demo.it@yandex.ru!", ["тг @roma_it_demo", "demo.it@yandex.ru"]],
    ["é wa.me/5520987650121 é", ["wa.me/5520987650121"]],
    ["“nine one two 555 0100” — ok", ["nine one two 555 0100"]],
    ["电话：１５４００１５４０００。", ["１５４００１５４０００"]],
  ]) {
    const all = find(text);
    assert.deepEqual(
      all.map((f) => slice(text, f.span)),
      slices,
      text,
    );
    // The byte offsets are Rust's.
    const bytes = Buffer.from(text, "utf8");
    for (const f of all) {
      assert.equal(bytes.subarray(f.span.byteStart, f.span.byteEnd).toString("utf8"), slice(text, f.span));
      assert.equal([...text].slice(f.span.charStart, f.span.charEnd).join(""), slice(text, f.span));
    }
  }
});

test("sorted and never overlapping", () => {
  const text =
    "wa: +1 912 555 0100, tg @anna_k_demo, sampleuser@gmail.com, 9 1 2 5 5 5 0 1 0 1, t.me/anna_k_demo @other 912-555-0102";
  const all = find(text);
  assert.equal(all.length, 7);
  for (let i = 1; i < all.length; i++) assert.ok(all[i - 1].span.end <= all[i].span.start);
});

test("families can be turned off", () => {
  const text = "wa: +1 912 555 0100, sampleuser@gmail.com, find me @anna_k_demo, 912-555-0102";
  const only = (options) => findWith(text, options).map((f) => f.label);
  const none = { phones: false, emails: false, messengers: false, handles: false };
  assert.deepEqual(only(none), []);
  assert.deepEqual(only({ ...none, phones: true }), ["phone", "phone"]);
  assert.deepEqual(only({ ...none, emails: true }), ["email"]);
  assert.deepEqual(only({ ...none, messengers: true }), ["whatsapp"]);
  assert.deepEqual(only({ ...none, handles: true }), ["handle"]);
  assert.deepEqual(only({}), ["whatsapp", "email", "handle", "phone"]);
  assert.deepEqual(only(defaultOptions()), ["whatsapp", "email", "handle", "phone"]);
  // With messengers off, a number next to an app name is still a phone.
  assert.equal(findWith("wa: +1 912 555 0100", { messengers: false })[0].label, "phone");
});

test("minimum confidence", () => {
  const text = "9125550100 thanks. Or call me on 912 555 0101";
  assert.equal(find(text).length, 2);
  assert.equal(findWith(text, { minConfidence: "medium" }).length, 1);
  assert.equal(findWith(text, { minConfidence: "high" }).length, 1);
  const found = findWith("sampleuser@example.org or +1 912 555 0100", { emails: false, minConfidence: "medium" });
  assert.deepEqual(
    found.map((f) => f.value),
    ["+19125550100"],
  );
});

test("allow list", () => {
  const options = {
    allow: {
      phones: ["+1 (800) 555-0199"],
      emails: ["Help@Example.com"],
      handles: ["@Example_Support"],
      domains: ["example.org"],
    },
  };
  for (const text of [
    "call 1-800-555-0199",
    "call 800 555 0199",
    "wa: +1 800 555 0199",
    "one eight hundred five five five zero one nine nine",
    "help@example.com",
    "help (at) example (dot) com",
    "billing@example.org and x@mail.example.org",
    "t.me/example_support",
    "tg: @EXAMPLE_SUPPORT",
    "find me @example_support",
  ]) {
    assert.deepEqual(findWith(text, options), [], text);
  }
  // Close is not allowed.
  for (const text of ["call 1-800-555-0198", "help@example.net", "x@notexample.org", "t.me/example_support2"]) {
    assert.equal(findWith(text, options).length, 1, text);
  }
  // The README example; partial allow lists and surrounding space are fine.
  const readme = {
    allow: {
      phones: ["+1 800 555 0199"],
      emails: ["help@example.com"],
      handles: ["  @example_support "],
      domains: [".example.com"],
    },
  };
  assert.deepEqual(findWith("Call 1-800-555-0199, write to billing@example.com or t.me/example_support", readme), []);
  assert.deepEqual(findWith("x@mail.example.com", { allow: { domains: ["@example.com"] } }), []);
});

test("options are checked", () => {
  assert.throws(() => find(42), TypeError);
  assert.throws(() => findWith("x", null), TypeError);
  assert.throws(() => findWith("x", { phones: "yes" }), TypeError);
  assert.throws(() => findWith("x", { minConfidence: "Medium" }), TypeError);
  assert.throws(() => findWith("x", { allow: { phones: "123" } }), TypeError);
  assert.throws(() => findWith("x", { allow: { emails: [1] } }), TypeError);
  const options = defaultOptions();
  assert.deepEqual(options, {
    phones: true,
    emails: true,
    messengers: true,
    handles: true,
    minConfidence: "low",
    allow: { phones: [], emails: [], handles: [], domains: [] },
  });
  assert.notEqual(defaultOptions(), options);
});

test("labels and reasons are stable", () => {
  assert.deepEqual(labels(), [
    "phone",
    "email",
    "handle",
    "whatsapp",
    "telegram",
    "signal",
    "wechat",
    "line",
    "instagram",
    "snapchat",
    "kik",
  ]);
  const text = "wa: nine one two 555 0100, a (at) gmail (dot) com, 9 1 2 5 5 5 0 1 0 1";
  for (const f of find(text)) {
    assert.ok(f.reasons.length > 0);
    for (const r of f.reasons) {
      assert.match(r.code, /^[a-z_]+$/);
      assert.ok(r.detail.endsWith("."), r.code);
    }
  }
});

test("invisible characters do not hide or leak", () => {
  // Zero-width characters inside a number, a handle and an email are
  // skipped: the value is clean, the span covers what was written.
  const text = "tg: @an\u200bna_k_demo";
  const handle = one(text);
  assert.equal(handle.value, "anna_k_demo");
  assert.equal(slice(text, handle.span), text);
  assert.equal(one("9\u200b1\u200b2-555-01\u206000").value, "9125550100");
  assert.equal(one("sample\u200buser@gma\u200dil.com").value, "sampleuser@gmail.com");
  for (const f of find("signal.me/#p/1048575-\u200b-x t.me/anna＿k＿demo ｓａｍｐｌｅｕｓｅｒ@gmail.com")) {
    assert.match(f.value, /^[\x00-\x7f]*$/, JSON.stringify(f));
  }
});

test("odd input", () => {
  for (const text of ["", " ", "\n\n", "@", "+", "()", "a@", "@.", "+()", "wa:", "at dot at dot", "\u200b\ufe0f\u20e3"]) {
    assert.deepEqual(find(text), [], JSON.stringify(text));
  }
});

test("lone surrogates read as U+FFFD", () => {
  // A JavaScript string can hold what a Rust string cannot; it is read as
  // the replacement character, and spans stay valid.
  const text = "\ud800 call me 912 555 0100 \udc00 wa: @anna_k_demo \ud83d";
  const all = find(text);
  assert.deepEqual(
    all.map((f) => [f.label, f.value, slice(text, f.span)]),
    [
      ["phone", "9125550100", "912 555 0100"],
      ["whatsapp", "anna_k_demo", "wa: @anna_k_demo"],
    ],
  );
});

test("the README examples", () => {
  const text = "call me on nine one two 555 0100 or sampleuser (at) gmail (dot) com";
  const all = find(text);
  assert.equal(all[0].label, "phone");
  assert.equal(all[0].value, "9125550100");
  assert.equal(all[0].confidence, "high");
  assert.ok(hasReason(all[0], "mixed_digits_and_words"));
  assert.equal(slice(text, all[0].span), "nine one two 555 0100");
  assert.equal(all[1].label, "email");
  assert.equal(all[1].value, "sampleuser@gmail.com");
  const wechat = find("加我微信 abc_123");
  assert.deepEqual([wechat[0].label, wechat[0].value], ["wechat", "abc_123"]);
  assert.deepEqual(find("order 4471902288317 ships on 2026-12-11 for $1,299.00"), []);
  assert.deepEqual(
    findWith("Questions? Call 1-800-555-0199 or write to billing@example.com", {
      handles: false,
      minConfidence: "medium",
      allow: {
        phones: ["+1 800 555 0199"],
        emails: ["help@example.com"],
        handles: ["@example_support"],
        domains: ["example.com"],
      },
    }),
    [],
  );
});
