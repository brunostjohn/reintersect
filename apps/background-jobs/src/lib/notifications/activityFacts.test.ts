import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Clock, ConfigProvider, Duration, Effect, Layer, Option, Order } from "effect";
import { activityKindOf } from "./activityClassifier";
import { loadActivityFacts } from "./activityFacts";
import { decodeActivityDataFields } from "./activityFields";

interface StoredPromise {
  readonly text: string;
  readonly teamId: string | null;
}

const promiseDatabase = (promise: StoredPromise | null) =>
  Layer.succeed(PrismaService, {
    memberPromise: { findUnique: () => Effect.succeed(promise) },
  } as never);

const NoPromise = promiseDatabase(null);

const PROMISE_TEXT = "Send Bruno the venue shortlist";

const withEnv = (entries: ReadonlyArray<readonly [string, string]>) =>
  Effect.withConfigProvider(ConfigProvider.fromMap(new Map(entries)));

const promiseFacts = loadActivityFacts(
  "promise",
  decodeActivityDataFields({ promiseId: "promise-1", overdue: false }),
);

const promiseDueTier = Effect.fn("test.promiseDueTier")(function* (overdue: boolean) {
  const kind = activityKindOf("promise-due");
  const fields = decodeActivityDataFields({ promiseId: "promise-1", overdue });

  const facts = yield* loadActivityFacts(kind.facts, fields);

  return Option.map(kind.classify({ fields, memberId: "member-me", facts }), ({ tier }) => tier);
});

describe("promise-due facts", () => {
  it.effect("makes a due or overdue promise need you unless the switch is turned off", () =>
    Effect.gen(function* () {
      expect(yield* promiseDueTier(false)).toStrictEqual(Option.some("needsYou"));
      expect(yield* promiseDueTier(true)).toStrictEqual(Option.some("needsYou"));
    }).pipe(withEnv([]), Effect.provide(NoPromise)),
  );

  it.effect("keeps it worth knowing when PROMISE_DUE_NEEDS_YOU is set to false", () =>
    Effect.gen(function* () {
      expect(yield* promiseDueTier(false)).toStrictEqual(Option.some("worthKnowing"));
      expect(yield* promiseDueTier(true)).toStrictEqual(Option.some("worthKnowing"));
    }).pipe(withEnv([["PROMISE_DUE_NEEDS_YOU", "false"]]), Effect.provide(NoPromise)),
  );

  it.effect("titles the item with the promise's words and carries its circle", () =>
    Effect.gen(function* () {
      const facts = yield* promiseFacts;

      expect(facts.title).toStrictEqual(Option.some(PROMISE_TEXT));
      expect(facts.titleByMachine).toBe(false);
      expect(facts.circleId).toStrictEqual(Option.some(ALL_HANDS_TEAM_ID));
    }).pipe(
      withEnv([]),
      Effect.provide(promiseDatabase({ text: PROMISE_TEXT, teamId: ALL_HANDS_TEAM_ID })),
    ),
  );

  it.effect("carries no circle for a promise made in a direct message", () =>
    Effect.gen(function* () {
      const facts = yield* promiseFacts;

      expect(facts.title).toStrictEqual(Option.some(PROMISE_TEXT));
      expect(facts.circleId).toStrictEqual(Option.none());
    }).pipe(withEnv([]), Effect.provide(promiseDatabase({ text: PROMISE_TEXT, teamId: null }))),
  );

  it.effect("leaves the title empty when the promise is gone", () =>
    Effect.gen(function* () {
      const facts = yield* promiseFacts;

      expect(facts.title).toStrictEqual(Option.none());
      expect(facts.circleId).toStrictEqual(Option.none());
    }).pipe(withEnv([]), Effect.provide(NoPromise)),
  );
});

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

describe("conversation facts for a chat message", () => {
  it.effect(
    "carry the circle before the message is filed and the conversation after",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const author = yield* db.actor.findFirstOrThrow({
          where: { memberId: FABIA_MEMBER_ID },
          select: { id: true },
        });
        const message = yield* db.teamMessageBoardPostComment.create({
          data: { teamId: ALL_HANDS_TEAM_ID, authorId: author.id, content: DOC },
          select: { id: true },
        });
        const fields = decodeActivityDataFields({ messageId: message.id, postId: null });

        const unfiled = yield* loadActivityFacts("conversation", fields);

        expect(unfiled.circleId).toStrictEqual(Option.some(ALL_HANDS_TEAM_ID));
        expect(unfiled.postId).toStrictEqual(Option.none());
        expect(unfiled.title).toStrictEqual(Option.none());

        yield* db.teamMessageBoardPostComment.update({
          where: { id: message.id },
          data: { postId: ALL_HANDS_DISCUSSION_POST_ID },
        });
        const filed = yield* loadActivityFacts("conversation", fields);

        expect(filed.postId).toStrictEqual(Option.some(ALL_HANDS_DISCUSSION_POST_ID));
        expect(filed.circleId).toStrictEqual(Option.some(ALL_HANDS_TEAM_ID));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "fall back to the circle on the payload when the message is gone",
    () =>
      Effect.gen(function* () {
        const fields = decodeActivityDataFields({
          messageId: "message-gone",
          circleId: ALL_HANDS_TEAM_ID,
        });

        const facts = yield* loadActivityFacts("conversation", fields);

        expect(facts.circleId).toStrictEqual(Option.some(ALL_HANDS_TEAM_ID));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

interface DirectMessageMute {
  readonly toMemberId: string;
  readonly mutedAt: Date | null;
  readonly mutedUntil: Date | null;
}

describe("direct message facts", () => {
  it.effect(
    "list recipients with a running mute and leave out one whose timed mute has ended",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const now = yield* Clock.currentTimeMillis;
        const hour = Duration.toMillis(Duration.hours(1));

        yield* Effect.forEach(
          [
            {
              toMemberId: BRUNO_MEMBER_ID,
              mutedAt: new Date(now - 2 * hour),
              mutedUntil: new Date(now - hour),
            },
            {
              toMemberId: AUSTIN_MEMBER_ID,
              mutedAt: new Date(now - hour),
              mutedUntil: new Date(now + hour),
            },
            { toMemberId: BRUNO_RE_MEMBER_ID, mutedAt: new Date(now - hour), mutedUntil: null },
          ],
          ({ toMemberId, mutedAt, mutedUntil }: DirectMessageMute) =>
            db.memberChatConversation.upsert({
              where: { fromMemberId_toMemberId: { fromMemberId: FABIA_MEMBER_ID, toMemberId } },
              create: {
                fromMemberId: FABIA_MEMBER_ID,
                toMemberId,
                notificationsMutedAt: mutedAt,
                notificationsMutedUntil: mutedUntil,
              },
              update: { notificationsMutedAt: mutedAt, notificationsMutedUntil: mutedUntil },
            }),
          { discard: true },
        );

        const facts = yield* loadActivityFacts(
          "directMessage",
          decodeActivityDataFields({ actor: { id: FABIA_MEMBER_ID } }),
        );

        expect(Array.sort(facts.mutedMemberIds, Order.string)).toStrictEqual(
          Array.sort([AUSTIN_MEMBER_ID, BRUNO_RE_MEMBER_ID], Order.string),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
