const assert = require("node:assert/strict");
const test = require("node:test");
const { runInNewContext } = require("node:vm");
const transformer = require("./paraglideTransformer.cjs");

const OPTIONS = { configString: "{}", instrument: false };

test("generated message imports and namespace exports retain their values", () => {
  const source =
    'import { greeting } from "./message.js"; export * as m from "./message.js"; export const text = greeting();';
  const message = { greeting: () => "Hello" };
  const exports = {};
  const { code } = transformer.process(source, "/copy/paraglide/messages.js");

  runInNewContext(code, { exports, require: () => message });
  assert.equal(exports.text, "Hello");
  assert.equal(exports.m.greeting(), "Hello");
});

test("cache keys distinguish source contents and module paths", () => {
  const key = transformer.getCacheKey("export const text = 'Hello'", "/copy/a.js", OPTIONS);

  assert.equal(key, transformer.getCacheKey("export const text = 'Hello'", "/copy/a.js", OPTIONS));
  assert.notEqual(
    key,
    transformer.getCacheKey("export const text = 'Goodbye'", "/copy/a.js", OPTIONS),
  );
  assert.notEqual(
    key,
    transformer.getCacheKey("export const text = 'Hello'", "/copy/b.js", OPTIONS),
  );
});

test("coverage and configuration changes invalidate cached transforms", () => {
  const key = transformer.getCacheKey("export const value = 1", "/copy/a.js", OPTIONS);

  assert.notEqual(
    key,
    transformer.getCacheKey("export const value = 1", "/copy/a.js", {
      ...OPTIONS,
      instrument: true,
    }),
  );
  assert.notEqual(
    key,
    transformer.getCacheKey("export const value = 1", "/copy/a.js", {
      ...OPTIONS,
      configString: '{"collectCoverage":true}',
    }),
  );
});
