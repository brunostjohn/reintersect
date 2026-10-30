import type { ChatImportFileRow, ClaimedImportFile } from "#chatImport/fileQueue";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  ALL_HANDS_TEAM_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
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
import { BRUNO_CTX, BRUNO_MEMBER_ID, runMutator } from "@reintersect/zero/test";
import { Array, Effect, Option, Ref } from "effect";
import { importedCommentId } from "#chatImport/chat/ids";
import { materializeLateFileRows } from "#chatImport/chat/late";
import { chatCircleTarget, materializeChatRows } from "#chatImport/chat/materialize";
import { runChatCircleStep } from "#chatImport/chat/run";
import { loadOpenChatRows } from "#chatImport/chat/slice";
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
import { CHAT_IMPORT_FILE_MAX_ATTEMPTS } from "#chatImport/constants";
import { commitDownloadedFile } from "#chatImport/fileCommit";
import { chargeAttempt } from "#chatImport/fileQueue";
import { completeFileTrickle } from "#chatImport/finalize";
import { ChatImportSchedulingRecorder } from "#chatImport/scheduling";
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
        expect(loose).toMatchObject({ postId: null, filing: "machine" });
        expect(parent?.postId).not.toBeNull();
        expect(reply?.postId).toBe(parent?.postId);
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
    "files each Slack thread as one conversation and leaves a message without replies loose",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const secondParentTs = "1785578580.000400";
        const secondReplyTs = "1785578640.000500";
        const loneTs = "1785578700.000600";
        const conversations = () =>
          db.teamMessageBoardPost.count({ where: { teamId: TEAM_ID, fromChat: true } });
        const before = yield* conversations();

        yield* seedChatImport({ teamId: TEAM_ID });
        yield* db.chatArchiveMessage.createMany({
          data: [
            ...threadRows(TEAM_ID),
            archiveSeed({
              id: "sam_chat_second_parent",
              ts: secondParentTs,
              kind: "threadParent",
              text: "Can we move the retro to Thursday?",
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "sam_chat_second_reply",
              ts: secondReplyTs,
              kind: "broadcast",
              authorId: MEMBER_PERSON,
              sourceThreadId: secondParentTs,
              text: "Thursday works",
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "sam_chat_lone",
              ts: loneTs,
              text: "Anyone seen the new dashboard?",
              sourceThreadId: loneTs,
              teamId: TEAM_ID,
            }),
          ],
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const postIdOf = (ts: string) =>
          Effect.map(
            db.teamMessageBoardPostComment.findUniqueOrThrow({
              where: { id: commentIdFor(ts) },
              select: { postId: true },
            }),
            ({ postId }) => postId,
          );
        const first = yield* postIdOf(PARENT_TS);
        const second = yield* postIdOf(secondParentTs);

        expect(first).not.toBeNull();
        expect(second).not.toBeNull();
        expect(second).not.toBe(first);
        expect(yield* postIdOf(REPLY_TS)).toBe(first);
        expect(yield* postIdOf(secondReplyTs)).toBe(second);
        expect(yield* postIdOf(LOOSE_TS)).toBeNull();
        expect(yield* postIdOf(loneTs)).toBeNull();
        expect(yield* conversations()).toBe(before + 2);
        expect(yield* (yield* NotificationsTest).getScheduledNotifications).toEqual([]);
        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* conversations()).toBe(before + 2);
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

const DISCORD_SCOPE = {
  provider: "discord",
  sourceWorkspaceId: CHAT_WORKSPACE_ID,
  importId: CHAT_IMPORT_ID,
} as const;

const discordCommentIdFor = (ts: string) =>
  importedCommentId({
    scope: DISCORD_SCOPE,
    teamId: TEAM_ID,
    sourceChannelId: CHAT_CHANNEL,
    sourceMessageId: ts,
  });

const IMAGE_SIZE = 4096;

interface PendingImage {
  readonly archiveId: string;
  readonly sourceFileId: string;
  readonly messageAt: Date;
}

const seedPendingImage = Effect.fn("test.seedPendingImage")(function* ({
  archiveId,
  sourceFileId,
  messageAt,
}: PendingImage) {
  const db = yield* PrismaService;

  const fileUploadId = `upload-${sourceFileId}`;
  const file = yield* db.chatImportFile.create({
    data: {
      importId: CHAT_IMPORT_ID,
      sourceFileId,
      name: "screenshot.png",
      mimetype: "image/png",
      sizeBytes: IMAGE_SIZE,
      downloadUrl: `https://cdn.discordapp.com/attachments/${sourceFileId}/screenshot.png`,
      firstMessageId: archiveId,
      messageAt,
      status: "downloading",
    },
  });

  yield* db.chatArchiveMessageFile.create({
    data: {
      messageId: archiveId,
      importId: CHAT_IMPORT_ID,
      sourceFileId,
      position: 0,
      name: "screenshot.png",
      mimetype: "image/png",
      sizeBytes: IMAGE_SIZE,
      status: "pending",
    },
  });
  yield* db.fileUpload.create({
    data: {
      id: fileUploadId,
      fileName: "screenshot.png",
      mimeType: "image/png",
      fileSize: IMAGE_SIZE,
      memberId: BRUNO_MEMBER_ID,
      uploadLocation: "ChatArchive",
      locationId: archiveId,
      bucket: "aphrodite",
      objectUrl: `${REINTERSECT_ORG_ID}/files/${fileUploadId}`,
      status: "Pending",
    },
  });

  const claimed: ClaimedImportFile = { ...file, downloadUrl: file.downloadUrl ?? "" };

  return { claimed, fileUploadId, file };
});

interface DownloadedImage {
  readonly claimed: ClaimedImportFile;
  readonly fileUploadId: string;
}

const finishDownload = Effect.fn("test.finishDownload")(function* ({
  claimed,
  fileUploadId,
}: DownloadedImage) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } });

  yield* commitDownloadedFile({ file: claimed, fileUploadId, sizeBytes: IMAGE_SIZE });
  yield* materializeLateFileRows({ chatImport, sourceFileId: claimed.sourceFileId });
});

const failDownload = Effect.fn("test.failDownload")(function* (file: ChatImportFileRow) {
  const db = yield* PrismaService;

  const chatImport = yield* db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } });

  yield* chargeAttempt({
    imported: chatImport,
    file: { ...file, attempts: CHAT_IMPORT_FILE_MAX_ATTEMPTS - 1 },
    lastErrorCode: "timeout",
  });
});

const imageNode = (fileUploadId: string) =>
  expect.objectContaining({
    content: expect.arrayContaining([
      expect.objectContaining({
        type: "image",
        attrs: expect.objectContaining({ id: fileUploadId, src: fileUploadId }),
      }),
    ]),
  });

const materializedCount = Effect.flatMap(PrismaService, (db) =>
  db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } }),
).pipe(Effect.map(({ chatMessagesMaterialized }) => chatMessagesMaterialized));

describe("materializeLateFileRows", () => {
  it.effect(
    "writes an image-only Discord message once its image downloads after the run passed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "dam_text",
              ts: PARENT_TS,
              text: "Here is the new logo",
              provider: "discord",
              teamId: TEAM_ID,
            }),
            {
              ...archiveSeed({
                id: "dam_image",
                ts: REPLY_TS,
                text: "",
                provider: "discord",
                teamId: TEAM_ID,
                reactions: [{ name: "fire", unicode: "🔥", count: 1, sourceUserIds: ["U_LIN"] }],
              }),
              content: Prisma.DbNull,
            },
          ],
        });

        const image = yield* seedPendingImage({
          archiveId: "dam_image",
          sourceFileId: "A_LOGO",
          messageAt: new Date(Number(REPLY_TS) * 1000),
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(
          yield* db.chatArchiveMessage.findUniqueOrThrow({
            where: { id: "dam_image" },
            select: { commentId: true, materializedAt: true },
          }),
        ).toEqual({ commentId: null, materializedAt: null });
        expect(yield* materializedCount).toBe(1);

        yield* finishDownload(image);

        const commentId = discordCommentIdFor(REPLY_TS);
        const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
          include: { streamEntry: true, reactions: true },
        });
        const member = yield* db.actor.findFirstOrThrow({
          where: { memberId: "chat-member-lin" },
          select: { id: true },
        });

        expect(comment.content).toEqual(imageNode(image.fileUploadId));
        expect(comment).toMatchObject({
          postId: null,
          filing: "machine",
          teamId: TEAM_ID,
          createdAt: new Date(Number(REPLY_TS) * 1000),
          replyToMessageId: null,
        });
        expect(comment.streamEntry === null ? null : decodeUlidTime(comment.streamEntry.id)).toBe(
          Math.trunc(Number(REPLY_TS) * 1000),
        );
        expect(comment.reactions).toEqual([
          expect.objectContaining({ emoji: "🔥", actorId: member.id }),
        ]);
        expect(
          yield* db.fileUpload.findUniqueOrThrow({
            where: { id: image.fileUploadId },
            select: {
              status: true,
              uploadLocation: true,
              locationId: true,
              commentId: true,
              teamId: true,
            },
          }),
        ).toEqual({
          status: "Uploaded",
          uploadLocation: "Comment",
          locationId: commentId,
          commentId,
          teamId: TEAM_ID,
        });
        expect(
          yield* db.chatArchiveMessage.findUniqueOrThrow({
            where: { id: "dam_image" },
            select: { commentId: true, materializedAt: true },
          }),
        ).toEqual({ commentId, materializedAt: expect.any(Date) });
        expect(yield* materializedCount).toBe(2);

        const written = yield* chatRows(TEAM_ID);

        yield* finishDownload(image);

        expect(yield* chatRows(TEAM_ID)).toEqual(written);
        expect(yield* db.circleStreamEntry.count({ where: { teamId: TEAM_ID } })).toBe(
          written.length,
        );
        expect(yield* materializedCount).toBe(2);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes a placeholder for an image-only Discord message once its image fails after the run passed it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "dam_text",
              ts: PARENT_TS,
              text: "Here is the new logo",
              provider: "discord",
              teamId: TEAM_ID,
            }),
            {
              ...archiveSeed({
                id: "dam_image",
                ts: REPLY_TS,
                text: "",
                authorId: MEMBER_PERSON,
                provider: "discord",
                teamId: TEAM_ID,
              }),
              content: Prisma.DbNull,
            },
          ],
        });

        const image = yield* seedPendingImage({
          archiveId: "dam_image",
          sourceFileId: "A_LOGO",
          messageAt: new Date(Number(REPLY_TS) * 1000),
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* materializedCount).toBe(1);

        yield* failDownload(image.file);

        const commentId = discordCommentIdFor(REPLY_TS);
        const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: commentId },
          include: { streamEntry: true },
        });
        const member = yield* db.actor.findFirstOrThrow({
          where: { memberId: "chat-member-lin" },
          select: { id: true },
        });

        expect(comment.content).toEqual({
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "This file couldn't be brought over from Discord.",
                  marks: [{ type: "italic" }],
                },
              ],
            },
          ],
        });
        expect(comment).toMatchObject({
          postId: null,
          filing: "machine",
          teamId: TEAM_ID,
          authorId: member.id,
          createdAt: new Date(Number(REPLY_TS) * 1000),
        });
        expect(comment.streamEntry === null ? null : decodeUlidTime(comment.streamEntry.id)).toBe(
          Math.trunc(Number(REPLY_TS) * 1000),
        );
        expect(
          yield* db.chatArchiveMessage.findUniqueOrThrow({
            where: { id: "dam_image" },
            select: { commentId: true, materializedAt: true },
          }),
        ).toEqual({ commentId, materializedAt: expect.any(Date) });
        expect(yield* materializedCount).toBe(2);

        const written = yield* chatRows(TEAM_ID);

        yield* failDownload(image.file);

        expect(yield* chatRows(TEAM_ID)).toEqual(written);
        expect(yield* db.circleStreamEntry.count({ where: { teamId: TEAM_ID } })).toBe(
          written.length,
        );
        expect(yield* materializedCount).toBe(2);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files a late image into the conversation its Discord thread already became",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const thread = "1785578390.000000";
        const conversations = () =>
          db.teamMessageBoardPost.count({ where: { teamId: TEAM_ID, fromChat: true } });

        yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "dam_thread_start",
              ts: PARENT_TS,
              text: "Which logo do we ship?",
              provider: "discord",
              sourceThreadId: thread,
              teamId: TEAM_ID,
            }),
            archiveSeed({
              id: "dam_thread_reply",
              ts: REPLY_TS,
              text: "The round one",
              authorId: MEMBER_PERSON,
              provider: "discord",
              sourceThreadId: thread,
              teamId: TEAM_ID,
            }),
            {
              ...archiveSeed({
                id: "dam_thread_image",
                ts: LOOSE_TS,
                text: "",
                provider: "discord",
                sourceThreadId: thread,
                teamId: TEAM_ID,
              }),
              content: Prisma.DbNull,
            },
          ],
        });

        const image = yield* seedPendingImage({
          archiveId: "dam_thread_image",
          sourceFileId: "A_ROUND",
          messageAt: new Date(Number(LOOSE_TS) * 1000),
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const filed = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: discordCommentIdFor(PARENT_TS) },
          select: { postId: true },
        });
        const before = yield* conversations();

        expect(filed.postId).not.toBeNull();

        yield* finishDownload(image);

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: discordCommentIdFor(LOOSE_TS) },
            select: { postId: true, content: true },
          }),
        ).toEqual({ postId: filed.postId, content: imageNode(image.fileUploadId) });
        expect(yield* conversations()).toBe(before);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves messages the run can still write to the run when their images download first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const captionTs = "1785578580.000400";

        yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });
        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "dam_question",
              ts: PARENT_TS,
              text: "Anyone have the final logo?",
              provider: "discord",
              teamId: TEAM_ID,
            }),
            {
              ...archiveSeed({
                id: "dam_answer",
                ts: REPLY_TS,
                text: "",
                authorId: MEMBER_PERSON,
                provider: "discord",
                replyTo: PARENT_TS,
                teamId: TEAM_ID,
              }),
              content: Prisma.DbNull,
            },
            archiveSeed({
              id: "dam_caption",
              ts: captionTs,
              text: "Final logo attached",
              provider: "discord",
              teamId: TEAM_ID,
            }),
          ],
        });

        const answer = yield* seedPendingImage({
          archiveId: "dam_answer",
          sourceFileId: "A_ANSWER",
          messageAt: new Date(Number(REPLY_TS) * 1000),
        });
        const caption = yield* seedPendingImage({
          archiveId: "dam_caption",
          sourceFileId: "A_CAPTION",
          messageAt: new Date(Number(captionTs) * 1000),
        });

        yield* finishDownload(answer);
        yield* finishDownload(caption);

        expect(yield* chatRows(TEAM_ID)).toEqual([]);
        expect(yield* materializedCount).toBe(0);
        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const answered = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: discordCommentIdFor(REPLY_TS) },
          select: { content: true, replyToMessageId: true },
        });

        expect(answered).toEqual({
          content: imageNode(answer.fileUploadId),
          replyToMessageId: discordCommentIdFor(PARENT_TS),
        });
        expect(
          (yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: discordCommentIdFor(captionTs) },
            select: { content: true },
          })).content,
        ).toEqual(imageNode(caption.fileUploadId));
        expect(yield* materializedCount).toBe(3);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links a reply written before its image-only parent once the parent is written",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });
        yield* db.chatArchiveMessage.createMany({
          data: [
            {
              ...archiveSeed({
                id: "dam_logo",
                ts: PARENT_TS,
                text: "",
                provider: "discord",
                teamId: TEAM_ID,
              }),
              content: Prisma.DbNull,
            },
            archiveSeed({
              id: "dam_logo_reply",
              ts: REPLY_TS,
              text: "Ship it",
              authorId: MEMBER_PERSON,
              provider: "discord",
              replyTo: PARENT_TS,
              teamId: TEAM_ID,
            }),
          ],
        });

        const logo = yield* seedPendingImage({
          archiveId: "dam_logo",
          sourceFileId: "A_LOGO",
          messageAt: new Date(Number(PARENT_TS) * 1000),
        });
        const replyLink = db.teamMessageBoardPostComment
          .findUniqueOrThrow({
            where: { id: discordCommentIdFor(REPLY_TS) },
            select: { replyToMessageId: true },
          })
          .pipe(Effect.map(({ replyToMessageId }) => replyToMessageId));

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* replyLink).toBeNull();

        yield* finishDownload(logo);

        expect(
          (yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: discordCommentIdFor(PARENT_TS) },
            select: { content: true },
          })).content,
        ).toEqual(imageNode(logo.fileUploadId));
        expect(yield* replyLink).toBe(discordCommentIdFor(PARENT_TS));
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );
});

const INCIDENT_CHANNEL = "C_INCIDENT";

const incidentShot = (id: string) => ({
  ...archiveSeed({
    id,
    ts: PARENT_TS,
    text: "",
    provider: "discord",
    channel: INCIDENT_CHANNEL,
    teamId: TEAM_ID,
  }),
  content: Prisma.DbNull,
});

const readIncidentFold = Effect.flatMap(PrismaService, (db) =>
  db.chatImportChannel.findFirstOrThrow({
    where: { importId: CHAT_IMPORT_ID, sourceChannelId: INCIDENT_CHANNEL },
    select: { foldSkipReason: true, foldedPostId: true },
  }),
);

const readWritten = (archiveId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.chatArchiveMessage.findUniqueOrThrow({
      where: { id: archiveId },
      select: { commentId: true, comment: { select: { postId: true, content: true } } },
    }),
  );

describe("reconcileLateRows", () => {
  it.effect(
    "writes a reply whose image landed while the run was writing its parent",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const chatImport = yield* seedChatImport({ teamId: TEAM_ID, provider: "discord" });

        yield* db.chatArchiveMessage.createMany({
          data: [
            archiveSeed({
              id: "dam_question",
              ts: PARENT_TS,
              text: "Anyone have the final logo?",
              provider: "discord",
              teamId: TEAM_ID,
            }),
            {
              ...archiveSeed({
                id: "dam_answer",
                ts: REPLY_TS,
                text: "",
                authorId: MEMBER_PERSON,
                provider: "discord",
                replyTo: PARENT_TS,
                teamId: TEAM_ID,
              }),
              content: Prisma.DbNull,
            },
          ],
        });

        const answer = yield* seedPendingImage({
          archiveId: "dam_answer",
          sourceFileId: "A_ANSWER",
          messageAt: new Date(Number(REPLY_TS) * 1000),
        });
        const question = yield* loadOpenChatRows({
          importId: CHAT_IMPORT_ID,
          where: { id: "dam_question" },
        });

        yield* finishDownload(answer);

        expect((yield* readWritten("dam_answer")).commentId).toBeNull();

        yield* materializeChatRows({
          chatImport,
          target: chatCircleTarget(chatImport, TEAM_ID),
          rows: Array.map(question, ({ row }) => row),
        });

        expect((yield* readWritten("dam_answer")).commentId).toBeNull();
        expect(
          yield* runChatCircleStep({
            chatImport,
            teamId: TEAM_ID,
            phase: "messages",
            after: Option.some({
              afterCreatedAt: new Date(Number(REPLY_TS) * 1000).toISOString(),
              afterId: "dam_answer",
            }),
            threadAfter: Option.none(),
          }),
        ).toMatchObject({ _tag: "Continue", phase: "threads" });
        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: discordCommentIdFor(REPLY_TS) },
            select: { content: true, replyToMessageId: true },
          }),
        ).toEqual({
          content: imageNode(answer.fileUploadId),
          replyToMessageId: discordCommentIdFor(PARENT_TS),
        });
        expect(yield* materializedCount).toBe(2);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a fold channel open while its only images download and folds them once they land",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedChatImport({
          teamId: TEAM_ID,
          provider: "discord",
          channels: [{ sourceChannelId: INCIDENT_CHANNEL, name: "incident-42", decision: "fold" }],
        });
        yield* db.chatArchiveMessage.createMany({ data: [incidentShot("dam_incident_shot")] });

        const shot = yield* seedPendingImage({
          archiveId: "dam_incident_shot",
          sourceFileId: "A_INCIDENT",
          messageAt: new Date(Number(PARENT_TS) * 1000),
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* readIncidentFold).toEqual({ foldSkipReason: null, foldedPostId: null });

        yield* finishDownload(shot);

        expect(yield* readIncidentFold).toEqual({ foldSkipReason: null, foldedPostId: null });
        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const fold = yield* readIncidentFold;

        expect(fold.foldedPostId).not.toBeNull();
        expect((yield* readWritten("dam_incident_shot")).comment).toEqual({
          postId: fold.foldedPostId,
          content: imageNode(shot.fileUploadId),
        });
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes what the file hooks missed when the files finish and restarts a circle with an open fold",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seedChatImport({
          teamId: TEAM_ID,
          provider: "discord",
          channels: [
            { sourceChannelId: CHAT_CHANNEL, name: "eng" },
            { sourceChannelId: INCIDENT_CHANNEL, name: "incident-42", decision: "fold" },
          ],
        });
        yield* db.chatArchiveMessage.createMany({ data: [incidentShot("dam_incident_lost")] });

        const lost = yield* seedPendingImage({
          archiveId: "dam_incident_lost",
          sourceFileId: "A_LOST",
          messageAt: new Date(Number(PARENT_TS) * 1000),
        });

        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");
        expect(yield* readIncidentFold).toEqual({ foldSkipReason: null, foldedPostId: null });

        yield* db.chatImportFile.update({
          where: { id: lost.file.id },
          data: { status: "failed", attempts: CHAT_IMPORT_FILE_MAX_ATTEMPTS },
        });
        yield* db.chatArchiveMessageFile.updateMany({
          where: { importId: CHAT_IMPORT_ID, sourceFileId: "A_LOST" },
          data: { status: "failed" },
        });
        yield* db.chatImport.update({
          where: { id: CHAT_IMPORT_ID },
          data: { filesStatus: "running", followUpsScheduledAt: new Date() },
        });

        expect((yield* readWritten("dam_incident_lost")).commentId).toBeNull();

        yield* completeFileTrickle(CHAT_IMPORT_ID);

        expect((yield* readWritten("dam_incident_lost")).comment).toEqual({
          postId: null,
          content: expect.objectContaining({ type: "doc" }),
        });
        expect(yield* Ref.get(recorder)).toContainEqual({
          job: "promote",
          importId: CHAT_IMPORT_ID,
          teamId: TEAM_ID,
          restartKey: "files-settled",
        });
        expect(
          (yield* db.chatImport.findUniqueOrThrow({ where: { id: CHAT_IMPORT_ID } })).filesStatus,
        ).toBe("completed");
        expect(yield* runCircleToEnd({ teamId: TEAM_ID })).toBe("Done");

        const fold = yield* readIncidentFold;

        expect(fold.foldedPostId).not.toBeNull();
        expect((yield* readWritten("dam_incident_lost")).comment?.postId).toBe(fold.foldedPostId);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );
});
