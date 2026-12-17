import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";

async function loadSource(path) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  const code = stripTypeScriptTypes(source);
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { domainOf, emailValue, textValue, parseJson, countryFromNote, hash } =
  await loadSource("../identity.ts");
const { internationalPhone, whatsappNumber } = await loadSource("../../crm/whatsapp.ts");

test("domainOf removes www and lowercases the host with or without a scheme", () => {
  assert.equal(domainOf("https://WWW.Example.TEST:8443/path"), "example.test");
  assert.equal(domainOf(" Shop.Example.TEST/path "), "shop.example.test");
});

for (const [label, value] of [
  ["URL with credentials", "https://fixture:dummy@example.test"],
  ["dotless host", "https://localhost"],
  ["FTP URL", "ftp://example.test"],
  ["empty string", ""],
  ["whitespace", "   "],
  ["non-string", ["example.test"]],
]) {
  test(`domainOf rejects a previously untrusted input (${label})`, () => {
    assert.equal(domainOf(value), null);
  });
}

test("emailValue trims and lowercases the entire address", () => {
  assert.equal(emailValue("  TEST+Tag@Example.TEST "), "test+tag@example.test");
});

test("emailValue rejects invalid addresses", () => {
  for (const value of ["missing-at.test", "a@b", "a@@b.test", "a b@c.test"]) {
    assert.equal(emailValue(value), null, value);
  }
});

test("textValue trims, preserves falsy values as text and maps nullish values to empty text", () => {
  assert.equal(textValue("  two words  "), "two words");
  assert.equal(textValue(0), "0");
  assert.equal(textValue(false), "false");
  assert.equal(textValue(null), "");
  assert.equal(textValue(undefined), "");
});

test("parseJson parses JSON and preserves an existing object by reference", () => {
  const value = { count: 2 };
  assert.deepEqual(parseJson('{"count":2}', {}), value);
  assert.equal(parseJson(value, {}), value);
});

test("parseJson returns the supplied fallback for malformed JSON and null", () => {
  const fallback = { count: 0 };
  assert.equal(parseJson('{"count":', fallback), fallback);
  assert.equal(parseJson(null, fallback), fallback);
});

test("countryFromNote extracts the original country label only from the marked format", () => {
  assert.equal(countryFromNote("Lead Desk kaynak listesi:  Almanya  · test"), "Almanya");
  assert.equal(countryFromNote("Almanya · test"), null);
  assert.equal(countryFromNote("Lead Desk kaynak listesi: Almanya"), null);
  assert.equal(countryFromNote(null), null);
});

test("hash is stable for equal input and changes for different input", () => {
  const digest = hash({ count: 1 });
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(hash({ count: 1 }), digest);
  assert.notEqual(hash({ count: 2 }), digest);
});

const phone = "+900000000000";

test("internationalPhone normalizes +90 and 0090 and removes formatting", () => {
  assert.equal(internationalPhone(phone), phone);
  assert.equal(internationalPhone(" 0090 (000) 000.00-00 "), phone);
});

test("internationalPhone accepts the inclusive 7 and 15 digit limits", () => {
  assert.equal(internationalPhone("+1000000"), "+1000000");
  assert.equal(internationalPhone("+100000000000000"), "+100000000000000");
});

for (const [label, value] of [
  ["local number", "0500 000 00 00"],
  ["six digits", "+100000"],
  ["sixteen digits", "+1000000000000000"],
  ["leading zero", "+090000000000"],
  ["letters", "+90A0000000000"],
]) {
  test(`internationalPhone rejects input with ${label}`, () => {
    assert.equal(internationalPhone(value), null);
  });
}

test("whatsappNumber prioritizes and normalizes the override", () => {
  assert.equal(whatsappNumber(phone, "0090 000 000 00 01"), "+900000000001");
});

test("whatsappNumber uses the phone when the override is absent or empty", () => {
  assert.equal(whatsappNumber(phone), phone);
  assert.equal(whatsappNumber(phone, null), phone);
  assert.equal(whatsappNumber(phone, ""), phone);
});

test("whatsappNumber returns null for a nonempty invalid override even with a valid phone", () => {
  assert.equal(whatsappNumber(phone, "invalid"), null);
  assert.equal(whatsappNumber(phone, "   "), null);
});
