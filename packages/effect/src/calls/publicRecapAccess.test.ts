import { describe, expect, it } from "@effect/vitest";
import { Duration, Effect, Layer } from "effect";
import { vi } from "vitest";
import { PUBLIC_RECAP_CHROME_FIXTURE } from "#testFixtures/publicRecap";
import { RedisTestLayer } from "#testFixtures/redis";
import { resolvePublicRecapAccess } from "./publicRecapAccess";
import {
  cachePublicRecapAccess,
  evictPublicRecap,
  trackedPublicRecapTokens,
} from "./publicRecapCache";
import { readPublicRecap } from "./publicRecapChrome";
import { PublicRecapQueries } from "./publicRecapQueries";
import { hashSecret } from "./secrets";

const CALL_ID = "call-public-recap";
const SHARE_TOKEN = "S".repeat(43);
const GUEST_TOKEN = "G".repeat(43);
const NOW_MS = Date.parse("2026-09-23T12:00:00.000Z");

interface QueryStubOptions {
  readonly sharedCall?: { readonly processingStatus: string } | null;
}

const makeQueries = ({ sharedCall = { processingStatus: "ready" } }: QueryStubOptions = {}) => {
  const state = { sharedCall };
  const callByShareToken = vi.fn(() =>
    Effect.succeed(
      state.sharedCall === null
        ? []
        : [
            {
              id: CALL_ID,
              status: "ended",
              processingStatus: state.sharedCall.processingStatus,
              hasSummary: true,
            },
          ],
    ),
  );
  const chromeCall = vi.fn(() =>
    Effect.succeed([
      {
        id: CALL_ID,
        title: PUBLIC_RECAP_CHROME_FIXTURE.call.title,
        startedAt: new Date(PUBLIC_RECAP_CHROME_FIXTURE.call.startedAt ?? 0),
        endedAt: new Date(PUBLIC_RECAP_CHROME_FIXTURE.call.endedAt ?? 0),
        durationSeconds: 600,
        degraded: false,
        degradedGapMinutes: null,
        status: "ended",
        processingStatus: "ready",
        summary: PUBLIC_RECAP_CHROME_FIXTURE.summary,
        workspaceName: "Acme",
        workspaceLogo: null,
        workspaceLogoTransformedAt: null,
      },
    ]),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PublicRecapQueries, {
      inviteByTokenHash: () => Effect.succeed([]),
      callByShareToken,
      chromeCall,
      chromeParticipants: () =>
        Effect.succeed([
          {
            id: "participant-ada",
            kind: "member",
            guestName: null,
            firstJoinedAt: new Date(NOW_MS),
            createdAt: new Date(NOW_MS),
            userName: "Ada Lovelace",
            userFirstName: "Ada",
            userLastName: "Lovelace",
            userImage: null,
            userImageTransformedAt: null,
          },
        ]),
      speakerIds: () => Effect.succeed([{ participantId: "participant-ada" }]),
    } as never),
    RedisTestLayer,
  );

  return { callByShareToken, chromeCall, layer, state };
};

describe("public recap access", () => {
  it.effect("verifies a share token once and then serves it from the cache", () => {
    const { callByShareToken, layer } = makeQueries();

    return Effect.gen(function* () {
      const first = yield* resolvePublicRecapAccess({ token: SHARE_TOKEN, nowMs: NOW_MS });
      const second = yield* resolvePublicRecapAccess({ token: SHARE_TOKEN, nowMs: NOW_MS });

      expect(first).toStrictEqual({ _tag: "share", callId: CALL_ID });
      expect(second).toStrictEqual(first);
      expect(callByShareToken).toHaveBeenCalledTimes(1);
    }).pipe(Effect.provide(layer));
  });

  it.effect("never serves a revoked share token once the call is evicted", () => {
    const { layer, state } = makeQueries();

    return Effect.gen(function* () {
      yield* readPublicRecap({ token: SHARE_TOKEN, nowMs: NOW_MS });

      state.sharedCall = null;

      yield* evictPublicRecap(CALL_ID);

      const revoked = yield* resolvePublicRecapAccess({ token: SHARE_TOKEN, nowMs: NOW_MS }).pipe(
        Effect.flip,
      );

      expect(revoked).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "unknown" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("refuses a cached guest token once it expires", () => {
    const { layer } = makeQueries();

    return Effect.gen(function* () {
      yield* cachePublicRecapAccess({
        tokenHash: hashSecret(GUEST_TOKEN),
        access: {
          _tag: "guest",
          callId: CALL_ID,
          inviteId: "invite-1",
          expiresAt: NOW_MS,
          participantIds: [],
        },
        ttl: Duration.hours(2),
      });

      const expired = yield* resolvePublicRecapAccess({ token: GUEST_TOKEN, nowMs: NOW_MS }).pipe(
        Effect.flip,
      );

      expect(expired).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "expired" });
    }).pipe(Effect.provide(layer));
  });

  it.effect("tracks a not-ready share link so the summary can revalidate it", () => {
    const { layer } = makeQueries({ sharedCall: { processingStatus: "summarizing" } });

    return Effect.gen(function* () {
      const notReady = yield* readPublicRecap({ token: SHARE_TOKEN, nowMs: NOW_MS }).pipe(
        Effect.flip,
      );

      expect(notReady).toMatchObject({ _tag: "CallRecapUnavailableError", reason: "notReady" });
      expect(yield* trackedPublicRecapTokens(CALL_ID)).toStrictEqual([SHARE_TOKEN]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("builds the chrome once, caches it and tracks the path", () => {
    const { chromeCall, layer } = makeQueries();

    return Effect.gen(function* () {
      const first = yield* readPublicRecap({ token: SHARE_TOKEN, nowMs: NOW_MS });
      const second = yield* readPublicRecap({ token: SHARE_TOKEN, nowMs: NOW_MS });

      expect(first).toStrictEqual({
        ...PUBLIC_RECAP_CHROME_FIXTURE,
        probableRefs: [],
        viewerParticipantIds: [],
      });
      expect(second).toStrictEqual(first);
      expect(chromeCall).toHaveBeenCalledTimes(1);
      expect(yield* trackedPublicRecapTokens(CALL_ID)).toStrictEqual([SHARE_TOKEN]);
    }).pipe(Effect.provide(layer));
  });
});
