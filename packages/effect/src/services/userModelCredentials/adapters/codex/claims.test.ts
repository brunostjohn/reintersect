import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import { readCodexIdentity } from "./claims";
import { AUTH_CLAIM } from "./constants";

const idToken = (claims: unknown) =>
  `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

describe("readCodexIdentity", () => {
  it("decodes validated identity claims", () => {
    expect(
      readCodexIdentity(
        idToken({
          email: "person@example.com",
          [AUTH_CLAIM]: { chatgpt_account_id: "account-1" },
        }),
      ),
    ).toEqual({
      accountId: "account-1",
      email: "person@example.com",
    });
  });

  it.each([undefined, "invalid", "header.not-json.signature", idToken({ email: 42 })])(
    "returns an anonymous identity for an invalid token",
    (token) => {
      expect(readCodexIdentity(token)).toEqual({ accountId: null, email: null });
    },
  );
});
