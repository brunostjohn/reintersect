import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { ALL_HANDS_TEAM_ID, BRUNO_TEAM_ID, PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createAllDbsLayer, runMutator, runTransaction } from "#__test__/index";
import {
  circleAgentSystemMutators,
  UnpromptedChatCircleNotChatError,
} from "#mutations/circleAgent";

const ensureAgentActor = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.actor.upsert({
    where: { id: CIRCLE_AGENT_ACTOR_ID },
    create: { id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
    update: {},
  });
});

const CONTENT = textDocument("Here's this week's deploy digest.");

const postArgs = (teamId: string) => ({
  teamId,
  messageId: createId(),
  content: CONTENT,
  turnId: createId(),
});

describe("[zero.system] circleAgent.postUnpromptedChatMessage", () => {
  it.effect(
    "writes an unfiled agent message with its stream entry, in a private circle too",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const args = postArgs(ALL_HANDS_TEAM_ID);
        const posted = yield* runTransaction(
          circleAgentSystemMutators.postUnpromptedChatMessage.effect({ args, ctx: BRUNO_CTX }),
        );
        const message = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: args.messageId },
          select: {
            postId: true,
            teamId: true,
            filing: true,
            authorId: true,
            triggeredByMemberId: true,
            replyToMessageId: true,
            content: true,
          },
        });
        const entry = yield* db.circleStreamEntry.findUniqueOrThrow({
          where: { messageId: args.messageId },
          select: { id: true, kind: true, teamId: true },
        });
        const head = yield* db.teamHead.findUniqueOrThrow({
          where: { id: ALL_HANDS_TEAM_ID },
          select: { latestStreamEntryId: true },
        });

        expect(posted).toEqual({ messageId: args.messageId });
        expect(message).toEqual({
          postId: null,
          teamId: ALL_HANDS_TEAM_ID,
          filing: "pending",
          authorId: CIRCLE_AGENT_ACTOR_ID,
          triggeredByMemberId: null,
          replyToMessageId: null,
          content: CONTENT,
        });
        expect(entry).toMatchObject({ kind: "message", teamId: ALL_HANDS_TEAM_ID });
        expect(head.latestStreamEntryId).toBe(entry.id);
        expect(
          yield* db.proactiveMessage.findUnique({ where: { messageId: args.messageId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps an inline reply target from the same circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const asked = postArgs(ALL_HANDS_TEAM_ID);

        yield* runMutator(circleAgentSystemMutators.postUnpromptedChatMessage, {
          args: asked,
          ctx: BRUNO_CTX,
        });

        const reply = { ...postArgs(ALL_HANDS_TEAM_ID), replyToMessageId: asked.messageId };

        yield* runMutator(circleAgentSystemMutators.postUnpromptedChatMessage, {
          args: reply,
          ctx: BRUNO_CTX,
        });

        expect(
          yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
            where: { id: reply.messageId },
            select: { replyToMessageId: true },
          }),
        ).toEqual({ replyToMessageId: asked.messageId });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "writes the message once when the same id is posted again",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;

        const args = postArgs(ALL_HANDS_TEAM_ID);

        yield* runMutator(circleAgentSystemMutators.postUnpromptedChatMessage, {
          args,
          ctx: BRUNO_CTX,
        });

        const again = yield* runTransaction(
          circleAgentSystemMutators.postUnpromptedChatMessage.effect({ args, ctx: BRUNO_CTX }),
        );

        expect(again).toEqual({ messageId: args.messageId });
        expect(yield* db.circleStreamEntry.count({ where: { messageId: args.messageId } })).toBe(1);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a posts circle",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* ensureAgentActor;
        yield* db.team.update({ where: { id: BRUNO_TEAM_ID }, data: { kind: "posts" } });

        const args = postArgs(BRUNO_TEAM_ID);
        const result = yield* runMutator(circleAgentSystemMutators.postUnpromptedChatMessage, {
          args,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(new UnpromptedChatCircleNotChatError({ teamId: BRUNO_TEAM_ID })),
        );
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: args.messageId } }),
        ).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
