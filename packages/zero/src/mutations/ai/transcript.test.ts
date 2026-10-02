import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Array, type Context, Effect } from "effect";
import { createAllDbsLayer, runTransaction } from "#__test__/index";
import { deleteTurnTranscript, upsertTranscriptRows } from "#mutations/ai/transcript";

const parts = (...values: unknown[]) => values as TranscriptPart[];

const TURN = parts(
  { type: "step-start", startedAt: 1000 },
  { type: "reasoning", state: "done", text: "**Checking the inbox**" },
  {
    type: "tool-SearchConnectorTools",
    toolCallId: "search-1",
    state: "output-available",
    input: { query: "gmail" },
    output: { tools: [] },
  },
  { type: "text", state: "done", text: "Found it." },
);

const seedTurn = Effect.fn("test.seedTurn")(function* () {
  const db = yield* PrismaService;
  const conversationId = createId();
  const messageId = createId();
  const eventId = createUlid(Date.now());

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "New Chat",
    },
  });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: messageId,
      conversationId,
      message: { id: messageId, role: "assistant", parts: [] },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId: messageId },
  });

  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: eventId, sortPath: eventId },
    message: { id: messageId, parts: TURN },
    settled: true,
  });

  return { conversationId, messageId, eventId, rows };
});

interface SeededTurn {
  readonly conversationId: string;
  readonly messageId: string;
  readonly eventId: string;
}

const tierCounts = Effect.fn("test.tierCounts")(function* (turn: SeededTurn) {
  const db = yield* PrismaService;

  return {
    segments: yield* db.memberAgentConversationAssistantSegment.count({
      where: { assistantMessageId: turn.messageId },
    }),
    items: yield* db.memberAgentConversationAssistantItem.count({
      where: { assistantMessageId: turn.messageId },
    }),
    details: yield* db.memberAgentConversationAssistantItemDetail.count({
      where: { conversationId: turn.conversationId },
    }),
    children: yield* db.memberAgentConversationEvent.count({ where: { parentId: turn.eventId } }),
  };
});

type TransactionMutate = Context.Tag.Service<typeof TransactionService>["mutate"];

interface LoggedDeletesOptions {
  readonly location: "client" | "server";
  readonly deleted: string[];
}

const withLoggedDeletes = <A, E>(
  effect: Effect.Effect<A, E, TransactionService>,
  { location, deleted }: LoggedDeletesOptions,
) =>
  Effect.flatMap(TransactionService, (tx) => {
    const logged =
      <Id>(table: string, remove: (id: Id) => Effect.Effect<void>) =>
      (id: Id) =>
        Effect.sync(() => deleted.push(table)).pipe(Effect.zipRight(remove(id)));
    const mutate = {
      memberAgentConversationAssistantItemDetail: {
        delete: logged("detail", tx.mutate.memberAgentConversationAssistantItemDetail.delete),
      },
      memberAgentConversationAssistantItem: {
        delete: logged("item", tx.mutate.memberAgentConversationAssistantItem.delete),
      },
      memberAgentConversationEvent: {
        delete: logged("event", tx.mutate.memberAgentConversationEvent.delete),
      },
      memberAgentConversationAssistantSegment: {
        delete: logged("segment", tx.mutate.memberAgentConversationAssistantSegment.delete),
      },
    };

    return Effect.provideService(effect, TransactionService, {
      ...tx,
      location,
      mutate: mutate as unknown as TransactionMutate,
    });
  });

describe("[zero.client] ai transcript rows", () => {
  it.effect(
    "writes every tier so the turn reassembles to its original parts",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn();

        yield* runTransaction(upsertTranscriptRows({ rows: turn.rows, now: Date.now() }));

        const message = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id: turn.messageId },
          include: assistantTranscriptInclude,
        });
        const children = yield* db.memberAgentConversationEvent.findMany({
          where: { parentId: turn.eventId },
          orderBy: { sortPath: "asc" },
          select: { id: true, sortPath: true, assistantSegmentId: true },
        });

        expect((yield* assembleAssistantMessageRow(message)).parts).toEqual(TURN);
        expect(
          Array.map(message.segments, ({ id, anchor, kind, part, summary }) => ({
            id,
            anchor,
            kind,
            part,
            summary,
          })),
        ).toEqual(
          Array.map(turn.rows.segments, ({ id, anchor, kind, part, summary }) => ({
            id,
            anchor,
            kind,
            part,
            summary,
          })),
        );
        expect(children).toStrictEqual(
          Array.map(turn.rows.events, ({ id, sortPath, assistantSegmentId }) => ({
            id,
            sortPath,
            assistantSegmentId,
          })),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes a turn's items and segments on the server and lets the cascades take the rest",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const turn = yield* seedTurn();
        const deleted: string[] = [];

        yield* runTransaction(upsertTranscriptRows({ rows: turn.rows, now: Date.now() }));

        expect(yield* tierCounts(turn)).toStrictEqual({
          segments: turn.rows.segments.length,
          items: turn.rows.items.length,
          details: turn.rows.details.length,
          children: turn.rows.events.length,
        });

        yield* runTransaction(
          withLoggedDeletes(
            deleteTurnTranscript({ eventId: turn.eventId, messageId: turn.messageId }),
            { location: "server", deleted },
          ),
        );

        expect(Array.dedupe(deleted)).toStrictEqual(["item", "segment"]);
        expect(yield* tierCounts(turn)).toStrictEqual({
          segments: 0,
          items: 0,
          details: 0,
          children: 0,
        });
        expect(
          yield* db.memberAgentConversationEvent.findUnique({ where: { id: turn.eventId } }),
        ).not.toBeNull();
        expect(
          yield* db.memberAgentConversationAssistantMessage.findUnique({
            where: { id: turn.messageId },
          }),
        ).not.toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "deletes every tier of a turn explicitly on the client, which has no cascades",
    Effect.fn(
      function* () {
        const turn = yield* seedTurn();
        const deleted: string[] = [];

        yield* runTransaction(upsertTranscriptRows({ rows: turn.rows, now: Date.now() }));
        yield* runTransaction(
          withLoggedDeletes(
            deleteTurnTranscript({ eventId: turn.eventId, messageId: turn.messageId }),
            { location: "client", deleted },
          ),
        );

        expect(Array.dedupe(deleted)).toStrictEqual(["detail", "event", "item", "segment"]);
        expect(deleted).toHaveLength(2 * turn.rows.items.length + 2 * turn.rows.segments.length);
        expect(yield* tierCounts(turn)).toStrictEqual({
          segments: 0,
          items: 0,
          details: 0,
          children: 0,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
