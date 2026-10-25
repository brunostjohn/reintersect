import type { ChatEntry } from "./chatSchemas";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { updateTeamMemberReadStateMany } from "@reintersect/database/turnState";
import { getChatMessagePermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { voiceMemoNode } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { sharedCircleIds } from "#dmExtras/agent/sharedCircles";
import { pairFromMembers } from "#dmExtras/pair";
import { ReadCircleChatLive } from "./readCircleChatLive";
import {
  atMinute,
  seedAgentActor,
  seedChatCall,
  seedChatCircle,
  seedChatConversation,
  seedChatMessage,
} from "./testFixtures";

const TEST_TIMEOUT = { timeout: 60_000 };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seededDatabase = () => createAllDbsLayer({ seed: true });

const as =
  (subject: typeof BRUNO) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, CurrentUser, subject);

interface CircleTurnOptions {
  readonly circleId: string;
  readonly allowedCircleIds: ReadonlyArray<string>;
  readonly connectedCircle: boolean;
}

const inCircleTurn =
  ({ circleId, allowedCircleIds, connectedCircle }: CircleTurnOptions) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(
      Effect.provideService(
        ToolAudience,
        Audience.Circle({
          circleId,
          allowedCircleIds,
          sourcePostId: "source-post",
          sourceReplyId: Option.none(),
        }),
      ),
      Effect.provideService(AgentConversationContext, { memory: { connectedCircle } } as never),
      as(BRUNO),
    );

const keys = (entries: ReadonlyArray<ChatEntry>) =>
  Array.map(entries, (entry) => (entry.kind === "conversation" ? entry.conversation.id : entry.id));

interface SeedMessagesOptions {
  readonly teamId: string;
  readonly prefix: string;
  readonly authors: ReadonlyArray<string>;
}

const seedMessages = ({ teamId, prefix, authors }: SeedMessagesOptions) =>
  Effect.forEach(authors, (authorId, index) =>
    seedChatMessage({
      teamId,
      id: `${prefix}-${index + 1}`,
      text: `Message ${index + 1}`,
      minute: index + 1,
      authorId,
    }),
  );

describe("ReadCircleChat paging", () => {
  it.effect(
    "reads the latest page, then pages back, forward and around a message with cursors",
    () =>
      Effect.gen(function* () {
        const teamId = yield* seedChatCircle({ slug: "paging-chat" });
        const entryIds = yield* seedMessages({
          teamId,
          prefix: "paging",
          authors: Array.replicate(BRUNO_MEMBER_ID, 7),
        });

        const latest = yield* ReadCircleChatLive({ circleId: teamId, limit: 3 }).pipe(as(BRUNO));

        const back = yield* ReadCircleChatLive({
          circleId: teamId,
          from: "message",
          messageId: latest.beforeCursor,
          direction: "before",
          limit: 3,
        }).pipe(as(BRUNO));
        const forward = yield* ReadCircleChatLive({
          messageId: back.afterCursor,
          direction: "after",
          limit: 2,
        }).pipe(as(BRUNO));
        const around = yield* ReadCircleChatLive({ messageId: "paging-4", limit: 3 }).pipe(
          as(BRUNO),
        );

        expect(keys(latest.entries)).toStrictEqual(["paging-5", "paging-6", "paging-7"]);
        expect(latest.beforeCursor).toBe(entryIds[4]);
        expect(latest.afterCursor).toBeUndefined();
        expect(latest.circle).toMatchObject({ id: teamId, slug: "paging-chat" });
        expect(latest.entries[0]).toMatchObject({
          kind: "message",
          text: "Message 5",
          sentAt: atMinute(5),
          conversation: null,
          link: getChatMessagePermalink({
            origin: appUrl,
            teamSlug: "paging-chat",
            messageId: "paging-5",
          }),
        });
        expect(keys(back.entries)).toStrictEqual(["paging-2", "paging-3", "paging-4"]);
        expect(back.beforeCursor).toBe(entryIds[1]);
        expect(back.afterCursor).toBe(entryIds[3]);
        expect(keys(forward.entries)).toStrictEqual(["paging-5", "paging-6"]);
        expect(forward.beforeCursor).toBe(entryIds[4]);
        expect(forward.afterCursor).toBe(entryIds[5]);
        expect(keys(around.entries)).toStrictEqual(["paging-3", "paging-4", "paging-5"]);
        expect(around.beforeCursor).toBe(entryIds[2]);
        expect(around.afterCursor).toBe(entryIds[4]);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("ReadCircleChat from lastRead", () => {
  it.effect(
    "reads what the caller has not seen and counts it without their own messages",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedChatCircle({ slug: "unread-chat" });
        const entryIds = yield* seedMessages({
          teamId,
          prefix: "unread",
          authors: [
            FABIA_MEMBER_ID,
            FABIA_MEMBER_ID,
            FABIA_MEMBER_ID,
            BRUNO_MEMBER_ID,
            FABIA_MEMBER_ID,
            FABIA_MEMBER_ID,
          ],
        });
        const { id: teamMemberId } = yield* db.teamMember.findUniqueOrThrow({
          where: { teamId_memberId: { teamId, memberId: BRUNO_MEMBER_ID } },
          select: { id: true },
        });
        const markRead = (entryId: string) =>
          updateTeamMemberReadStateMany({
            teamMemberIds: [teamMemberId],
            data: { chatReadEntryId: entryId },
          });

        yield* markRead(entryIds[1]);

        const unread = yield* ReadCircleChatLive({ circleId: teamId, from: "lastRead" }).pipe(
          as(BRUNO),
        );
        const alreadyRead = yield* ReadCircleChatLive({
          circleId: teamId,
          from: "lastRead",
          direction: "before",
          limit: 2,
        }).pipe(as(BRUNO));
        const neverOpened = yield* ReadCircleChatLive({
          circleId: teamId,
          from: "lastRead",
          limit: 2,
        }).pipe(as(FABIA));

        yield* markRead(entryIds[5]);

        const caughtUp = yield* ReadCircleChatLive({ circleId: teamId, from: "lastRead" }).pipe(
          as(BRUNO),
        );

        expect(keys(unread.entries)).toStrictEqual([
          "unread-3",
          "unread-4",
          "unread-5",
          "unread-6",
        ]);
        expect(unread.unreadCount).toBe(3);
        expect(unread.beforeCursor).toBe(entryIds[2]);
        expect(unread.afterCursor).toBeUndefined();
        expect(keys(alreadyRead.entries)).toStrictEqual(["unread-1", "unread-2"]);
        expect(alreadyRead.afterCursor).toBe(entryIds[1]);
        expect(keys(neverOpened.entries)).toStrictEqual(["unread-5", "unread-6"]);
        expect(neverOpened.unreadCount).toBeUndefined();
        expect(neverOpened.note).toContain("has not opened this chat");
        expect(caughtUp.entries).toStrictEqual([]);
        expect(caughtUp.unreadCount).toBe(0);
        expect(caughtUp.note).toContain("Nothing is new");
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("ReadCircleChat entries", () => {
  it.effect(
    "shows filed and unfiled messages, inline replies, reactions, files, calls and long text",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedChatCircle({ slug: "shapes-chat" });
        const startEntryId = yield* seedChatConversation({
          teamId,
          id: "shapes-convo",
          title: "Pricing page copy",
          minute: 1,
          phase: "waiting",
        });

        yield* seedChatMessage({
          teamId,
          id: "shapes-filed",
          text: "Can we drop the annual toggle?",
          minute: 2,
          authorId: FABIA_MEMBER_ID,
          postId: "shapes-convo",
        });
        yield* seedChatMessage({
          teamId,
          id: "shapes-reply",
          text: "Yes, and move the FAQ up.",
          minute: 3,
          replyToMessageId: "shapes-filed",
        });
        yield* seedChatMessage({
          teamId,
          id: "shapes-long",
          text: "word ".repeat(400),
          minute: 4,
        });

        const callEntryId = yield* seedChatCall({
          teamId,
          id: "shapes-call",
          title: "Pricing sync",
          minute: 5,
        });

        yield* db.teamMessageBoardPostCommentReaction.createMany({
          data: [
            { commentId: "shapes-filed", emoji: "👍", actorId: BRUNO_MEMBER_ID },
            { commentId: "shapes-filed", emoji: "🎉", actorId: BRUNO_MEMBER_ID },
            { commentId: "shapes-filed", emoji: "👍", actorId: FABIA_MEMBER_ID },
          ],
        });

        const upload = yield* db.fileUpload.create({
          data: {
            fileName: "pricing.png",
            mimeType: "image/png",
            fileSize: 2048,
            memberId: BRUNO_MEMBER_ID,
            bucket: "test",
            objectUrl: "https://files.example.com/pricing.png",
            status: "Uploaded",
            commentId: "shapes-reply",
            teamId,
          },
          select: { id: true },
        });

        const { entries } = yield* ReadCircleChatLive({ circleId: teamId }).pipe(as(BRUNO));
        const [start, filed, reply, long, call] = entries;
        const link = (messageId: string) =>
          getChatMessagePermalink({ origin: appUrl, teamSlug: "shapes-chat", messageId });
        const conversation = { id: "shapes-convo", title: "Pricing page copy", phase: "waiting" };

        expect(keys(entries)).toStrictEqual([
          "shapes-convo",
          "shapes-filed",
          "shapes-reply",
          "shapes-long",
          "shapes-call",
        ]);
        expect(start).toStrictEqual({
          kind: "conversation",
          at: atMinute(1),
          conversation,
          link: link(startEntryId),
        });
        expect(filed).toMatchObject({
          conversation,
          reactions: expect.stringMatching(/^👍 [^;]+, [^;]+; 🎉 [^;,]+$/u),
        });
        expect(filed).not.toHaveProperty("replyTo");
        expect(reply).toMatchObject({
          conversation: null,
          replyTo: {
            id: "shapes-filed",
            author: filed.kind === "message" ? filed.author : "",
            excerpt: "Can we drop the annual toggle?",
          },
          attachments: [{ assetId: upload.id, name: "pricing.png", kind: "image" }],
        });
        expect(long).toMatchObject({ kind: "message", truncated: true });
        expect(long.kind === "message" && long.text.endsWith("…")).toBe(true);
        expect(long.kind === "message" && long.text.length <= 1203).toBe(true);
        expect(call).toStrictEqual({
          kind: "call",
          id: "shapes-call",
          at: atMinute(5),
          title: "Pricing sync",
          status: "ended",
          transcriptHint: "Use ReadCallTranscript with this call id",
          link: link(callEntryId),
        });
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "reads a voice memo as its transcript and a live call with its headline",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedChatCircle({ slug: "memo-chat" });

        yield* seedChatMessage({ teamId, id: "memo-message", text: "", minute: 1 });
        yield* seedChatCall({ teamId, id: "memo-call", title: "Standup", minute: 2 });
        yield* db.call.update({
          where: { id: "memo-call" },
          data: { status: "live", liveHeadline: "Picking the pricing floor" },
        });

        const upload = yield* db.fileUpload.create({
          data: {
            fileName: "memo.webm",
            mimeType: "audio/webm",
            fileSize: 48_000,
            memberId: BRUNO_MEMBER_ID,
            bucket: "test",
            objectUrl: "https://files.example.com/memo.webm",
            status: "Uploaded",
            commentId: "memo-message",
            teamId,
          },
          select: { id: true },
        });

        yield* db.teamMessageBoardPostComment.update({
          where: { id: "memo-message" },
          data: {
            content: {
              type: "doc",
              content: [
                voiceMemoNode({
                  id: upload.id,
                  durationMs: 42_000,
                  peaks: [0.5],
                  mimeType: "audio/webm",
                  size: 48_000,
                }),
              ],
            },
          },
        });

        const memo = yield* db.voiceMemo.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            fileUploadId: upload.id,
            teamId,
            commentId: "memo-message",
            senderMemberId: BRUNO_MEMBER_ID,
            durationMs: 42_000,
            status: "ready",
          },
          select: { id: true },
        });
        const speaker = yield* db.voiceMemoSpeaker.create({
          data: { memoId: memo.id, index: 0, resolution: "unknown" },
          select: { id: true },
        });

        yield* db.voiceMemoSegment.create({
          data: {
            memoId: memo.id,
            seq: 0,
            speakerId: speaker.id,
            startMs: 1000,
            endMs: 5000,
            text: "Floor is forty.",
            wordCount: 3,
          },
        });

        const { entries } = yield* ReadCircleChatLive({ circleId: teamId }).pipe(as(BRUNO));
        const [message, call] = entries;

        expect(message).toMatchObject({
          kind: "message",
          text: `[voice memo 0:42 asset:${upload.id}]\n[0:01] Voice 1: Floor is forty.`,
        });
        expect(call).toMatchObject({
          kind: "call",
          status: "live",
          headline: "Picking the pricing floor",
          transcriptHint: "Use ReadCallTranscript with this call id",
        });
        expect(call).not.toHaveProperty("overview");
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("ReadCircleChat access", () => {
  it.effect(
    "refuses a chat the caller, the circle audience or the pair cannot see",
    () =>
      Effect.gen(function* () {
        const teamId = yield* seedChatCircle({
          slug: "private-chat",
          memberIds: [BRUNO_MEMBER_ID],
        });

        yield* seedChatMessage({ teamId, id: "private-1", text: "Only Bruno is here", minute: 1 });

        const pair = Audience.Pair({
          memberIds: [BRUNO_MEMBER_ID, FABIA_MEMBER_ID],
          allowedCircleIds: yield* sharedCircleIds(
            pairFromMembers(BRUNO_MEMBER_ID, FABIA_MEMBER_ID, REINTERSECT_ORG_ID),
          ),
          sourceMessageId: "pair-source",
        });
        const tags = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
          Effect.map(Effect.flip(effect), ({ _tag }) => _tag);

        const outsider = yield* tags(ReadCircleChatLive({ circleId: teamId }).pipe(as(FABIA)));
        const outsiderAnchor = yield* tags(
          ReadCircleChatLive({ messageId: "private-1" }).pipe(as(FABIA)),
        );
        const otherAudience = yield* tags(
          ReadCircleChatLive({ circleId: teamId }).pipe(
            inCircleTurn({
              circleId: ALL_HANDS_TEAM_ID,
              allowedCircleIds: [ALL_HANDS_TEAM_ID],
              connectedCircle: false,
            }),
          ),
        );
        const pairRead = yield* tags(
          ReadCircleChatLive({ circleId: teamId }).pipe(
            Effect.provideService(ToolAudience, pair),
            as(BRUNO),
          ),
        );
        const noCircle = yield* tags(ReadCircleChatLive({ from: "latest" }).pipe(as(BRUNO)));
        const noSince = yield* tags(
          ReadCircleChatLive({ circleId: teamId, from: "time" }).pipe(as(BRUNO)),
        );
        const own = yield* ReadCircleChatLive({ circleId: teamId }).pipe(as(BRUNO));

        const answeringHere = yield* ReadCircleChatLive({}).pipe(
          inCircleTurn({ circleId: teamId, allowedCircleIds: [teamId], connectedCircle: false }),
        );

        expect(outsider).toBe("CircleUnavailableError");
        expect(outsiderAnchor).toBe("ChatMessageNotFoundError");
        expect(otherAudience).toBe("CircleUnavailableError");
        expect(pairRead).toBe("CircleUnavailableError");
        expect(noCircle).toBe("CircleReadInputError");
        expect(noSince).toBe("CircleReadInputError");
        expect(keys(own.entries)).toStrictEqual(["private-1"]);
        expect(keys(answeringHere.entries)).toStrictEqual(["private-1"]);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "keeps internal, agent and call entries out of a turn a connected workspace reads",
    () =>
      Effect.gen(function* () {
        const teamId = yield* seedChatCircle({ slug: "connected-chat" });
        const agentId = yield* seedAgentActor;

        yield* seedChatMessage({ teamId, id: "connected-shared", text: "Ship Friday?", minute: 1 });
        yield* seedChatMessage({
          teamId,
          id: "connected-internal",
          text: "Our margin is thin here",
          minute: 2,
          internal: true,
        });
        yield* seedChatMessage({
          teamId,
          id: "connected-agent",
          text: "I filed that.",
          minute: 3,
          authorId: agentId,
        });
        yield* seedChatMessage({
          teamId,
          id: "connected-reply",
          text: "Agreed",
          minute: 4,
          authorId: FABIA_MEMBER_ID,
          replyToMessageId: "connected-internal",
        });
        yield* seedChatCall({ teamId, id: "connected-call", title: "Margin review", minute: 5 });

        const turn = { circleId: teamId, allowedCircleIds: [teamId] };
        const shared = yield* ReadCircleChatLive({}).pipe(
          inCircleTurn({ ...turn, connectedCircle: true }),
        );
        const open = yield* ReadCircleChatLive({}).pipe(
          inCircleTurn({ ...turn, connectedCircle: false }),
        );

        expect(keys(shared.entries)).toStrictEqual(["connected-shared", "connected-reply"]);
        expect(shared.entries[1]).not.toHaveProperty("replyTo");
        expect(keys(open.entries)).toStrictEqual([
          "connected-shared",
          "connected-internal",
          "connected-agent",
          "connected-reply",
          "connected-call",
        ]);
        expect(open.entries[3]).toMatchObject({ replyTo: { id: "connected-internal" } });
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});

describe("ReadCircleChat surfaced notes", () => {
  it.effect(
    "carries the hint Reintersect surfaced under a message as its own note",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedChatCircle({ slug: "surfaced-chat" });

        yield* seedMessages({
          teamId,
          prefix: "surfaced",
          authors: [FABIA_MEMBER_ID, BRUNO_MEMBER_ID],
        });
        yield* db.postReplyHint.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            replyId: "surfaced-1",
            status: "answered",
            answer: "Fabia owns the rollback.",
            citations: [],
            promptVersion: "test",
            modelId: "test",
          },
        });

        const read = yield* ReadCircleChatLive({ circleId: teamId }).pipe(as(BRUNO));

        expect(read.entries).toMatchObject([
          {
            kind: "message",
            id: "surfaced-1",
            surfaced: [
              `Reintersect's hint under this message, not the author's words: "Fabia owns the rollback."`,
            ],
          },
          { kind: "message", id: "surfaced-2" },
        ]);
        expect(read.entries[1]).not.toHaveProperty("surfaced");
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});
