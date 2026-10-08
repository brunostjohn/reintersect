import { describe, expect, it } from "@effect/vitest";
import { appUrl } from "#utils/appUrl";
import { inviteCodeLink, signInLink } from "#workspaceAccess/links";

describe("inviteCodeLink", () => {
  it("points the auth page at the code", () => {
    expect(inviteCodeLink("K7QF2MXP")).toBe(`${appUrl}/auth?code=K7QF2MXP`);
  });
});

describe("signInLink", () => {
  it("encodes the email into the auth page query", () => {
    expect(signInLink("ana+waitlist@acme.com")).toBe(
      `${appUrl}/auth?email=ana%2Bwaitlist%40acme.com`,
    );
  });

  it("round-trips an email with query characters", () => {
    const url = new URL(signInLink("ana&next=/admin#x@acme.com"));

    expect(url.pathname).toBe("/auth");
    expect(url.hash).toBe("");
    expect([...url.searchParams.keys()]).toStrictEqual(["email"]);
    expect(url.searchParams.get("email")).toBe("ana&next=/admin#x@acme.com");
  });
});
