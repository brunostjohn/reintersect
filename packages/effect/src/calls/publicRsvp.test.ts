import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { RedisTestLayer, runRedisCommand } from "#testFixtures/redis";
import { publicRsvpInviteKey, publicRsvpPathsKey } from "./publicRecapKeys";
import { evictPublicRsvps, forgetPublicRsvpToken, readPublicRsvp } from "./publicRsvp";
import { PublicRsvpQueries } from "./publicRsvpQueries";
import { hashSecret } from "./secrets";

const CALL_ID = "call-rsvp";
const INVITE_TOKEN = "I".repeat(43);
const SCHEDULED_FOR = Date.parse("2026-10-01T15:00:00.000Z");
const LOGO_TRANSFORMED_AT = Date.parse("2026-09-01T00:00:00.000Z");

const inviteRow = (overrides: Record<string, unknown> = {}) => ({
  inviteId: "invite-1",
  callId: CALL_ID,
  email: "guest@example.com",
  rsvp: null,
  cancelledAt: null,
  title: "Pricing review",
  scheduledFor: new Date(SCHEDULED_FOR),
  durationMinutes: 45,
  status: "scheduled",
  shareToken: "share-token",
  workspaceName: "Acme",
  workspaceLogo: "org-logos/acme.png",
  workspaceLogoTransformedAt: new Date(LOGO_TRANSFORMED_AT),
  inviterId: "member-ada",
  inviterName: "",
  inviterFirstName: "Ada",
  inviterLastName: "Lovelace",
  inviterImage: "avatars/ada.png",
  inviterImageTransformedAt: null,
  ...overrides,
});

const makeLayer = (rows: () => ReadonlyArray<ReturnType<typeof inviteRow>>) => {
  const inviteByTokenHash = vi.fn(() => Effect.sync(rows));
  const layer = Layer.mergeAll(
    Layer.succeed(PublicRsvpQueries, { inviteByTokenHash } as never),
    RedisTestLayer,
  );

  return { inviteByTokenHash, layer };
};

describe("public RSVP page", () => {
  it.effect("builds the invite once, caches it for two hours and tracks the path", () => {
    const { inviteByTokenHash, layer } = makeLayer(() => [inviteRow()]);

    return Effect.gen(function* () {
      const first = yield* readPublicRsvp(INVITE_TOKEN);
      const second = yield* readPublicRsvp(INVITE_TOKEN);
      const [ttl, paths] = yield* runRedisCommand((redis) =>
        Promise.all([
          redis.ttl(publicRsvpInviteKey(hashSecret(INVITE_TOKEN))),
          redis.smembers(publicRsvpPathsKey(CALL_ID)),
        ]),
      );

      expect(first).toStrictEqual({
        call: {
          title: "Pricing review",
          workspaceName: "Acme",
          workspaceLogo: "org-logos/acme.png",
          workspaceLogoTransformedAt: LOGO_TRANSFORMED_AT,
          scheduledFor: SCHEDULED_FOR,
          endsAt: SCHEDULED_FOR + 45 * 60_000,
          status: "scheduled",
          shareToken: "share-token",
        },
        inviter: {
          id: "member-ada",
          name: "Ada Lovelace",
          image: "avatars/ada.png",
          imageTransformedAt: null,
        },
        invite: { email: "guest@example.com", rsvp: null, closed: false },
      });
      expect(second).toStrictEqual(first);
      expect(inviteByTokenHash).toHaveBeenCalledTimes(1);
      expect(inviteByTokenHash).toHaveBeenCalledWith(hashSecret(INVITE_TOKEN));
      expect(ttl).toBeGreaterThan(7100);
      expect(ttl).toBeLessThanOrEqual(7200);
      expect(paths).toStrictEqual([INVITE_TOKEN]);
    }).pipe(Effect.provide(layer));
  });

  it.effect.each([
    { case: "the call is live", overrides: { status: "live" } },
    { case: "the call ended", overrides: { status: "ended" } },
    { case: "the call was cancelled", overrides: { status: "cancelled" } },
    { case: "the invite was cancelled", overrides: { cancelledAt: new Date(0) } },
  ])("closes the answer when $case", ({ overrides }) => {
    const { layer } = makeLayer(() => [inviteRow({ rsvp: "going", ...overrides })]);

    return Effect.gen(function* () {
      const page = yield* readPublicRsvp(INVITE_TOKEN);

      expect(page.invite).toStrictEqual({
        email: "guest@example.com",
        rsvp: "going",
        closed: true,
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect.each([
    { case: "the default half hour", overrides: { durationMinutes: null }, endsAt: 30 * 60_000 },
    { case: "no end without a start", overrides: { scheduledFor: null }, endsAt: null },
  ])("ends the call after $case", ({ overrides, endsAt }) => {
    const { layer } = makeLayer(() => [inviteRow(overrides)]);

    return Effect.gen(function* () {
      const page = yield* readPublicRsvp(INVITE_TOKEN);

      expect(page.call.endsAt).toBe(endsAt === null ? null : SCHEDULED_FOR + endsAt);
    }).pipe(Effect.provide(layer));
  });

  it.effect("refuses an unknown token without caching or tracking it", () => {
    const { layer } = makeLayer(() => []);

    return Effect.gen(function* () {
      const error = yield* readPublicRsvp(INVITE_TOKEN).pipe(Effect.flip);
      const cached = yield* runRedisCommand((redis) =>
        redis.exists(publicRsvpInviteKey(hashSecret(INVITE_TOKEN))),
      );

      expect(error).toMatchObject({ _tag: "CallLinkInvalidError", reason: "unknown" });
      expect(cached).toBe(0);
    }).pipe(Effect.provide(layer));
  });

  it.effect("rebuilds after the call's invite pages are evicted or the token is forgotten", () => {
    const state = { rsvp: null as string | null };
    const { inviteByTokenHash, layer } = makeLayer(() => [inviteRow({ rsvp: state.rsvp })]);

    return Effect.gen(function* () {
      yield* readPublicRsvp(INVITE_TOKEN);

      state.rsvp = "maybe";

      const cached = yield* readPublicRsvp(INVITE_TOKEN);
      const evicted = yield* evictPublicRsvps(CALL_ID);
      const afterEviction = yield* readPublicRsvp(INVITE_TOKEN);

      state.rsvp = "declined";

      yield* forgetPublicRsvpToken(hashSecret(INVITE_TOKEN));

      const afterForget = yield* readPublicRsvp(INVITE_TOKEN);

      expect(cached.invite.rsvp).toBeNull();
      expect(evicted).toStrictEqual([INVITE_TOKEN]);
      expect(afterEviction.invite.rsvp).toBe("maybe");
      expect(afterForget.invite.rsvp).toBe("declined");
      expect(inviteByTokenHash).toHaveBeenCalledTimes(3);
    }).pipe(Effect.provide(layer));
  });

  it.effect("treats an unreadable cache entry as a miss", () => {
    const { inviteByTokenHash, layer } = makeLayer(() => [inviteRow()]);

    return Effect.gen(function* () {
      yield* runRedisCommand((redis) =>
        redis.set(publicRsvpInviteKey(hashSecret(INVITE_TOKEN)), JSON.stringify({ callId: 1 })),
      );

      const page = yield* readPublicRsvp(INVITE_TOKEN);

      expect(page.call.status).toBe("scheduled");
      expect(inviteByTokenHash).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });
});
