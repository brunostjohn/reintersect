import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  teamHead,
  teamHeadSelect,
  teamMemberReadState,
  teamMemberReadStateSelect,
  updateTeamHead,
  updateTeamMemberReadStateMany,
} from "@reintersect/database/turnState";
import { createUlid, decodeUlidTime } from "@reintersect/database/ulid";
import { MeilisearchTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { circleChatClientMutators } from "@reintersect/zero/mutations";
import { BRUNO_CTX, runMutator } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import { importedCommentId } from "#chatImport/chat/ids";
import {
  archiveSeed,
  CHAT_CHANNEL,
  CHAT_IMPORT_ID,
  CHAT_WORKSPACE_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  runCircleToEnd,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { NotificationsTest } from "#testFixtures/notifications";

const TEAM_ID = ALL_HANDS_TEAM_ID;

const readHead = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.findUniqueOrThrow({ where: { id: teamId }, select: teamHeadSelect }),
  ).pipe(Effect.map(teamHead));

const readMarks = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMember.findMany({
      where: { teamId },
      select: { id: true, ...teamMemberReadStateSelect },
      orderBy: { id: "asc" },
    }),
  ).pipe(
    Effect.map(
      Array.map((row) => ({
        id: row.id,
        chatReadEntryId: teamMemberReadState(row).chatReadEntryId,
      })),
    ),
  );

const SCOPE = {
  provider: "slack",
  sourceWorkspaceId: CHAT_WORKSPACE_ID,
  importId: CHAT_IMPORT_ID,
} as const;

const commentIdFor = (ts: string, teamId = TEAM_ID) =>
  importedCommentId({
    scope: SCOPE,
    teamId,
    sourceChannelId: CHAT_CHANNEL,
    sourceMessageId: ts,
  });

const PARENT_TS = "1785578400.000100";

const REPLY_TS = "1785578460.000200";

const LOOSE_TS = "1785578520.000300";

const threadRows = (teamId: string) => [
  archiveSeed({
    id: "sam_chat_parent",
    ts: PARENT_TS,
    kind: "threadParent",
    text: "Deploy is stuck on the migration step.",
    teamId,
    reactions: [{ name: "eyes", unicode: "👀", count: 1, sourceUserIds: ["U_LIN"] }],
  }),
  archiveSeed({
    id: "sam_chat_reply",
    ts: REPLY_TS,
    kind: "threadReply",
    authorId: MEMBER_PERSON,
    sourceThreadId: PARENT_TS,
    text: "Looking now",
    teamId,
    editedAt: new Date(Number(REPLY_TS) * 1000 + 30_000),
  }),
  archiveSeed({ id: "sam_chat_loose", ts: LOOSE_TS, text: "Lunch?", teamId }),
];

const chatRows = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.findMany({
      where: { teamId, chatArchiveMessage: { isNot: null } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: { streamEntry: true, reactions: true, author: true },
    }),
  );

describe("runChatCircleStep", () => {
  it.effect(
    "writes history as chat messages at their original time, by their original author",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const sentAt = Date.now();

        yield* runMutator(circleChatClientMutators.send, {
          args: {
            teamId: TEAM_ID,
            id: createId(),
            eventId: createUlid(sentAt),
            createdAt: sentAt,
            content: textDocument("Morning all"),
          },
          ctx: BRUNO_CTX,
        });

        const before = yield* readHead(TEAM_ID);
        const readBefore = yield* readMarks(TEAM_ID);

        yield* seedChatImport({ teamId: TEAM_ID });
        yield* db.chatArchiveMessage.createMany({ data: threadRows(TEAM_ID) });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const rows = yield* chatRows(TEAM_ID);
        const [parent, reply, loose] = rows;
        const member = yield* db.actor.findFirstOrThrow({
          where: { memberId: "chat-member-lin" },
          select: { id: true },
        });

        expect(Array.map(rows, ({ id }) => id)).toEqual([
          commentIdFor(PARENT_TS),
          commentIdFor(REPLY_TS),
          commentIdFor(LOOSE_TS),
        ]);
        expect(rows.every(({ postId, filing }) => postId === null && filing === "machine")).toBe(
          true,
        );
        expect(parent).toMatchObject({
          content: textDocument("Deploy is stuck on the migration step."),
          createdAt: new Date(Number(PARENT_TS) * 1000),
          replyToMessageId: null,
        });
        expect(parent?.author.kind).toBe("imported");
        expect(parent?.reactions).toEqual([
          expect.objectContaining({ emoji: "👀", actorId: member.id }),
        ]);
        expect(reply).toMatchObject({
          authorId: member.id,
          replyToMessageId: commentIdFor(PARENT_TS),
          editedAt: new Date(Number(REPLY_TS) * 1000 + 30_000),
        });
        expect(loose?.replyToMessageId).toBeNull();
        expect(
          Array.map(rows, ({ streamEntry }) =>
            streamEntry === null ? null : decodeUlidTime(streamEntry.id),
          ),
        ).toEqual(Array.map(rows, ({ createdAt }) => createdAt.getTime()));
        expect(
          yield* db.chatArchiveMessage.findMany({
            where: { importId: CHAT_IMPORT_ID },
            orderBy: { id: "asc" },
            select: { id: true, commentId: true, materializedAt: true },
          }),
        ).toEqual([
          { id: "sam_chat_loose", commentId: loose?.id, materializedAt: expect.any(Date) },
          { id: "sam_chat_parent", commentId: parent?.id, materializedAt: expect.any(Date) },
          { id: "sam_chat_reply", commentId: reply?.id, materializedAt: expect.any(Date) },
        ]);
        expect(
          (yield* db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } }))
            .chatMessagesMaterialized,
        ).toBe(3);

        const after = yield* readHead(TEAM_ID);

        expect(before.latestStreamEntryId).not.toBeNull();
        expect(after.latestStreamEntryId).toBe(before.latestStreamEntryId);
        expect(yield* readMarks(TEAM_ID)).toEqual(readBefore);
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "is a no-op when the same history is imported again",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID });
        yield* db.chatArchiveMessage.createMany({ data: threadRows(TEAM_ID) });
        yield* runCircleToEnd({ teamId: TEAM_ID });

        const first = yield* chatRows(TEAM_ID);

        yield* seedChatImport({ teamId: TEAM_ID, importId: "chat-import-again" });
        yield* db.chatArchiveMessage.createMany({
          data: threadRows(TEAM_ID).map((row) => ({
            ...row,
            id: `${row.id}_again`,
            importId: "chat-import-again",
            authorId: `${row.authorId}-chat-import-again`,
          })),
        });

        expect(yield* runCircleToEnd({ importId: "chat-import-again", teamId: TEAM_ID })).toBe(
          "Done",
        );
        expect(Array.map(yield* chatRows(TEAM_ID), ({ id }) => id)).toEqual(
          Array.map(first, ({ id }) => id),
        );
        expect(yield* db.circleStreamEntry.count({ where: { teamId: TEAM_ID } })).toBe(
          first.length,
        );
        expect(
          yield* db.chatArchiveMessage.findMany({
            where: { importId: "chat-import-again" },
            select: { commentId: true, materializedAt: true },
          }),
        ).toEqual(Array.map(first, () => ({ commentId: null, materializedAt: expect.any(Date) })));
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "skips a message the circle already mirrors from the same Slack channel",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID });
        yield* db.chatArchiveMessage.createMany({ data: threadRows(TEAM_ID) });

        const installation = yield* db.connectChatInstallation.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "slack",
            externalWorkspaceId: CHAT_WORKSPACE_ID,
            externalWorkspaceName: "Acme",
            appId: "A123",
            botUserId: "U123",
            installedByExternalUserId: "U999",
          },
          select: { id: true },
        });
        const connection = yield* db.teamConnection.create({ data: {}, select: { id: true } });

        yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "reintersect",
            role: "host",
            status: "active",
            teamId: TEAM_ID,
            displayName: "All Hands",
          },
        });

        const slackPeer = yield* db.teamConnectionPeer.create({
          data: {
            connectionId: connection.id,
            kind: "slack",
            role: "peer",
            status: "active",
            displayName: "#eng",
            chatInstallationId: installation.id,
            chatChannelId: CHAT_CHANNEL,
            chatChannelKind: "text",
          },
          select: { id: true },
        });

        yield* db.connectObject.create({
          data: {
            connectionId: connection.id,
            kind: "message",
            originPeerId: slackPeer.id,
            originRowId: LOOSE_TS,
          },
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(Array.map(yield* chatRows(TEAM_ID), ({ id }) => id)).toEqual([
          commentIdFor(PARENT_TS),
          commentIdFor(REPLY_TS),
        ]);
        expect(
          yield* db.chatArchiveMessage.findUniqueOrThrow({
            where: { id: "sam_chat_loose" },
            select: { commentId: true, materializedAt: true },
          }),
        ).toEqual({ commentId: null, materializedAt: expect.any(Date) });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "gives a circle with no chat yet a stream head nobody has to catch up on",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* updateTeamHead({ teamId: FRENS_TEAM_ID, data: { latestStreamEntryId: null } });
        yield* updateTeamMemberReadStateMany({
          teamMemberIds: Array.map(yield* readMarks(FRENS_TEAM_ID), ({ id }) => id),
          data: { chatReadEntryId: null },
        });
        yield* seedChatImport({ teamId: FRENS_TEAM_ID });
        yield* db.chatArchiveMessage.createMany({ data: threadRows(FRENS_TEAM_ID) });

        expect(yield* runCircleToEnd({ teamId: FRENS_TEAM_ID })).toBe("Done");

        const team = yield* readHead(FRENS_TEAM_ID);
        const newest = yield* db.circleStreamEntry.findFirstOrThrow({
          where: { teamId: FRENS_TEAM_ID },
          orderBy: { id: "desc" },
        });

        expect(team.latestStreamEntryId).toBe(newest.id);
        expect(newest.messageId).toBe(commentIdFor(LOOSE_TS, FRENS_TEAM_ID));
        expect(
          Array.every(
            yield* readMarks(FRENS_TEAM_ID),
            ({ chatReadEntryId }) => chatReadEntryId === newest.id,
          ),
        ).toBe(true);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a fold channel in the archive when its newest message is older than the window",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({
          teamId: TEAM_ID,
          windowStartAt: new Date(Number(PARENT_TS) * 1000 + 86_400_000),
          channels: [
            { sourceChannelId: CHAT_CHANNEL, name: "eng" },
            { sourceChannelId: "C_INCIDENT", name: "incident-42", decision: "fold" },
          ],
        });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "sam_old_incident",
              ts: PARENT_TS,
              text: "Database is down",
              channel: "C_INCIDENT",
              teamId: TEAM_ID,
            }),
          ],
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* chatRows(TEAM_ID)).toEqual([]);
        expect(
          yield* db.chatImportChannel.findFirstOrThrow({
            where: { importId: CHAT_IMPORT_ID, sourceChannelId: "C_INCIDENT" },
            select: { foldSkipReason: true, foldedPostId: true },
          }),
        ).toEqual({ foldSkipReason: "noMessages", foldedPostId: null });
        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* chatRows(TEAM_ID)).toEqual([]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files a fold channel inside the window as one conversation in the chat circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({
          teamId: TEAM_ID,
          channels: [{ sourceChannelId: "C_INCIDENT", name: "incident-42", decision: "fold" }],
        });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "sam_incident_1",
              ts: PARENT_TS,
              text: "Database is down",
              channel: "C_INCIDENT",
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "sam_incident_2",
              ts: REPLY_TS,
              authorId: MEMBER_PERSON,
              text: "Failing over now",
              channel: "C_INCIDENT",
              teamId: TEAM_ID,
            }),
          ],
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const rows = yield* chatRows(TEAM_ID);
        const channel = yield* db.chatImportChannel.findFirstOrThrow({
          where: { importId: CHAT_IMPORT_ID, sourceChannelId: "C_INCIDENT" },
          select: { foldedPostId: true },
        });

        expect(channel.foldedPostId).not.toBeNull();
        expect(Array.map(rows, ({ postId }) => postId)).toEqual([
          channel.foldedPostId,
          channel.foldedPostId,
        ]);
        expect(rows.every(({ streamEntry }) => streamEntry !== null)).toBe(true);
        expect(
          yield* db.teamMessageBoardPost.findUniqueOrThrow({
            where: { id: channel.foldedPostId ?? "" },
            select: { fromChat: true, teamId: true },
          }),
        ).toEqual({ fromChat: true, teamId: TEAM_ID });
        expect(
          Array.map((yield* (yield* MeilisearchTest).getPosts).added, ({ id }) => id),
        ).toContain(channel.foldedPostId);
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes nothing into a conversations-only circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.team.update({ where: { id: FRENS_TEAM_ID }, data: { kind: "posts" } });
        yield* seedChatImport({ teamId: FRENS_TEAM_ID });
        yield* db.chatArchiveMessage.createMany({ data: threadRows(FRENS_TEAM_ID) });

        expect(yield* runCircleToEnd({ teamId: FRENS_TEAM_ID })).toBe("NotChat");
        expect(
          yield* db.teamMessageBoardPostComment.count({
            where: { teamId: FRENS_TEAM_ID, postId: null },
          }),
        ).toBe(0);
        expect(yield* db.circleStreamEntry.count({ where: { teamId: FRENS_TEAM_ID } })).toBe(0);
        expect(
          yield* db.chatArchiveMessage.count({
            where: { importId: CHAT_IMPORT_ID, materializedAt: { not: null } },
          }),
        ).toBe(0);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );
});
