import type { ChatChunkPlan } from "#chatImport/chat/types";
import { describe, expect, it } from "@effect/vitest";
import { FRENS_TEAM_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit, Option } from "effect";
import { fileImportedConversation } from "#chatImport/chat/conversations";
import { settleEmptyStreamHead } from "#chatImport/chat/head";
import { importedEntryId } from "#chatImport/chat/ids";
import { runChatCircleStep } from "#chatImport/chat/run";
import {
  archiveSeed,
  CHAT_IMPORT_ID,
  ChatImportTestLayer,
  MEMBER_PERSON,
  seedChatImport,
} from "#chatImport/chat/testFixtures";
import { ChatCircleNotChatError, writeChatChunk } from "#chatImport/chat/write";
import { runBackfillPass } from "#chatImport/structure/pass";
import { circleScope } from "#circleChat/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";

const TEAM_ID = FRENS_TEAM_ID;

const CIRCLE = circleScope({
  teamId: TEAM_ID,
  organizationId: REINTERSECT_ORG_ID,
  kind: "posts",
  visibility: "private",
});

const CREATED_AT = new Date(1_785_578_400_000);

const chatRowsIn = (teamId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return {
      unfiled: yield* db.teamMessageBoardPostComment.count({ where: { teamId, postId: null } }),
      entries: yield* db.circleStreamEntry.count({ where: { teamId } }),
      machineConversations: yield* db.teamMessageBoardPost.count({
        where: { teamId, fromChat: true },
      }),
    };
  });

const conversationsOnly = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.team.update({ where: { id: TEAM_ID }, data: { kind: "posts" } });

  const chatImport = yield* seedChatImport({ teamId: TEAM_ID });

  yield* db.chatArchiveMessage.createMany({
    data: [
      archiveSeed({
        id: "sam_invariant_1",
        ts: "1785578400.000100",
        text: "Standup notes for Monday",
        teamId: TEAM_ID,
      }),
      archiveSeed({
        id: "sam_invariant_2",
        ts: "1785578460.000200",
        authorId: MEMBER_PERSON,
        text: "Thanks, reading now",
        teamId: TEAM_ID,
      }),
    ],
  });

  return chatImport;
});

const actorOf = (personId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const person = yield* db.chatImportPerson.findUniqueOrThrow({
      where: { id: personId },
      select: { matchedMemberId: true },
    });

    return yield* db.actor.findFirstOrThrow({
      where: { memberId: person.matchedMemberId },
      select: { id: true },
    });
  });

describe("a conversations-only circle never receives a chat message from an import", () => {
  it.effect(
    "refuses in every writer that could put one there",
    () =>
      Effect.gen(function* () {
        const chatImport = yield* conversationsOnly;
        const before = yield* chatRowsIn(TEAM_ID);
        const author = yield* actorOf(MEMBER_PERSON);
        const plan: ChatChunkPlan = {
          comments: [
            {
              id: "cinvariantcomment0000000001",
              archiveId: "sam_invariant_1",
              content: textDocument("Standup notes for Monday"),
              replyToMessageId: null,
              authorId: author.id,
              createdAt: CREATED_AT,
              editedAt: null,
            },
          ],
          entries: [
            {
              id: importedEntryId({
                createdAtMs: CREATED_AT.getTime(),
                commentId: "cinvariantcomment0000000001",
              }),
              messageId: "cinvariantcomment0000000001",
              createdAt: CREATED_AT,
            },
          ],
          reactions: [],
          uploads: [],
          duplicateArchiveIds: [],
          unreadableArchiveIds: [],
          sourceFileIds: [],
          uploadedFiles: [],
        };

        const written = yield* Effect.exit(
          writeChatChunk({
            importId: CHAT_IMPORT_ID,
            teamId: TEAM_ID,
            plan,
            materializedAt: new Date(),
          }),
        );
        const step = yield* runChatCircleStep({
          chatImport,
          teamId: TEAM_ID,
          phase: "messages",
          after: Option.none(),
          threadAfter: Option.none(),
        });
        const threads = yield* runChatCircleStep({
          chatImport,
          teamId: TEAM_ID,
          phase: "threads",
          after: Option.none(),
          threadAfter: Option.none(),
        });
        const filed = yield* fileImportedConversation({
          circle: CIRCLE,
          requestKey: "invariant-conversation",
          title: "Standup",
          commentIds: ["cinvariantcomment0000000001"],
        });
        const pass = yield* runBackfillPass({
          importId: CHAT_IMPORT_ID,
          teamId: TEAM_ID,
          requestKey: "invariant-pass",
          after: new Date(0),
          through: new Date(),
        });
        const head = yield* settleEmptyStreamHead(TEAM_ID);

        expect(written).toStrictEqual(Exit.fail(new ChatCircleNotChatError({ teamId: TEAM_ID })));
        expect(step).toEqual({ _tag: "NotChat" });
        expect(threads).toEqual({ _tag: "NotChat" });
        expect(filed).toEqual({ postId: Option.none(), filed: 0 });
        expect(pass).toEqual({ _tag: "Closed" });
        expect(head).toBe(false);
        expect(yield* chatRowsIn(TEAM_ID)).toEqual(before);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops mid-import when a circle is switched to conversations only",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const chatImport = yield* conversationsOnly;
        const before = yield* chatRowsIn(TEAM_ID);

        yield* db.team.update({ where: { id: TEAM_ID }, data: { kind: "chat" } });

        const first = yield* runChatCircleStep({
          chatImport,
          teamId: TEAM_ID,
          phase: "messages",
          after: Option.none(),
          threadAfter: Option.none(),
        });
        const written = yield* chatRowsIn(TEAM_ID);

        yield* db.team.update({ where: { id: TEAM_ID }, data: { kind: "posts" } });
        yield* db.chatArchiveMessage.create({
          data: archiveSeed({
            id: "sam_invariant_late",
            ts: "1785578520.000300",
            text: "One more after the switch",
            teamId: TEAM_ID,
          }),
        });

        expect(first._tag).toBe("Continue");
        expect(written.unfiled).toBe(before.unfiled + 2);
        expect(
          yield* runChatCircleStep({
            chatImport,
            teamId: TEAM_ID,
            phase: "messages",
            after: Option.none(),
            threadAfter: Option.none(),
          }),
        ).toEqual({ _tag: "NotChat" });
        expect(yield* chatRowsIn(TEAM_ID)).toEqual(written);
      }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(ChatImportTestLayer)),
    { timeout: 60_000 },
  );
});
