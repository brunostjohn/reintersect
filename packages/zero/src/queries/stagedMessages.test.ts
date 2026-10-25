import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import {
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  runZQL,
  validParagraphContent,
} from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";
import { citationQueries } from "#queries/citations";
import { homeQueries } from "#queries/home";
import { personQueries } from "#queries/people";
import { repliesQueries } from "#queries/replies";

const austinContext = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

interface Caller {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

const AT = Date.UTC(2100, 0, 1);

const MINUTE = 60_000;

const STAGED_UPLOADS = [
  {
    localId: "local-photo",
    deviceId: "device-test",
    kind: "image" as const,
    fileName: "photo.png",
    mimeType: "image/png",
    size: 2048,
  },
  {
    localId: "local-memo",
    deviceId: "device-test",
    kind: "voice" as const,
    fileName: "memo.webm",
    mimeType: "audio/webm",
    size: 4096,
    durationMs: 3000,
    peaks: [0.1, 0.5, 0.3],
  },
];

interface CommentSeed {
  readonly id: string;
  readonly authorId: string;
  readonly minutes: number;
  readonly staged: boolean;
  readonly postId?: string;
  readonly repliesToId?: string;
}

const commentRow = ({ id, authorId, minutes, staged, postId, repliesToId }: CommentSeed) => ({
  id,
  teamId: ALL_HANDS_TEAM_ID,
  postId: postId ?? null,
  repliesToId: repliesToId ?? null,
  filing: postId === undefined ? ("pending" as const) : ("explicit" as const),
  authorId,
  content: validParagraphContent,
  createdAt: new Date(AT + minutes * MINUTE),
  uploadStaged: staged,
  stagedUploads: staged ? STAGED_UPLOADS : undefined,
});

const seedComments = Effect.fn("test.seedStagedComments")(function* (
  seeds: ReadonlyArray<CommentSeed>,
) {
  const db = yield* PrismaService;

  yield* Effect.forEach(
    seeds,
    (seed) => db.teamMessageBoardPostComment.create({ data: commentRow(seed) }),
    {
      discard: true,
    },
  );
});

const publishComment = Effect.fn("test.publishStagedComment")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.update({
    where: { id },
    data: { uploadStaged: false, publishedAt: new Date(AT + 10 * MINUTE) },
  });
});

interface DirectMessageSeed {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly minutes: number;
  readonly staged: boolean;
}

const seedDirectMessages = Effect.fn("test.seedStagedDirectMessages")(function* (
  seeds: ReadonlyArray<DirectMessageSeed>,
) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.createMany({
    data: Array.map(seeds, ({ id, from, to, minutes, staged }) => ({
      id,
      fromMemberId: from,
      toMemberId: to,
      content: validParagraphContent,
      createdAt: new Date(AT + minutes * MINUTE),
      uploadStaged: staged,
      stagedUploads: staged ? STAGED_UPLOADS : undefined,
    })),
  });
});

const publishDirectMessage = Effect.fn("test.publishStagedDirectMessage")(function* (id: string) {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.update({
    where: { id },
    data: { uploadStaged: false, publishedAt: new Date(AT + 10 * MINUTE) },
  });
});

interface StagedCircleOptions {
  readonly ctx: Caller;
  readonly postId?: string;
}

const stagedCircleIds = ({ ctx, postId }: StagedCircleOptions) =>
  runZQL(
    circleChatQueries.stagedMessages.fn({ args: { teamId: ALL_HANDS_TEAM_ID, postId }, ctx }),
  ).pipe(Effect.map(Array.map(({ id }) => id)));

const stagedDirectIds = (ctx: Caller, personId: string) =>
  runZQL(personQueries.stagedMessages.fn({ args: { personId }, ctx })).pipe(
    Effect.map(Array.map(({ id }) => id)),
  );

const dmTimelineIds = (ctx: Caller, personId: string) =>
  runZQL(
    personQueries.messagesPaginated.fn({
      args: { personId, dir: "backward", limit: 100, start: null },
      ctx,
    }),
  ).pipe(Effect.map(Array.map(({ id }) => id)));

const threadReplyIds = (ctx: Caller, rootId: string) =>
  runZQL(repliesQueries.replyById.fn({ args: { id: rootId }, ctx })).pipe(
    Effect.map((root) => Array.map(root?.replies ?? [], ({ id }) => id)),
  );

const personRow = (ctx: Caller, personId: string) =>
  runZQL(personQueries.myPeople.fn({ args: undefined, ctx })).pipe(
    Effect.map((people) =>
      Option.getOrUndefined(Array.findFirst(people, ({ id }) => id === personId)),
    ),
  );

describe("circleChat.stagedMessages", () => {
  it.effect("returns only the caller's own staged rows, oldest first, with their uploads", () =>
    Effect.gen(function* () {
      yield* seedComments([
        { id: "staged-late", authorId: BRUNO_MEMBER_ID, minutes: 2, staged: true },
        { id: "staged-early", authorId: BRUNO_MEMBER_ID, minutes: 1, staged: true },
        { id: "published", authorId: BRUNO_MEMBER_ID, minutes: 0, staged: false },
        { id: "staged-fabia", authorId: FABIA_MEMBER_ID, minutes: 3, staged: true },
      ]);

      const rows = yield* runZQL(
        circleChatQueries.stagedMessages.fn({
          args: { teamId: ALL_HANDS_TEAM_ID },
          ctx: brunoContext,
        }),
      );

      expect(Array.map(rows, ({ id }) => id)).toStrictEqual(["staged-early", "staged-late"]);
      expect(rows[0]?.stagedUploads).toEqual(STAGED_UPLOADS);
      expect(rows[0]?.author?.member?.id).toBe(BRUNO_MEMBER_ID);
      expect(yield* stagedCircleIds({ ctx: fabiaContext })).toStrictEqual(["staged-fabia"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("narrows to the pane's conversation when a post is given", () =>
    Effect.gen(function* () {
      yield* seedComments([
        { id: "staged-stream", authorId: BRUNO_MEMBER_ID, minutes: 0, staged: true },
        {
          id: "staged-pane",
          authorId: BRUNO_MEMBER_ID,
          minutes: 1,
          staged: true,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        },
      ]);

      expect(
        yield* stagedCircleIds({ ctx: brunoContext, postId: ALL_HANDS_DISCUSSION_POST_ID }),
      ).toStrictEqual(["staged-pane"]);
      expect(yield* stagedCircleIds({ ctx: brunoContext })).toStrictEqual([
        "staged-stream",
        "staged-pane",
      ]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("drops a row once it publishes", () =>
    Effect.gen(function* () {
      yield* seedComments([
        { id: "staged-publishing", authorId: BRUNO_MEMBER_ID, minutes: 0, staged: true },
      ]);

      expect(yield* stagedCircleIds({ ctx: brunoContext })).toStrictEqual(["staged-publishing"]);

      yield* publishComment("staged-publishing");

      expect(yield* stagedCircleIds({ ctx: brunoContext })).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("people.stagedMessages", () => {
  it.effect("returns the sender's staged messages to that person only, until they publish", () =>
    Effect.gen(function* () {
      yield* seedDirectMessages([
        { id: "dm-staged", from: BRUNO_MEMBER_ID, to: AUSTIN_MEMBER_ID, minutes: 1, staged: true },
        {
          id: "dm-staged-elsewhere",
          from: BRUNO_MEMBER_ID,
          to: FABIA_MEMBER_ID,
          minutes: 2,
          staged: true,
        },
        {
          id: "dm-published",
          from: BRUNO_MEMBER_ID,
          to: AUSTIN_MEMBER_ID,
          minutes: 0,
          staged: false,
        },
        {
          id: "dm-incoming-staged",
          from: AUSTIN_MEMBER_ID,
          to: BRUNO_MEMBER_ID,
          minutes: 3,
          staged: true,
        },
      ]);

      const rows = yield* runZQL(
        personQueries.stagedMessages.fn({
          args: { personId: AUSTIN_MEMBER_ID },
          ctx: brunoContext,
        }),
      );

      expect(Array.map(rows, ({ id }) => id)).toStrictEqual(["dm-staged"]);
      expect(rows[0]?.stagedUploads).toEqual(STAGED_UPLOADS);
      expect(yield* stagedDirectIds(austinContext, BRUNO_MEMBER_ID)).toStrictEqual([
        "dm-incoming-staged",
      ]);

      yield* publishDirectMessage("dm-staged");

      expect(yield* stagedDirectIds(brunoContext, AUSTIN_MEMBER_ID)).toStrictEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});

describe("staged message visibility", () => {
  it.effect("hides a staged thread reply from everyone but its author until it publishes", () =>
    Effect.gen(function* () {
      yield* seedComments([
        {
          id: "thread-root",
          authorId: FABIA_MEMBER_ID,
          minutes: 0,
          staged: false,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        },
        {
          id: "thread-staged",
          authorId: BRUNO_MEMBER_ID,
          minutes: 1,
          staged: true,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
          repliesToId: "thread-root",
        },
      ]);

      expect(yield* threadReplyIds(fabiaContext, "thread-root")).toStrictEqual([]);
      expect(yield* threadReplyIds(brunoContext, "thread-root")).toStrictEqual(["thread-staged"]);
      expect(
        yield* runZQL(
          repliesQueries.byline.fn({ args: { id: "thread-staged" }, ctx: fabiaContext }),
        ),
      ).toBeUndefined();
      expect(
        (yield* runZQL(
          repliesQueries.byline.fn({ args: { id: "thread-staged" }, ctx: brunoContext }),
        ))?.id,
      ).toBe("thread-staged");

      yield* publishComment("thread-staged");

      expect(yield* threadReplyIds(fabiaContext, "thread-root")).toStrictEqual(["thread-staged"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("keeps staged direct messages out of both timelines and the recipient's reads", () =>
    Effect.gen(function* () {
      yield* seedDirectMessages([
        {
          id: "dm-visible",
          from: BRUNO_MEMBER_ID,
          to: AUSTIN_MEMBER_ID,
          minutes: 0,
          staged: false,
        },
        { id: "dm-hidden", from: BRUNO_MEMBER_ID, to: AUSTIN_MEMBER_ID, minutes: 1, staged: true },
      ]);

      const recipientTimeline = yield* dmTimelineIds(austinContext, BRUNO_MEMBER_ID);
      const authorTimeline = yield* dmTimelineIds(brunoContext, AUSTIN_MEMBER_ID);
      const single = (ctx: Caller, personId: string) =>
        runZQL(personQueries.oneSingularMessage.fn({ args: { id: "dm-hidden", personId }, ctx }));

      expect(Array.contains(recipientTimeline, "dm-visible")).toBe(true);
      expect(Array.contains(recipientTimeline, "dm-hidden")).toBe(false);
      expect(Array.contains(authorTimeline, "dm-hidden")).toBe(false);
      expect(yield* single(austinContext, BRUNO_MEMBER_ID)).toBeUndefined();
      expect((yield* single(brunoContext, AUSTIN_MEMBER_ID))?.id).toBe("dm-hidden");
      expect(
        yield* runZQL(
          personQueries.messageWithPeople.fn({ args: { id: "dm-hidden" }, ctx: austinContext }),
        ),
      ).toBeUndefined();

      yield* publishDirectMessage("dm-hidden");

      expect(
        Array.contains(yield* dmTimelineIds(austinContext, BRUNO_MEMBER_ID), "dm-hidden"),
      ).toBe(true);
      expect(
        Array.contains(yield* dmTimelineIds(brunoContext, AUSTIN_MEMBER_ID), "dm-hidden"),
      ).toBe(true);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("previews the latest published direct message to the recipient", () =>
    Effect.gen(function* () {
      yield* seedDirectMessages([
        { id: "dm-sent", from: BRUNO_MEMBER_ID, to: FABIA_MEMBER_ID, minutes: 0, staged: false },
        {
          id: "dm-uploading",
          from: BRUNO_MEMBER_ID,
          to: FABIA_MEMBER_ID,
          minutes: 1,
          staged: true,
        },
      ]);

      expect((yield* personRow(fabiaContext, BRUNO_MEMBER_ID))?.fromChatMessages?.id).toBe(
        "dm-sent",
      );
      expect((yield* personRow(brunoContext, FABIA_MEMBER_ID))?.toChatMessages?.id).toBe(
        "dm-uploading",
      );

      yield* publishDirectMessage("dm-uploading");

      expect((yield* personRow(fabiaContext, BRUNO_MEMBER_ID))?.fromChatMessages?.id).toBe(
        "dm-uploading",
      );
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides a staged message from Home sources and citations for everyone else", () =>
    Effect.gen(function* () {
      yield* seedComments([
        {
          id: "cited-staged",
          authorId: BRUNO_MEMBER_ID,
          minutes: 0,
          staged: true,
          postId: ALL_HANDS_DISCUSSION_POST_ID,
        },
      ]);

      const briefIds = (ctx: Caller) =>
        runZQL(homeQueries.briefMessages.fn({ args: { messageIds: ["cited-staged"] }, ctx })).pipe(
          Effect.map(Array.map(({ id }) => id)),
        );
      const cited = (ctx: Caller) =>
        runZQL(citationQueries.citedMessage.fn({ args: { ref: "cited-staged" }, ctx }));

      expect(yield* briefIds(fabiaContext)).toStrictEqual([]);
      expect(yield* briefIds(brunoContext)).toStrictEqual(["cited-staged"]);
      expect(yield* cited(fabiaContext)).toBeUndefined();
      expect((yield* cited(brunoContext))?.id).toBe("cited-staged");

      yield* publishComment("cited-staged");

      expect(yield* briefIds(fabiaContext)).toStrictEqual(["cited-staged"]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
