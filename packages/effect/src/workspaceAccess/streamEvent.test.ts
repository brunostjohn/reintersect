import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import { WaitlistStreamEvent } from "#workspaceAccess/streamEvent";

const decode = Schema.decodeUnknownEither(WaitlistStreamEvent, { onExcessProperty: "error" });

describe("WaitlistStreamEvent", () => {
  it.each([
    { _tag: "joined", via: "landing" },
    { _tag: "joined", via: "app" },
    { _tag: "account_created" },
    { _tag: "approved", via: "invite_code", code: "K7QF2MXP" },
    { _tag: "approved", via: "referral", referringWorkspaceName: "Acme" },
    { _tag: "approved", via: "retool", approvedBy: "bruno@reintersect.com" },
    { _tag: "approved", via: "connect" },
    { _tag: "approved", via: "email_domain" },
    { _tag: "approved", via: "open_signup" },
    { _tag: "youre_in_sent" },
    { _tag: "workspace_created", organizationId: "org_1" },
  ])("decodes a $_tag event", (event) => {
    expect(decode({ waitlistId: "wl_1", event })).toStrictEqual(
      Either.right({ waitlistId: "wl_1", event }),
    );
  });

  it("rejects an unknown event tag", () => {
    expect(Either.isLeft(decode({ waitlistId: "wl_1", event: { _tag: "deleted" } }))).toBe(true);
  });

  it("rejects an approval through an unknown route", () => {
    expect(
      Either.isLeft(decode({ waitlistId: "wl_1", event: { _tag: "approved", via: "domain" } })),
    ).toBe(true);
  });

  it("rejects a joined event without its origin", () => {
    expect(Either.isLeft(decode({ waitlistId: "wl_1", event: { _tag: "joined" } }))).toBe(true);
  });
});
