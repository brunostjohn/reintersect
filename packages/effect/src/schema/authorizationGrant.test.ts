import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { parseAuthorizationGrant } from "#schema/authorizationGrant";

const CODE = "ac_01JQZX9K2M4N6P8R";
const STATE = "Yk9wZW5BSVN0YXRlVmFsdWU";

describe("parseAuthorizationGrant", () => {
  it("reads a full Anthropic console callback URL", () => {
    const grant = parseAuthorizationGrant(
      `https://console.anthropic.com/oauth/code/callback?code=${CODE}&state=${STATE}`,
    );

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.some(STATE));
    expect(grant.error).toStrictEqual(Option.none());
  });

  it("reads the OpenAI loopback URL the browser is left on", () => {
    const grant = parseAuthorizationGrant(
      `http://localhost:1455/auth/callback?code=${CODE}&state=${STATE}`,
    );

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.some(STATE));
  });

  it("reads params out of a URL fragment when the query has none", () => {
    const grant = parseAuthorizationGrant(`https://example.test/cb#code=${CODE}&state=${STATE}`);

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.some(STATE));
  });

  it("reads a bare query string, with or without the leading ?", () => {
    for (const raw of [`?code=${CODE}&state=${STATE}`, `code=${CODE}&state=${STATE}`]) {
      const grant = parseAuthorizationGrant(raw);

      expect(grant.code).toStrictEqual(Option.some(CODE));
      expect(grant.state).toStrictEqual(Option.some(STATE));
    }
  });

  it("reads Anthropic's code#state blob", () => {
    const grant = parseAuthorizationGrant(`${CODE}#${STATE}`);

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.some(STATE));
  });

  it("treats a lone token as a code with no state", () => {
    const grant = parseAuthorizationGrant(CODE);

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.none());
  });

  it("surfaces a denial rather than reporting a missing code", () => {
    const grant = parseAuthorizationGrant(
      `http://localhost:1455/auth/callback?error=access_denied&state=${STATE}`,
    );

    expect(grant.error).toStrictEqual(Option.some("access_denied"));
    expect(grant.code).toStrictEqual(Option.none());
    expect(grant.state).toStrictEqual(Option.some(STATE));
  });

  it("ignores surrounding whitespace from a sloppy copy", () => {
    const grant = parseAuthorizationGrant(`\n  ${CODE}#${STATE}\t `);

    expect(grant.code).toStrictEqual(Option.some(CODE));
    expect(grant.state).toStrictEqual(Option.some(STATE));
  });

  it("returns nothing for blank input", () => {
    for (const raw of ["", "   ", "\n\t"]) {
      const grant = parseAuthorizationGrant(raw);

      expect(grant.code).toStrictEqual(Option.none());
      expect(grant.state).toStrictEqual(Option.none());
      expect(grant.error).toStrictEqual(Option.none());
    }
  });

  it("does not invent a state from a URL that has none", () => {
    const grant = parseAuthorizationGrant("https://console.anthropic.com/oauth/code/callback");

    expect(grant.code).toStrictEqual(Option.none());
    expect(grant.state).toStrictEqual(Option.none());
  });

  it("falls back to treating unrecognised text as a code, so validation reports the mismatch", () => {
    const grant = parseAuthorizationGrant("i pasted the wrong thing");

    expect(grant.code).toStrictEqual(Option.some("i pasted the wrong thing"));
    expect(grant.state).toStrictEqual(Option.none());
  });
});
