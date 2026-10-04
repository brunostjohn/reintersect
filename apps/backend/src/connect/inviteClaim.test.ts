import { describe, expect, it } from "@effect/vitest";
import { ConnectInviteInvalidError } from "@reintersect/effect/errors";
import { CONNECT_INVITE_TTL } from "@reintersect/effect/schema";
import { Duration, Effect, Exit, Option, TestClock } from "effect";
import { createServerTestLayer } from "#__test__/index";
import {
  CONNECT_INVITE_COOKIE,
  claimConnectInvite,
  connectInviteClaimNonce,
  dropConnectInviteClaim,
  hasUsableConnectInviteClaim,
} from "./inviteClaim";
import { joinAsReintersectPeer } from "./join";
import { createHostConnection } from "./peers";
import {
  BRUNO_OWNER_FABIA_MEMBER,
  BRUNO_PAID,
  sandboxBrunoPaid,
  seedHostCircle,
} from "./testFixtures";

const TestLayer = createServerTestLayer({ seed: true });

const NOW = Date.parse("2026-09-28T12:00:00.000Z");

const cookieFor = (nonce: string) => `other=1; ${CONNECT_INVITE_COOKIE}=${nonce}`;

const seedInvite = Effect.gen(function* () {
  const teamId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);

  yield* TestClock.setTime(NOW);

  const created = yield* createHostConnection({ paid: BRUNO_PAID, teamId, backfill: "none" });

  return created.invite.token;
});

describe("connect invite claims", () => {
  it("reads the claim nonce from a cookie header", () => {
    expect(connectInviteClaimNonce(cookieFor("abc"))).toStrictEqual(Option.some("abc"));
    expect(connectInviteClaimNonce("other=1")).toStrictEqual(Option.none());
    expect(connectInviteClaimNonce(undefined)).toStrictEqual(Option.none());
  });

  it.effect("lets a sign-up through with a claimed, usable invite", () =>
    Effect.gen(function* () {
      const token = yield* seedInvite;

      const nonce = yield* claimConnectInvite(token);

      expect(yield* hasUsableConnectInviteClaim(cookieFor(nonce))).toBe(true);
      expect(yield* hasUsableConnectInviteClaim(cookieFor("unknown-nonce"))).toBe(false);
      expect(yield* hasUsableConnectInviteClaim(undefined)).toBe(false);

      yield* dropConnectInviteClaim(nonce);

      expect(yield* hasUsableConnectInviteClaim(cookieFor(nonce))).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a claim whose invite expired after it was claimed", () =>
    Effect.gen(function* () {
      const token = yield* seedInvite;

      yield* TestClock.adjust(Duration.subtract(CONNECT_INVITE_TTL, Duration.minutes(1)));

      const nonce = yield* claimConnectInvite(token);

      yield* TestClock.adjust(Duration.minutes(2));

      expect(yield* hasUsableConnectInviteClaim(cookieFor(nonce))).toBe(false);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("refuses a claim whose invite was consumed, and refuses to claim it again", () =>
    Effect.gen(function* () {
      const token = yield* seedInvite;
      const paid = yield* sandboxBrunoPaid;

      const nonce = yield* claimConnectInvite(token);

      yield* joinAsReintersectPeer({ token, paid });

      expect(yield* hasUsableConnectInviteClaim(cookieFor(nonce))).toBe(false);
      expect(yield* Effect.exit(claimConnectInvite(token))).toStrictEqual(
        Exit.fail(new ConnectInviteInvalidError({ reason: "consumed" })),
      );
    }).pipe(Effect.provide(TestLayer)),
  );
});
