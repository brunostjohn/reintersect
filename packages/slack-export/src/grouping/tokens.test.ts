import { describe, expect, it } from "@effect/vitest";
import { Array, FastCheck, HashSet, Option, Record } from "effect";
import { CHANNEL_ABBREVIATIONS, CHANNEL_PREFIXES, tokenizeChannelName } from "./tokens.ts";

describe("tokenizeChannelName", () => {
  it.each([
    ["payments-web_api.mobile app", ["payments", "web", "api", "mobile", "app"]],
    ["salesEmea", ["sales", "emea"]],
    ["q3planning", ["q", "3", "planning"]],
    ["HTTPServer", ["http", "server"]],
    ["Payments-WEB", ["payments", "web"]],
    ["--payments__web--", ["payments", "web"]],
    ["payments-team", ["payments", "team"]],
    ["constructor", ["constructor"]],
    ["toString", ["to", "string"]],
  ])("splits %s into %j", (name, tokens) => {
    expect(tokenizeChannelName(name)).toEqual({ prefix: Option.none(), tokens });
  });

  it.each([
    ["team-payments", "team", ["payments"]],
    ["teamPayments", "team", ["payments"]],
    ["inc_api-outage", "inc", ["api", "outage"]],
    ["sev1-db", "sev", ["1", "db"]],
    ["announcements", "announcements", ["announcements"]],
    ["team-team", "team", ["team"]],
    ["inc-20240312", "inc", ["inc"]],
    ["team-payments-team", "team", ["payments"]],
  ])("reads %s with prefix %s and tokens %j", (name, prefix, tokens) => {
    expect(tokenizeChannelName(name)).toEqual({ prefix: Option.some(prefix), tokens });
  });

  it.each(Array.fromIterable(CHANNEL_PREFIXES))("strips the %s prefix", (prefix) => {
    expect(tokenizeChannelName(`${prefix}-atlas`)).toEqual({
      prefix: Option.some(prefix),
      tokens: ["atlas"],
    });
  });

  it.each(Record.toEntries(CHANNEL_ABBREVIATIONS))("expands %s to %s", (abbreviation, words) => {
    expect(tokenizeChannelName(`atlas-${abbreviation}`).tokens).toEqual([
      "atlas",
      ...words.split(" "),
    ]);
  });

  it.each([
    ["be-cs", ["backend", "customer", "success"]],
    ["gtm_latam", ["go", "to", "market", "latin", "america"]],
    ["mktg-mkt-marketing", ["marketing"]],
    ["eng-engineering-eng", ["engineering"]],
    ["payments-api-payments", ["payments", "api"]],
  ])("expands and dedupes %s", (name, tokens) => {
    expect(tokenizeChannelName(name).tokens).toEqual(tokens);
  });

  it.each([
    ["offsite-2024", ["offsite"]],
    ["q3-2024-12", ["q", "3", "12"]],
    ["release-123-20240312", ["release", "123"]],
  ])("drops long numbers from %s", (name, tokens) => {
    expect(tokenizeChannelName(name).tokens).toEqual(tokens);
  });

  const vocabulary = FastCheck.oneof(
    FastCheck.constantFrom(...Array.fromIterable(CHANNEL_PREFIXES)),
    FastCheck.constantFrom(...Record.keys(CHANNEL_ABBREVIATIONS)),
    FastCheck.stringMatching(/^[A-Za-z]{1,8}$/),
    FastCheck.stringMatching(/^[0-9]{1,6}$/),
    FastCheck.string({ maxLength: 6 }),
  );

  const nameArbitrary = FastCheck.tuple(
    FastCheck.array(vocabulary, { minLength: 1, maxLength: 5 }),
    FastCheck.constantFrom("-", "_", ".", " ", "--", ""),
  ).map(([words, separator]) => words.join(separator));

  it.prop(
    "never yields empty, duplicate, long numeric or stripped prefix tokens",
    [nameArbitrary],
    ([name]) => {
      const { prefix, tokens } = tokenizeChannelName(name);

      expect(Array.every(tokens, (token) => token.length > 0)).toBe(true);
      expect(Array.every(tokens, (token) => !/[-_.\s]/.test(token))).toBe(true);
      expect(Array.every(tokens, (token) => !/^\p{N}{4,}$/u.test(token))).toBe(true);
      expect(Array.dedupe(tokens)).toEqual(tokens);
      expect(
        Option.match(prefix, {
          onNone: () => true,
          onSome: (stripped) =>
            HashSet.has(CHANNEL_PREFIXES, stripped) &&
            (!tokens.includes(stripped) || tokens.length === 1),
        }),
      ).toBe(true);
    },
  );
});
