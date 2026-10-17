import { describe, expect, it } from "@effect/vitest";
import { FOLD_TOP_LEVEL_CAP } from "@reintersect/chat-import/fold";
import { ensureMemberActor, PrismaClientService, PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Cause, Effect, Exit, Layer, Ref } from "effect";
import { runSlackChannelFold } from "#chatImport/fold";
import { planChatImportMemory } from "#chatImport/memoryPlan";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { FoldChatImportChannel } from "#jobs/foldChatImportChannel";

const IMPORT_ID = "chat-import-fold";
const CHANNEL = "C_INC";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

const at = (minute: number) => new Date(Date.UTC(2026, 2, 2, 9, minute));

interface ArchiveRow {
  readonly id: string;
  readonly minute: number;
  readonly kind: "message" | "threadParent" | "threadReply" | "broadcast";
  readonly authorId: string;
  readonly text: string;
  readonly threadMinute?: number;
  readonly pinned?: boolean;
  readonly replyToMinute?: number;
}

const tsAt = (minute: number) => `${at(minute).getTime() / 1000}.000100`;

const archiveRow = ({
  id,
  minute,
  kind,
  authorId,
  text,
  threadMinute,
  pinned,
  replyToMinute,
}: ArchiveRow) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: CHANNEL,
  provider: "slack" as const,
  sourceChannelName: "incident-db-outage",
  sourceMessageId: tsAt(minute),
  sourceThreadId: threadMinute === undefined ? null : tsAt(threadMinute),
  replyToSourceMessageId: replyToMinute === undefined ? null : tsAt(replyToMinute),
  kind,
  authorId,
  content: textDocument(text),
  plainText: text,
  pinned: pinned ?? false,
  createdAt: at(minute),
});

const ROWS = [
  archiveRow({
    id: "sam_bot_early",
    minute: 0,
    kind: "message",
    authorId: "person-bot",
    text: "Triggered: primary database unreachable",
  }),
  archiveRow({
    id: "sam_kickoff",
    minute: 1,
    kind: "message",
    authorId: "person-guest",
    text: "The primary database is down, investigating",
  }),
  archiveRow({
    id: "sam_ack",
    minute: 2,
    kind: "message",
    authorId: "person-member",
    text: "On it",
  }),
  archiveRow({
    id: "sam_update",
    minute: 3,
    kind: "threadParent",
    authorId: "person-member",
    text: "Failover complete",
    threadMinute: 3,
    pinned: true,
  }),
  archiveRow({
    id: "sam_update_reply",
    minute: 4,
    kind: "threadReply",
    authorId: "person-guest",
    text: "Confirmed from the dashboard",
    threadMinute: 3,
  }),
  archiveRow({
    id: "sam_bot_resolved",
    minute: 5,
    kind: "message",
    authorId: "person-bot",
    text: "Resolved: primary database reachable",
  }),
];

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      provider: "slack",
      source: "export",
      windowEndAt: new Date("2026-09-13T00:00:00.000Z"),
      groups: {
        create: {
          id: "group-eng",
          name: "Engineering",
          emoji: "🛠️",
          position: 0,
          confirmed: true,
          teamId: BRUNO_TEAM_ID,
        },
      },
      channels: {
        create: {
          sourceChannelId: CHANNEL,
          name: "incident-db-outage",
          purpose: "Primary database outage",
          decision: "fold",
          groupId: "group-eng",
          isArchived: true,
        },
      },
    },
  });
  yield* db.user.create({
    data: { id: "fold-user", email: "lin@example.test", emailVerified: true, name: "Lin Park" },
  });
  const member = yield* db.member.create({
    data: {
      id: "fold-member",
      organizationId: REINTERSECT_ORG_ID,
      userId: "fold-user",
      role: "member",
    },
  });
  yield* Effect.promise(() => ensureMemberActor(client, member));
  yield* db.chatImportPerson.createMany({
    data: [
      {
        id: "person-member",
        importId: IMPORT_ID,
        sourceUserId: "U_LIN",
        displayName: "lin",
        matchedUserId: "fold-user",
        matchedMemberId: "fold-member",
        inviteDecision: "existing",
      },
      { id: "person-guest", importId: IMPORT_ID, sourceUserId: "U_KAI", displayName: "Kai" },
      {
        id: "person-bot",
        importId: IMPORT_ID,
        sourceUserId: "B_PD",
        displayName: "PagerDuty",
        isBot: true,
        isPlaceholder: true,
        inviteDecision: "excluded",
      },
    ],
  });
  yield* db.chatArchiveMessage.createMany({ data: ROWS });
  yield* db.chatImportFile.create({
    data: {
      importId: IMPORT_ID,
      sourceFileId: "F_LOG",
      name: "db.log",
      mimetype: "text/plain",
      sizeBytes: 2048,
      permalink: "https://acme.slack.com/files/U_KAI/F_LOG/db.log",
      firstMessageId: "sam_kickoff",
      messageAt: at(1),
    },
  });
  yield* db.chatArchiveMessageFile.create({
    data: {
      messageId: "sam_kickoff",
      importId: IMPORT_ID,
      sourceFileId: "F_LOG",
      position: 0,
      name: "db.log",
      mimetype: "text/plain",
      sizeBytes: 2048,
      permalink: "https://acme.slack.com/files/U_KAI/F_LOG/db.log",
      status: "pending",
    },
  });
});

const fold = runSlackChannelFold({ importId: IMPORT_ID, channelId: CHANNEL });

const loadChannel = Effect.flatMap(PrismaService, (db) =>
  db.chatImportChannel.findUniqueOrThrow({
    where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: CHANNEL } },
  }),
);

const foldEvents = Effect.map(
  Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents),
  Array.filter(({ event }) => event === "import_channel_folded"),
);

const PROMOTE = {
  job: "promote",
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  restartKey: `fold-${CHANNEL}`,
};

describe("runSlackChannelFold", () => {
  it.effect("leaves a still-live channel to thread promotion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID },
        data: { isArchived: false, newestMessageAt: new Date("2026-09-10T00:00:00.000Z") },
      });
      yield* fold;

      const channel = yield* loadChannel;

      expect(channel).toMatchObject({ foldSkipReason: "stillLive", foldedPostId: null });
      expect(yield* Ref.get(recorder)).toEqual([PROMOTE]);
      expect(Array.map(yield* foldEvents, ({ properties }) => properties)).toMatchObject([
        {
          import_id: IMPORT_ID,
          provider: "slack",
          outcome: "still_live",
          replies: 0,
          bot_replies: 0,
        },
      ]);
      expect(yield* db.chatArchiveMessage.count({ where: { promotedAt: { not: null } } })).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips a channel without a human top-level message", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* db.chatArchiveMessage.deleteMany({
        where: { id: { notIn: ["sam_bot_early", "sam_bot_resolved"] } },
      });
      yield* fold;

      expect((yield* loadChannel).foldSkipReason).toBe("noMessages");
      expect(yield* Ref.get(recorder)).toEqual([PROMOTE]);
      expect(Array.map(yield* foldEvents, ({ properties }) => properties?.outcome)).toEqual([
        "no_messages",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps an over-cap channel as ordinary content and restarts promotion", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* db.chatArchiveMessage.createMany({
        data: Array.makeBy(FOLD_TOP_LEVEL_CAP, (index) => ({
          ...archiveRow({
            id: `sam_bulk_${index}`,
            minute: 10,
            kind: "message",
            authorId: "person-guest",
            text: "More chatter",
          }),
          sourceMessageId: `${at(10).getTime() / 1000 + index}.000200`,
        })),
      });
      yield* fold;

      expect((yield* loadChannel).foldSkipReason).toBe("overCap");
      expect(yield* Ref.get(recorder)).toEqual([PROMOTE]);
      expect(Array.map(yield* foldEvents, ({ properties }) => properties?.outcome)).toEqual([
        "over_cap",
      ]);
      expect(
        yield* db.teamMessageBoardPost.count({ where: { slackFoldedChannel: { isNot: null } } }),
      ).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("nests inline replies one level under their target comment", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatArchiveMessage.createMany({
        data: [
          archiveRow({
            id: "dsc_question",
            minute: 6,
            kind: "message",
            authorId: "person-guest",
            text: "Do we need a postmortem?",
          }),
          archiveRow({
            id: "dsc_answer",
            minute: 7,
            kind: "message",
            authorId: "person-member",
            text: "Yes, I will write it",
            replyToMinute: 6,
          }),
          archiveRow({
            id: "dsc_thanks",
            minute: 8,
            kind: "message",
            authorId: "person-guest",
            text: "Thanks",
            replyToMinute: 7,
          }),
          archiveRow({
            id: "dsc_on_kickoff",
            minute: 9,
            kind: "message",
            authorId: "person-member",
            text: "Paging the database team",
            replyToMinute: 1,
          }),
        ],
      });
      yield* fold;

      const rows = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID, commentId: { not: null } },
        include: { comment: { include: { event: true } } },
      });
      const comments = new Map(Array.map(rows, (row) => [row.id, row.comment] as const));
      const question = comments.get("dsc_question");

      expect(question).toMatchObject({ repliesToId: null });
      expect(comments.get("dsc_answer")).toMatchObject({
        repliesToId: question?.id,
        event: { parentId: question?.event?.id },
      });
      expect(comments.get("dsc_thanks")).toMatchObject({
        repliesToId: question?.id,
        event: { parentId: question?.event?.id },
      });
      expect(comments.get("dsc_on_kickoff")).toMatchObject({ repliesToId: null });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("folds the channel into one conversation with nested replies and back-links", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      const before = teamHead(
        yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID }, select: teamHeadSelect }),
      );

      yield* fold;

      const channel = yield* loadChannel;
      const postId = channel.foldedPostId ?? "";
      const guest = yield* db.chatImportPerson.findUniqueOrThrow({
        where: { id: "person-guest" },
      });
      const bot = yield* db.chatImportPerson.findUniqueOrThrow({ where: { id: "person-bot" } });
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        include: {
          feedEvent: true,
          counts: true,
          comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { event: true } },
        },
      });
      const rows = yield* db.chatArchiveMessage.findMany({
        where: { importId: IMPORT_ID },
        orderBy: { createdAt: "asc" },
      });
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const file = yield* db.chatImportFile.findFirstOrThrow({ where: { sourceFileId: "F_LOG" } });
      const after = teamHead(
        yield* db.team.findUniqueOrThrow({ where: { id: BRUNO_TEAM_ID }, select: teamHeadSelect }),
      );
      const commentOf = (messageId: string) =>
        post.comments.find(({ id }) => rows.find((row) => row.id === messageId)?.commentId === id);
      const update = commentOf("sam_update");
      const nested = commentOf("sam_update_reply");
      const plan = yield* planChatImportMemory(IMPORT_ID);

      expect(postId).toMatch(/^incident-db-outage-[0-9a-z]{8}$/);
      expect(post).toMatchObject({
        title: textDocument("Incident db outage"),
        authorId: guest.actorId,
        createdAt: at(0),
        counts: { commentCount: 5, eventCount: 5, updatedAt: at(0) },
      });
      expect(JSON.stringify(post.content)).toContain("Primary database outage");
      expect(JSON.stringify(post.content)).toContain("The primary database is down");
      expect(JSON.stringify(post.content)).toContain("Key updates");
      expect(JSON.stringify(post.content)).toContain("Failover complete");
      expect(Array.map(post.comments, ({ createdAt }) => createdAt)).toEqual([
        at(0),
        at(2),
        at(3),
        at(4),
        at(5),
      ]);
      expect(post.comments[0]).toMatchObject({ authorId: bot.actorId, repliesToId: null });
      expect(update).toMatchObject({ repliesToId: null, event: { parentId: null } });
      expect(nested).toMatchObject({
        repliesToId: update?.id,
        event: {
          parentId: update?.event?.id,
          sortPath: `${update?.event?.id}${nested?.event?.id}`,
        },
      });
      expect(
        Array.map(rows, ({ id, postId: linked, commentId, promotedAt }) => [
          id,
          linked !== null,
          commentId !== null,
          promotedAt !== null,
        ]),
      ).toEqual([
        ["sam_bot_early", false, true, true],
        ["sam_kickoff", true, false, true],
        ["sam_ack", false, true, true],
        ["sam_update", false, true, true],
        ["sam_update_reply", false, true, true],
        ["sam_bot_resolved", false, true, true],
      ]);
      expect(imported.channelsFolded).toBe(1);
      expect(file.priority).toBe(0);
      expect(after.postCount).toBe(before.postCount + 1);
      expect(post.feedEvent?.activitySortPath).toBe(post.comments[4]?.event?.id);
      expect(Array.filter(plan.units, ({ kind }) => kind === "post")).toMatchObject([
        { kind: "post", postId },
      ]);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "indexConversations", postIds: [postId] },
        { job: "bindPost", postId },
        { job: "summarizePost", postId, userId: expect.any(String) },
        { job: "recomputeTopCommenters", postId },
        PROMOTE,
      ]);
      expect(Array.map(yield* foldEvents, ({ properties }) => properties)).toMatchObject([
        { import_id: IMPORT_ID, provider: "slack", outcome: "folded", replies: 5, bot_replies: 2 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("hands a channel whose fold keeps failing back to thread promotion", () =>
    Effect.gen(function* () {
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* FoldChatImportChannel.onFinalFailure?.(
        { importId: IMPORT_ID, channelId: CHANNEL },
        Cause.die("database unavailable"),
      ) ?? Effect.void;

      expect(yield* loadChannel).toMatchObject({
        decision: "keep",
        foldSkipReason: null,
        foldedPostId: null,
      });
      expect(yield* Ref.get(recorder)).toEqual([PROMOTE]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("never folds the rest of a channel again after its conversation is deleted", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* fold;
      yield* db.teamMessageBoardPost.delete({
        where: { id: (yield* loadChannel).foldedPostId ?? "" },
      });
      yield* Ref.set(recorder, []);
      yield* fold;

      expect(yield* loadChannel).toMatchObject({ foldedPostId: null, foldSkipReason: null });
      expect(
        yield* db.teamMessageBoardPost.count({ where: { slackFoldedChannel: { isNot: null } } }),
      ).toBe(0);
      expect(yield* Ref.get(recorder)).toEqual([PROMOTE]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("fails the job when another conversation holds the fold's id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      const eventId = deterministicUlid(at(0).getTime(), "slack-fold:sam_kickoff");

      yield* db.teamMessageBoardPost.create({
        data: {
          id: `incident-db-outage-${eventId.slice(-8).toLowerCase()}`,
          title: textDocument("Squatter"),
          content: textDocument("Squatter"),
          teamId: BRUNO_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
        },
      });
      const exit = yield* Effect.exit(fold);

      expect(Exit.isFailure(exit)).toBe(true);
      expect(yield* loadChannel).toMatchObject({ foldedPostId: null, foldSkipReason: null });
      expect(yield* foldEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("re-runs without a second conversation or event", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seed;
      yield* fold;
      yield* Ref.set(recorder, []);
      yield* fold;

      const channel = yield* loadChannel;
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(
        yield* db.teamMessageBoardPost.count({ where: { slackFoldedChannel: { isNot: null } } }),
      ).toBe(1);
      expect(imported.channelsFolded).toBe(1);
      expect(yield* foldEvents).toHaveLength(1);
      expect(yield* Ref.get(recorder)).toEqual([
        { job: "indexConversations", postIds: [channel.foldedPostId] },
        { job: "bindPost", postId: channel.foldedPostId },
        { job: "summarizePost", postId: channel.foldedPostId, userId: expect.any(String) },
        PROMOTE,
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
