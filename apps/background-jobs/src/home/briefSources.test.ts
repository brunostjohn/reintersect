import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { loadHomeBriefEvents } from "#home/briefEvents";

const WINDOW_START = new Date("2031-01-10T18:00:00.000Z");

const WINDOW_END = new Date("2031-01-11T08:00:00.000Z");

const IN_WINDOW = Date.UTC(2031, 0, 11, 2);

const BEFORE_WINDOW = Date.UTC(2031, 0, 9, 12);

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

const actorIdOf = Effect.fn("test.actorIdOf")(function* (memberId: string) {
  const db = yield* PrismaService;

  const actor = yield* db.actor.findFirstOrThrow({ where: { memberId }, select: { id: true } });

  return actor.id;
});

interface ConversationSeed {
  readonly teamId: string;
  readonly title: string;
}

const seedConversation = Effect.fn("test.seedConversation")(function* ({
  teamId,
  title,
}: ConversationSeed) {
  const db = yield* PrismaService;

  const authorId = yield* actorIdOf(FABIA_MEMBER_ID);
  const post = yield* db.teamMessageBoardPost.create({
    data: { title: DOC, content: DOC, teamId, authorId },
    select: { id: true },
  });
  yield* db.conversationCard.create({ data: { id: post.id, teamId, titleText: title } });

  return post.id;
});

interface MessageSeed {
  readonly postId: string;
  readonly teamId: string;
  readonly memberId: string;
  readonly at: number;
  readonly internal?: boolean;
}

const seedMessage = Effect.fn("test.seedMessage")(function* ({
  postId,
  teamId,
  memberId,
  at,
  internal = false,
}: MessageSeed) {
  const db = yield* PrismaService;

  const authorId = yield* actorIdOf(memberId);
  const message = yield* db.teamMessageBoardPostComment.create({
    data: { postId, teamId, authorId, content: DOC, internal, createdAt: new Date(at) },
    select: { id: true },
  });

  return message.id;
});

interface StatusChangeSeed {
  readonly postId: string;
  readonly teamId: string;
  readonly toPhase: "agreed" | "decided" | "doing";
  readonly actorMemberId?: string;
  readonly evidenceMessageIds?: ReadonlyArray<string>;
}

const seedStatusChange = Effect.fn("test.seedStatusChange")(function* ({
  postId,
  teamId,
  toPhase,
  actorMemberId,
  evidenceMessageIds = [],
}: StatusChangeSeed) {
  const db = yield* PrismaService;

  const change = yield* db.conversationStatusChange.create({
    data: {
      teamId,
      postId,
      toPhase,
      source: actorMemberId === undefined ? "machine" : "person",
      actorMemberId,
      evidenceMessageIds: [...evidenceMessageIds],
      evidenceAt: new Date(IN_WINDOW),
      createdAt: new Date(IN_WINDOW + 3_600_000),
    },
    select: { id: true },
  });

  return change.id;
});

const briefEvents = loadHomeBriefEvents({
  memberId: BRUNO_MEMBER_ID,
  startedAt: WINDOW_START,
  endedAt: WINDOW_END,
});

const withDbs = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  effect.pipe(Effect.provide(createAllDbsLayer({ seed: true })));

describe("brief sources for conversations", () => {
  it.effect(
    "counts the window's messages, lists the newest last, and puts the decider first",
    () =>
      withDbs(
        Effect.gen(function* () {
          const teamId = ALL_HANDS_TEAM_ID;
          const postId = yield* seedConversation({ teamId, title: "Pricing page" });
          yield* seedMessage({ postId, teamId, memberId: FABIA_MEMBER_ID, at: BEFORE_WINDOW });
          const first = yield* seedMessage({
            postId,
            teamId,
            memberId: FABIA_MEMBER_ID,
            at: IN_WINDOW,
          });
          const second = yield* seedMessage({
            postId,
            teamId,
            memberId: AUSTIN_MEMBER_ID,
            at: IN_WINDOW + 60_000,
          });
          yield* seedMessage({
            postId,
            teamId,
            memberId: AUSTIN_MEMBER_ID,
            at: IN_WINDOW + 120_000,
            internal: true,
          });
          const changeId = yield* seedStatusChange({
            postId,
            teamId,
            toPhase: "decided",
            actorMemberId: FABIA_MEMBER_ID,
          });

          const events = yield* briefEvents;
          const decided = Array.findFirst(events, ({ id }) => id === changeId);

          expect(decided).toMatchObject({
            _tag: "Some",
            value: {
              _tag: "decided",
              postId,
              participantIds: [FABIA_MEMBER_ID, AUSTIN_MEMBER_ID],
              messageCount: 2,
              messageIds: [first, second],
              agentKind: null,
            },
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back to the change's evidence when nothing was said in the window",
    () =>
      withDbs(
        Effect.gen(function* () {
          const teamId = ALL_HANDS_TEAM_ID;
          const postId = yield* seedConversation({ teamId, title: "Chunked imports" });
          const otherPostId = yield* seedConversation({ teamId, title: "Something else" });
          const evidence = yield* seedMessage({
            postId,
            teamId,
            memberId: AUSTIN_MEMBER_ID,
            at: BEFORE_WINDOW,
          });
          const elsewhere = yield* seedMessage({
            postId: otherPostId,
            teamId,
            memberId: FABIA_MEMBER_ID,
            at: BEFORE_WINDOW,
          });
          const changeId = yield* seedStatusChange({
            postId,
            teamId,
            toPhase: "doing",
            evidenceMessageIds: [evidence, elsewhere],
          });

          const events = yield* briefEvents;
          const moved = Array.findFirst(events, ({ id }) => id === changeId);

          expect(moved).toMatchObject({
            _tag: "Some",
            value: {
              _tag: "moved",
              participantIds: [AUSTIN_MEMBER_ID],
              messageCount: 1,
              messageIds: [evidence],
            },
          });
        }),
      ),
    { timeout: 60_000 },
  );

  it.effect(
    "leaks nothing from a circle the member can't read",
    () =>
      withDbs(
        Effect.gen(function* () {
          const openPost = yield* seedConversation({ teamId: ALL_HANDS_TEAM_ID, title: "Open" });
          const hiddenPost = yield* seedConversation({ teamId: FABIA_TEAM_ID, title: "Hidden" });
          yield* seedMessage({
            postId: openPost,
            teamId: ALL_HANDS_TEAM_ID,
            memberId: AUSTIN_MEMBER_ID,
            at: IN_WINDOW,
          });
          const hiddenMessage = yield* seedMessage({
            postId: hiddenPost,
            teamId: FABIA_TEAM_ID,
            memberId: FABIA_MEMBER_ID,
            at: IN_WINDOW,
          });
          yield* seedStatusChange({
            postId: openPost,
            teamId: ALL_HANDS_TEAM_ID,
            toPhase: "agreed",
            evidenceMessageIds: [hiddenMessage],
          });
          const hiddenChange = yield* seedStatusChange({
            postId: hiddenPost,
            teamId: FABIA_TEAM_ID,
            toPhase: "decided",
            actorMemberId: FABIA_MEMBER_ID,
          });

          const events = yield* briefEvents;

          expect(events.map(({ id }) => id)).not.toContain(hiddenChange);
          expect(events.flatMap(({ messageIds }) => messageIds)).not.toContain(hiddenMessage);
          expect(events.flatMap(({ participantIds }) => participantIds)).toStrictEqual([
            AUSTIN_MEMBER_ID,
          ]);
          expect(events.map(({ title }) => title)).toStrictEqual(["Open"]);
        }),
      ),
    { timeout: 60_000 },
  );
});
