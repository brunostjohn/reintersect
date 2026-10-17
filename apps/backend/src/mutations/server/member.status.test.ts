import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { memberPresence, memberPresenceSelect } from "@reintersect/database/turnState";
import { memberStatusScopeKey, orgActivityChannel } from "@reintersect/effect/schema";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Chunk, Duration, Effect, Equal, Exit, Stream } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { memberServerMutators } from "#mutations/server/member";

const FOUR_HOURS = Duration.toMillis(Duration.hours(4));
const MORE_THAN_A_YEAR = Duration.toMillis(Duration.days(367));
const SENTINEL = "status-test-sentinel";

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const UNTIL_REJECTED = new InvalidArgumentException({
  argumentName: "until",
  message: "A status must end in the future and within a year.",
});

const statusOf = Effect.fn("memberStatusTest.statusOf")(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: BRUNO_MEMBER_ID },
    select: { dndCallsRing: true, ...memberPresenceSelect },
  });

  return { dndCallsRing: member.dndCallsRing, ...memberPresence(member) };
});

const capturedEvents = Effect.fn("memberStatusTest.capturedEvents")(function* () {
  const posthog = yield* PosthogTest;

  return yield* posthog.getCapturedEvents;
});

const firstOrgActivityMessage = <A, E, R>(run: Effect.Effect<A, E, R>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const redis = yield* RedisClientService;

      const channel = yield* redis.subscribe(orgActivityChannel(REINTERSECT_ORG_ID));
      const messages = yield* channel.subscribe;

      yield* run;
      yield* channel.publish(SENTINEL);

      const first = yield* messages.pipe(Stream.take(1), Stream.runCollect);
      return Chunk.unsafeHead(first);
    }),
  );

describe("[zero.server] member.setPresenceOverride", () => {
  it.effect(
    "stores the override, captures the choice and leaves presence alone for do not disturb",
    Effect.fn(
      function* () {
        const until = Date.now() + FOUR_HOURS;
        const first = yield* firstOrgActivityMessage(
          runMutator(memberServerMutators.setPresenceOverride, {
            args: { override: "dnd", until, duration: "4h", source: "preset" },
            ctx: BRUNO,
          }),
        );

        expect(first).toBe(SENTINEL);
        expect(yield* statusOf()).toMatchObject({
          presenceOverride: "dnd",
          presenceOverrideUntil: new Date(until),
        });

        const captures = yield* capturedEvents();

        expect(captures.map(({ event }) => event)).toEqual(["member_status_set"]);
        expect(captures[0]?.properties).toMatchObject({
          status: "dnd",
          duration: "4h",
          source: "preset",
        });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "stores a typed end and captures it as typed with no preset duration",
    Effect.fn(
      function* () {
        const until = Date.now() + Duration.toMillis(Duration.days(3));

        yield* runMutator(memberServerMutators.setPresenceOverride, {
          args: { override: "idle", until, source: "typed" },
          ctx: BRUNO,
        });

        expect(yield* statusOf()).toMatchObject({
          presenceOverride: "idle",
          presenceOverrideUntil: new Date(until),
        });
        expect((yield* capturedEvents()).map(({ properties }) => properties)).toMatchObject([
          { status: "idle", duration: null, source: "typed" },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "tells every backend to recheck presence when the member appears offline and back",
    Effect.fn(
      function* () {
        const hidden = yield* firstOrgActivityMessage(
          runMutator(memberServerMutators.setPresenceOverride, {
            args: { override: "invisible", until: null, duration: "forever", source: "preset" },
            ctx: BRUNO,
          }),
        );
        const shown = yield* firstOrgActivityMessage(
          runMutator(memberServerMutators.setPresenceOverride, {
            args: { override: null, until: null },
            ctx: BRUNO,
          }),
        );
        const invalidation = JSON.stringify({ scopeKey: memberStatusScopeKey(BRUNO_MEMBER_ID) });

        expect(hidden).toBe(invalidation);
        expect(shown).toBe(invalidation);

        const captures = yield* capturedEvents();

        expect(captures.map(({ properties }) => properties)).toMatchObject([
          { status: "invisible", duration: "forever", source: "preset" },
          { status: "online", duration: null, source: null },
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "captures nothing when clearing a status that was never set",
    Effect.fn(
      function* () {
        yield* runMutator(memberServerMutators.setPresenceOverride, {
          args: { override: null, until: null },
          ctx: BRUNO,
        });

        expect(yield* capturedEvents()).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect.each([
    ["in the past", -60_000],
    ["right now", 0],
    ["more than a year out", MORE_THAN_A_YEAR],
  ] as const)(
    "rejects an end %s without writing or capturing",
    Effect.fn(
      function* ([, offset]) {
        const result = yield* runMutator(memberServerMutators.setPresenceOverride, {
          args: { override: "idle", until: Date.now() + offset },
          ctx: BRUNO,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(UNTIL_REJECTED))).toBe(true);
        expect(yield* statusOf()).toMatchObject({ presenceOverride: null });
        expect(yield* capturedEvents()).toEqual([]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member.setCustomStatus", () => {
  it.effect(
    "stores the status and captures only whether it has text and how long it lasts",
    Effect.fn(
      function* () {
        yield* runMutator(memberServerMutators.setCustomStatus, {
          args: {
            emoji: "🌴",
            text: " On holiday ",
            until: Date.now() + FOUR_HOURS,
            duration: "4h",
            source: "preset",
          },
          ctx: BRUNO,
        });
        yield* runMutator(memberServerMutators.setCustomStatus, {
          args: { emoji: "🎧", text: "  ", until: Date.now() + FOUR_HOURS, source: "typed" },
          ctx: BRUNO,
        });

        expect(yield* statusOf()).toMatchObject({
          customStatusEmoji: "🎧",
          customStatusText: null,
        });

        const captures = yield* capturedEvents();

        expect(captures.map(({ event }) => event)).toEqual([
          "member_custom_status_set",
          "member_custom_status_set",
        ]);
        expect(captures.map(({ properties }) => properties)).toMatchObject([
          { has_text: true, duration: "4h", source: "preset" },
          { has_text: false, duration: null, source: "typed" },
        ]);
        expect(JSON.stringify(captures)).not.toContain("holiday");
        expect(JSON.stringify(captures)).not.toContain("🌴");
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );

  it.effect(
    "rejects an end in the past",
    Effect.fn(
      function* () {
        const result = yield* runMutator(memberServerMutators.setCustomStatus, {
          args: { emoji: "🌴", text: null, until: Date.now() - 60_000 },
          ctx: BRUNO,
        }).pipe(Effect.exit);

        expect(Equal.equals(result, Exit.fail(UNTIL_REJECTED))).toBe(true);
        expect(yield* statusOf()).toMatchObject({ customStatusEmoji: null });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member.clearCustomStatus", () => {
  it.effect(
    "captures a clear only when there was a status to clear",
    Effect.fn(
      function* () {
        yield* runMutator(memberServerMutators.clearCustomStatus, { args: {}, ctx: BRUNO });
        yield* runMutator(memberServerMutators.setCustomStatus, {
          args: { emoji: "🤒", text: "Out sick", until: null },
          ctx: BRUNO,
        });
        yield* runMutator(memberServerMutators.clearCustomStatus, { args: {}, ctx: BRUNO });

        expect(yield* statusOf()).toMatchObject({
          customStatusEmoji: null,
          customStatusText: null,
        });
        expect((yield* capturedEvents()).map(({ event }) => event)).toEqual([
          "member_custom_status_set",
          "member_custom_status_cleared",
        ]);
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});

describe("[zero.server] member.setDndCallsRing", () => {
  it.effect(
    "stores the preference and captures the toggle",
    Effect.fn(
      function* () {
        yield* runMutator(memberServerMutators.setDndCallsRing, {
          args: { enabled: false },
          ctx: BRUNO,
        });

        expect(yield* statusOf()).toMatchObject({ dndCallsRing: false });

        const captures = yield* capturedEvents();

        expect(captures.map(({ event }) => event)).toEqual(["member_dnd_call_rings_toggled"]);
        expect(captures[0]?.properties).toMatchObject({ enabled: false });
      },
      Effect.withConfigProvider(MockConfigProvider),
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
    { timeout: 30_000 },
  );
});
