import { describe, expect, it } from "@effect/vitest";
import { Either, Redacted, Schema } from "effect";
import { interactiveHealthUrl, interactiveSocketUrl, VercelPtyExitFrame } from "./interactive";

describe("Vercel PTY frames", () => {
  it("decodes exit frames and rejects mismatched types", () => {
    expect(
      Schema.decodeUnknownEither(Schema.parseJson(VercelPtyExitFrame))('{"type":"exit","code":2}'),
    ).toStrictEqual(Either.right({ type: "exit", code: 2 }));
    expect(
      Either.isLeft(Schema.decodeUnknownEither(VercelPtyExitFrame)({ type: "resize", code: 2 })),
    ).toBe(true);
  });
});

describe("interactive URLs", () => {
  it("health-checks the controller host over https", () => {
    expect(interactiveHealthUrl("wss://sb-123.vercel.run/pty/abc?x=1")).toBe(
      "https://sb-123.vercel.run/health",
    );
  });

  it("appends the url-encoded token without exposing it through the redacted value", () => {
    const token = Redacted.make("a+b/c=d&e");

    expect(interactiveSocketUrl("wss://sb-123.vercel.run/pty", token)).toBe(
      "wss://sb-123.vercel.run/pty?token=a%2Bb%2Fc%3Dd%26e",
    );
    expect(String(token)).not.toContain("a+b");
  });
});
