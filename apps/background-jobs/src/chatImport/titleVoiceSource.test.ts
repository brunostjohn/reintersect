import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { runSlackChannelFold } from "#chatImport/fold";
import { loadPromotionCandidates, promoteThread } from "#chatImport/promotion";
import { ChatImportSchedulingTest } from "#chatImport/scheduling";
import { loadTitleVoiceInput } from "#chatImport/titleVoiceSource";

const IMPORT_ID = "chat-import-title-source";

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), ChatImportSchedulingTest);

const at = (minute: number) => new Date(Date.UTC(2026, 2, 2, 9, minute));

interface RowOptions {
  readonly id: string;
  readonly channel: string;
  readonly minute: number;
  readonly kind: "message" | "threadParent" | "threadReply";
  readonly authorId: string;
  readonly text: string;
  readonly threadMinute?: number;
}

const tsAt = (minute: number) => `${at(minute).getTime() / 1000}.000100`;

const row = ({ id, channel, minute, kind, authorId, text, threadMinute }: RowOptions) => ({
  id,
  organizationId: REINTERSECT_ORG_ID,
  importId: IMPORT_ID,
  teamId: BRUNO_TEAM_ID,
  sourceChannelId: channel,
  provider: "slack" as const,
  sourceChannelName: channel === "C_INC" ? "incident-db" : "eng",
  sourceMessageId: tsAt(minute),
  sourceThreadId: threadMinute === undefined ? null : tsAt(threadMinute),
  kind,
  authorId,
  content: textDocument(text),
  plainText: text,
  createdAt: at(minute),
});

const seed = Effect.gen(function* () {
  const db = yield* PrismaService;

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
        create: [
          {
            sourceChannelId: "C_INC",
            name: "incident-db",
            purpose: "Primary database outage",
            decision: "fold",
            groupId: "group-eng",
            isArchived: true,
          },
          { sourceChannelId: "C_ENG", name: "eng", groupId: "group-eng" },
        ],
      },
    },
  });
  yield* db.chatImportPerson.createMany({
    data: [
      { id: "person-kai", importId: IMPORT_ID, sourceUserId: "U_KAI", displayName: "Kai" },
      { id: "person-lin", importId: IMPORT_ID, sourceUserId: "U_LIN", displayName: "Lin" },
      {
        id: "person-bot",
        importId: IMPORT_ID,
        sourceUserId: "B_PD",
        displayName: "PagerDuty",
        isBot: true,
      },
    ],
  });
  yield* db.chatArchiveMessage.createMany({
    data: [
      row({
        id: "sam_kickoff",
        channel: "C_INC",
        minute: 1,
        kind: "message",
        authorId: "person-kai",
        text: "db is down",
      }),
      ...Array.map(Array.range(2, 9), (minute) =>
        row({
          id: `sam_update_${minute}`,
          channel: "C_INC",
          minute,
          kind: "message",
          authorId: minute % 2 === 0 ? "person-lin" : "person-bot",
          text: `update ${minute}`,
        }),
      ),
      row({
        id: "sam_eng_parent",
        channel: "C_ENG",
        minute: 20,
        kind: "threadParent",
        authorId: "person-kai",
        text: "Who owns the deploy script?",
        threadMinute: 20,
      }),
      row({
        id: "sam_eng_reply",
        channel: "C_ENG",
        minute: 21,
        kind: "threadReply",
        authorId: "person-lin",
        text: "I do",
        threadMinute: 20,
      }),
    ],
  });
});

describe("loadTitleVoiceInput", () => {
  it.effect("feeds a folded channel's purpose, kickoff and first human replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* runSlackChannelFold({ importId: IMPORT_ID, channelId: "C_INC" });

      const channel = yield* db.chatImportChannel.findUniqueOrThrow({
        where: { importId_sourceChannelId: { importId: IMPORT_ID, sourceChannelId: "C_INC" } },
      });
      const input = yield* loadTitleVoiceInput(channel.foldedPostId ?? "");

      expect(input).toEqual(
        Option.some({
          authorName: "Kai",
          channelName: "#incident-db",
          firstMessage: "Primary database outage\n\ndb is down",
          replies: Array.map([2, 4, 6, 8], (minute) => ({
            from: "Lin",
            byAuthor: false,
            text: `update ${minute}`,
          })),
          voiceSample: ["Who owns the deploy script?"],
        }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a promoted thread on its own replies, even in a skipped fold channel", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatImportChannel.updateMany({
        where: { importId: IMPORT_ID, sourceChannelId: "C_ENG" },
        data: { decision: "fold", foldSkipReason: "overCap", purpose: "Engineering chatter" },
      });
      const { threads } = yield* loadPromotionCandidates({
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        after: Option.none(),
      });
      const promoted = yield* Effect.forEach(threads, (thread) =>
        promoteThread({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, thread }),
      );
      const { postId } = Option.getOrThrow(Option.flatten(Array.head(promoted)));
      const input = yield* loadTitleVoiceInput(postId);

      expect(Option.map(input, ({ firstMessage, replies }) => ({ firstMessage, replies }))).toEqual(
        Option.some({
          firstMessage: "Who owns the deploy script?",
          replies: [{ from: "Lin", byAuthor: false, text: "I do" }],
        }),
      );
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a source thread title and skips the voice title", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seed;
      yield* db.chatArchiveMessage.update({
        where: { id: "sam_eng_parent" },
        data: { threadTitle: "Deploy script owner" },
      });
      const { threads } = yield* loadPromotionCandidates({
        importId: IMPORT_ID,
        teamId: BRUNO_TEAM_ID,
        after: Option.none(),
      });
      const promoted = yield* Effect.forEach(threads, (thread) =>
        promoteThread({ importId: IMPORT_ID, teamId: BRUNO_TEAM_ID, thread }),
      );
      const { postId } = Option.getOrThrow(Option.flatten(Array.head(promoted)));
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        select: { title: true },
      });
      const input = yield* loadTitleVoiceInput(postId);

      expect(post.title).toEqual(textDocument("Deploy script owner"));
      expect(input).toEqual(Option.none());
    }).pipe(Effect.provide(testLayer)),
  );
});
