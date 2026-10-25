import type { QuietWindow } from "#lib/jobs/quietWindow";
import type { AmbientWindowBounds } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { RedisTestLayer } from "@reintersect/effect/test/redis";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option, TestClock } from "effect";
import { seedChat, seedCircle } from "#circleChat/proactive/detectFixtures";
import { advanceQuietWindows, completeQuietWindow } from "#lib/jobs/quietWindow";
import { busiestConversations, loadWindowMessages } from "./load.ts";
import {
  AMBIENT_NOW,
  AMBIENT_TEST_TIMEOUT,
  secondsAgo,
  seedMemoMessage,
  seedMessage,
  WINDOW,
} from "./testFixtures.ts";
import { AMBIENT_WINDOW, AMBIENT_WINDOW_MAX_MESSAGES, ambientWindowKey } from "./window.ts";

const windowIds = (teamId: string, window: AmbientWindowBounds = WINDOW) =>
  Effect.map(
    loadWindowMessages({ teamId, window }),
    Array.map(({ id }) => id),
  );

const seedConversation = Effect.gen(function* () {
  yield* TestClock.setTime(AMBIENT_NOW);

  const teamId = yield* seedCircle({ visibility: "public" });
  const { postId } = yield* seedChat({
    teamId,
    title: "Pricing sheet",
    lines: [{ authorId: BRUNO_MEMBER_ID, text: "Pricing sheet", at: secondsAgo(900) }],
  });

  return { teamId, postId, authorId: AUSTIN_MEMBER_ID };
});

const advanceAt = (teamId: string, at: Date) =>
  Effect.flatMap(
    advanceQuietWindows({
      activity: { id: createUlid(at.getTime()), occurredAt: at.getTime() },
      windows: [{ key: ambientWindowKey(teamId), timing: AMBIENT_WINDOW }],
    }),
    (windows) => Effect.fromNullable(windows[0]),
  );

const restartAfter = (teamId: string, digestedThroughId: string) =>
  Effect.gen(function* () {
    const restarted = yield* completeQuietWindow({
      key: ambientWindowKey(teamId),
      timing: AMBIENT_WINDOW,
      digestedThroughId,
    });

    return yield* restarted;
  });

const boundsOf = ({
  startedAt,
  lastActivityAt,
}: Pick<QuietWindow, "startedAt" | "lastActivityAt">) => ({
  fromMs: startedAt,
  throughMs: lastActivityAt,
});

const publishStaged = (messageId: string, at: Date) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({
      where: { id: messageId },
      data: { uploadStaged: false, publishedAt: at, createdAt: at },
    }),
  );

describe("loadWindowMessages and staged messages", () => {
  it.effect(
    "leaves a message out while its uploads are staged and takes it in at its publish time",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const typed = yield* seedMessage({ ...conversation, at: secondsAgo(40), text: "Ready?" });
        const staged = yield* seedMessage({
          ...conversation,
          at: secondsAgo(30),
          text: "Here's the floor plan",
          uploadStaged: true,
        });

        const whileStaged = yield* windowIds(teamId);

        yield* publishStaged(staged, secondsAgo(5));

        expect(whileStaged).toEqual([typed]);
        expect(yield* windowIds(teamId)).toEqual([staged, typed]);
        expect(
          yield* windowIds(teamId, {
            fromMs: secondsAgo(60).getTime(),
            throughMs: secondsAgo(20).getTime(),
          }),
        ).toEqual([typed]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    AMBIENT_TEST_TIMEOUT,
  );
});

describe("loadWindowMessages and voice memos", () => {
  it.effect(
    "takes a memo into the window it was claimed in, never the one it was sent or transcribed in",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const typed = yield* seedMessage({ ...conversation, at: secondsAgo(30), text: "Ready?" });
        const transcribing = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(20),
          words: "Can someone draft the pricing sheet?",
          transcribedAt: null,
        });
        const unclaimed = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(25),
          words: "Is the deck ready?",
          transcribedAt: secondsAgo(15),
        });
        const claimedNow = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(600),
          words: "Who owns the pricing sheet?",
          transcribedAt: secondsAgo(300),
          ambientAt: secondsAgo(10),
        });
        const claimedLater = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(40),
          words: "I can take the deck.",
          transcribedAt: secondsAgo(38),
          ambientAt: new Date(AMBIENT_NOW + 5000),
        });
        const claimedEarlier = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(60),
          words: "Notes from the call.",
          transcribedAt: secondsAgo(55),
          ambientAt: secondsAgo(500),
        });

        const ids = yield* windowIds(teamId);

        expect(ids).toEqual([claimedNow.id, typed]);
        expect(ids).not.toContain(transcribing.id);
        expect(ids).not.toContain(unclaimed.id);
        expect(ids).not.toContain(claimedLater.id);
        expect(ids).not.toContain(claimedEarlier.id);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "judges a memo placed after a busy circle moved on in the window open at its claim",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const transcriptWindow = {
          fromMs: secondsAgo(320).getTime(),
          throughMs: secondsAgo(300).getTime(),
        };
        const chatter = yield* seedMessage({
          ...conversation,
          at: secondsAgo(60),
          text: "Any news?",
        });

        yield* advanceAt(teamId, secondsAgo(60));

        const memo = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(330),
          words: "Can someone book the venue?",
          transcribedAt: secondsAgo(300),
          ambientAt: new Date(AMBIENT_NOW),
        });
        const open = yield* advanceAt(teamId, new Date(AMBIENT_NOW));

        expect(boundsOf(open)).toEqual({
          fromMs: secondsAgo(60).getTime(),
          throughMs: AMBIENT_NOW,
        });
        expect(yield* windowIds(teamId, boundsOf(open))).toEqual([memo.id, chatter]);
        expect(yield* windowIds(teamId, transcriptWindow)).toEqual([]);
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "orders memos by their claim, so a memo sent long ago leads a full window",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const typed = yield* Effect.forEach(Array.range(1, AMBIENT_WINDOW_MAX_MESSAGES), (index) =>
          seedMessage({ ...conversation, at: secondsAgo(100 - index), text: `Update ${index}` }),
        );
        const memo = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(900),
          words: "Can someone send the contract?",
          transcribedAt: secondsAgo(5),
          ambientAt: secondsAgo(1),
        });

        const messages = yield* loadWindowMessages({ teamId, window: WINDOW });

        expect(messages).toHaveLength(AMBIENT_WINDOW_MAX_MESSAGES);
        expect(Array.map(messages, ({ id }) => id)).toContain(memo.id);
        expect(Array.map(messages, ({ id }) => id)).not.toContain(typed[0]);
        expect(
          Option.map(Array.head(busiestConversations(messages)), ({ anchor }) => anchor.id),
        ).toEqual(Option.some(memo.id));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "takes a memo claimed while a pass runs into the restarted window, which starts at its claim",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const typed = yield* seedMessage({ ...conversation, at: secondsAgo(20), text: "Ready?" });
        const digested = yield* advanceAt(teamId, secondsAgo(20));

        expect(yield* windowIds(teamId, boundsOf(digested))).toEqual([typed]);

        const memo = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(90),
          words: "Who signs off the budget?",
          transcribedAt: secondsAgo(30),
          ambientAt: new Date(AMBIENT_NOW),
        });

        yield* advanceAt(teamId, new Date(AMBIENT_NOW));

        const restarted = yield* restartAfter(teamId, digested.throughActivityId);

        expect(boundsOf(restarted)).toEqual({ fromMs: AMBIENT_NOW, throughMs: AMBIENT_NOW });
        expect(yield* windowIds(teamId, boundsOf(restarted))).toEqual([memo.id]);
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    AMBIENT_TEST_TIMEOUT,
  );

  it.effect(
    "judges a memo claimed last in a window once, and not again in the window that restarts after it",
    () =>
      Effect.gen(function* () {
        const conversation = yield* seedConversation;
        const { teamId } = conversation;

        const memo = yield* seedMemoMessage({
          ...conversation,
          at: secondsAgo(50),
          words: "Can someone draft the pricing sheet?",
          transcribedAt: secondsAgo(35),
          ambientAt: new Date(AMBIENT_NOW),
        });
        const digested = yield* advanceAt(teamId, new Date(AMBIENT_NOW));

        expect(yield* windowIds(teamId, boundsOf(digested))).toEqual([memo.id]);

        const later = new Date(AMBIENT_NOW + 5000);
        const typed = yield* seedMessage({ ...conversation, at: later, text: "On it." });

        yield* advanceAt(teamId, later);

        const restarted = yield* restartAfter(teamId, digested.throughActivityId);

        expect(restarted.startedAt).toBe(restarted.lastActivityAt);
        expect(yield* windowIds(teamId, boundsOf(restarted))).toEqual([typed]);
      }).pipe(Effect.provide(Layer.merge(createAllDbsLayer({ seed: true }), RedisTestLayer))),
    AMBIENT_TEST_TIMEOUT,
  );
});
