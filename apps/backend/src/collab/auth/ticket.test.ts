import { createHmac } from "node:crypto";
import { describe, expect, it } from "@effect/vitest";
import { Duration, Either, Redacted } from "effect";
import { mintStoryCollabTicket, verifyStoryCollabTicket } from "#collab/auth/ticket";
import { STORY_COLLAB_TICKET_TTL } from "#collab/config";

const SECRET = Redacted.make("ticket-secret");

const NOW = 1_800_000_000_000;

const TTL_MS = Duration.toMillis(STORY_COLLAB_TICKET_TTL);

const CLAIMS = {
  storyId: "stry4k2m9x7",
  memberId: "mem4k2m9x7",
  organizationId: "org4k2m9x7",
  userId: "usr4k2m9x7",
  room: "story/stry4k2m9x7/v/Abc_def-0123456789xyzQ@3",
  schemaFingerprint: "fp4k2m9x7",
};

const mint = (overrides: Partial<typeof CLAIMS> = {}) =>
  mintStoryCollabTicket({ secret: SECRET, now: NOW, ...CLAIMS, ...overrides }).token;

interface ReasonOfOptions {
  readonly token: string;
  readonly now?: number;
  readonly secret?: Redacted.Redacted<string>;
}

const reasonOf = ({ token, now = NOW, secret = SECRET }: ReasonOfOptions) =>
  Either.match(verifyStoryCollabTicket({ secret, token, now }), {
    onLeft: (error) => `${error._tag}:${error.reason}`,
    onRight: () => "valid",
  });

const segmentsOf = (token: string) => token.split(".");

describe("story collab tickets", () => {
  it("round-trips the claims and expires after the ticket TTL", () => {
    const minted = mintStoryCollabTicket({ secret: SECRET, now: NOW, ...CLAIMS });

    expect(minted.expiresAt).toBe(NOW + TTL_MS);
    expect(minted.token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(
      Either.getOrThrow(verifyStoryCollabTicket({ secret: SECRET, token: minted.token, now: NOW })),
    ).toEqual({ ...CLAIMS, expiresAt: NOW + TTL_MS });
  });

  it("rejects a payload swapped in from another ticket", () => {
    const [version, , signature] = segmentsOf(mint());
    const [, foreignPayload] = segmentsOf(mint({ memberId: "mem-intruder" }));

    expect(reasonOf({ token: `${version}.${foreignPayload}.${signature}` })).toBe(
      "StoryTicketInvalidError:signature",
    );
  });

  it("rejects a tampered signature", () => {
    const [version, payload] = segmentsOf(mint());
    const [, , foreignSignature] = segmentsOf(mint({ room: "story/other/v/abc@1" }));

    expect(reasonOf({ token: `${version}.${payload}.${foreignSignature}` })).toBe(
      "StoryTicketInvalidError:signature",
    );
    expect(reasonOf({ token: `${version}.${payload}.` })).toBe("StoryTicketInvalidError:signature");
  });

  it("rejects a ticket signed with another secret", () => {
    expect(reasonOf({ token: mint(), secret: Redacted.make("other-secret") })).toBe(
      "StoryTicketInvalidError:signature",
    );
  });

  it("rejects an expired ticket", () => {
    const token = mint();

    expect(reasonOf({ token, now: NOW + TTL_MS - 1 })).toBe("valid");
    expect(reasonOf({ token, now: NOW + TTL_MS })).toBe("StoryTicketInvalidError:expired");
    expect(reasonOf({ token, now: NOW + TTL_MS + 60_000 })).toBe("StoryTicketInvalidError:expired");
  });

  it("rejects an unknown version and malformed tokens", () => {
    const [, payload, signature] = segmentsOf(mint());

    expect(reasonOf({ token: `v2.${payload}.${signature}` })).toBe(
      "StoryTicketInvalidError:version",
    );
    expect(reasonOf({ token: `${payload}.${signature}` })).toBe(
      "StoryTicketInvalidError:malformed",
    );
    expect(reasonOf({ token: `${mint()}.extra` })).toBe("StoryTicketInvalidError:malformed");
    expect(reasonOf({ token: "" })).toBe("StoryTicketInvalidError:malformed");
  });

  it.each([
    { s: "stry4k2m9x7", x: 1 },
    { s: "s", m: "m", o: "o", u: "u", r: "r", e: NOW + TTL_MS, f: "f", x: "extra" },
    { s: "s", m: "m", o: "o", u: "u", r: "r", e: "soon", f: "f" },
  ])("rejects correctly signed claims that do not match the claims schema", (claims) => {
    const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
    const unsigned = `v1.${payload}`;
    const signature = createHmac("sha256", Redacted.value(SECRET))
      .update(unsigned)
      .digest("base64url");

    expect(reasonOf({ token: `${unsigned}.${signature}` })).toBe("StoryTicketInvalidError:claims");
  });
});
