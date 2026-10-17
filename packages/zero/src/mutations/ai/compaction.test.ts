import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  type ConversationType,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  MANUAL_COMPACTION_STALE_MS,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit, Option } from "effect";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { GenerationInProgressException, NotAllowedException } from "#effect/errors";
import { aiCompactionClientMutators, compactCommandContent } from "#mutations/ai/compaction";
import { aiQueueClientMutators } from "#mutations/ai/queue";

const brunoContext = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const fabiaContext = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const doc = (text: string) =>
  ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  }) as PrismaJson.TiptapDocument;

interface PendingCompactionSeed {
  readonly startedAgoMs: number;
  readonly heartbeatAgoMs: number;
}

interface SeedConversationOptions {
  readonly active?: boolean;
  readonly pendingCompaction?: PendingCompactionSeed;
  readonly conversationType?: ConversationType;
}

const seedConversation = Effect.fn("test.seedCompactionConversation")(function* ({
  active,
  pendingCompaction,
  conversationType,
}: SeedConversationOptions = {}) {
  const db = yield* PrismaService;

  const conversationId = createId();

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Compaction fixtures",
      modelProvider: "OpenAICodex",
      modelId: "gpt-5",
      ...(conversationType !== undefined && { conversationType }),
      state: {
        create: {
          eventCount: 1,
          messageCount: 1,
          ...(active === true && { ongoingStreamId: createId() }),
        },
      },
    },
  });

  yield* db.sharedMemberToMemberAgentConversation.create({
    data: {
      id: createId(),
      memberId: FABIA_MEMBER_ID,
      conversationId,
      permission: "readWrite",
      grantedById: BRUNO_MEMBER_ID,
    },
  });

  yield* Effect.transposeMapOption(
    Option.fromNullable(pendingCompaction),
    ({ startedAgoMs, heartbeatAgoMs }) =>
      db.memberAgentConversationSystemEvent.create({
        data: {
          conversationId,
          actorId: BRUNO_MEMBER_ID,
          kind: "compaction",
          data: { status: "pending" },
          createdAt: new Date(Date.now() - startedAgoMs),
          updatedAt: new Date(Date.now() - heartbeatAgoMs),
          event: {
            create: { id: createUlid(Date.now() - startedAgoMs), conversationId, sortPath: "0" },
          },
        },
      }),
  );

  return { conversationId };
});

const compactArgs = (conversationId: string, queuedMessageId?: string) => ({
  conversationId,
  systemEventId: createId(),
  eventId: createUlid(Date.now()),
  participantId: createId(),
  modelProvider: "OpenAICodex" as const,
  modelId: "gpt-5",
  ...(queuedMessageId !== undefined && { queuedMessageId }),
});

const compact = (conversationId: string, queuedMessageId?: string, ctx = brunoContext) => {
  const args = compactArgs(conversationId, queuedMessageId);

  return runMutator(aiCompactionClientMutators.compactConversation, { args, ctx }).pipe(
    Effect.exit,
    Effect.map((exit) => ({ args, exit })),
  );
};

const bank = (conversationId: string, ctx = brunoContext) => {
  const id = createId();

  return runMutator(aiCompactionClientMutators.enqueueCompaction, {
    args: { conversationId, id, position: "a1", participantId: createId() },
    ctx,
  }).pipe(Effect.as(id));
};

const layer = () => createAllDbsLayer({ seed: true });

const notAllowed = (message: string) => ({ _tag: "NotAllowedException", message });

describe("[zero.client] ai compaction", () => {
  it.effect(
    "starts a manual compaction as a pending system event attributed to the caller",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation();
      const { args, exit } = yield* compact(conversationId, undefined, fabiaContext);

      expect(exit).toStrictEqual(Exit.succeed(undefined));

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
        include: { state: true, systemEvents: true, events: true, participants: true },
      });

      expect(conversation.state).toMatchObject({
        eventCount: 2,
        ongoingStreamId: null,
        generationRequestedAt: null,
      });
      expect(conversation.systemEvents).toHaveLength(1);
      expect(conversation.systemEvents[0]).toMatchObject({
        id: args.systemEventId,
        actorId: FABIA_MEMBER_ID,
        kind: "compaction",
        data: { status: "pending" },
      });
      expect(
        conversation.events.map(({ id, sortPath, systemEventId }) => ({
          id,
          sortPath,
          systemEventId,
        })),
      ).toStrictEqual([
        { id: args.eventId, sortPath: args.eventId, systemEventId: args.systemEventId },
      ]);
      expect(conversation.participants.map(({ memberId }) => memberId)).toContain(FABIA_MEMBER_ID);
    }, Effect.provide(layer())),
  );

  it.effect(
    "refuses to compact while a generation is active",
    Effect.fn(function* () {
      const { conversationId } = yield* seedConversation({ active: true });
      const { exit } = yield* compact(conversationId);

      expect(exit).toStrictEqual(
        Exit.fail(
          new GenerationInProgressException({
            message: "Stop the current turn or wait for it to finish before compacting.",
          }),
        ),
      );
    }, Effect.provide(layer())),
  );

  it.effect(
    "moves a conversation that predates its state row onto one before counting the compaction",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = createId();

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Legacy compaction",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5",
          legacyEventCount: 3,
          legacyMessageCount: 3,
          legacyHasError: true,
        },
      });

      const { exit } = yield* compact(conversationId);

      expect(exit).toStrictEqual(Exit.succeed(undefined));

      const conversation = yield* db.memberAgentConversation.findUniqueOrThrow({
        where: { id: conversationId },
        include: { state: true },
      });

      expect(conversation.state).toMatchObject({
        eventCount: 4,
        messageCount: 3,
        hasError: true,
        ongoingStreamId: null,
      });
      expect(conversation.legacyHasError).toBe(false);
    }, Effect.provide(layer())),
  );

  it.effect(
    "refuses to compact a conversation that predates its state row while its turn runs",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = createId();

      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: BRUNO_MEMBER_ID,
          organizationId: REINTERSECT_ORG_ID,
          title: "Legacy running compaction",
          modelProvider: "OpenAICodex",
          modelId: "gpt-5",
          legacyOngoingStreamId: createId(),
        },
      });

      const { exit } = yield* compact(conversationId);

      expect(exit).toStrictEqual(
        Exit.fail(
          new GenerationInProgressException({
            message: "Stop the current turn or wait for it to finish before compacting.",
          }),
        ),
      );
    }, Effect.provide(layer())),
  );

  it.effect(
    "refuses a second compaction while a fresh one is pending, but replays itself as a no-op",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation();
      const first = yield* compact(conversationId);
      const second = yield* compact(conversationId);
      const replay = yield* runMutator(aiCompactionClientMutators.compactConversation, {
        args: first.args,
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(first.exit).toStrictEqual(Exit.succeed(undefined));
      expect(second.exit).toStrictEqual(
        Exit.fail(
          new GenerationInProgressException({ message: "Context is already being compacted." }),
        ),
      );
      expect(replay).toStrictEqual(Exit.succeed(undefined));
      expect(
        yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
      ).toBe(1);
    }, Effect.provide(layer())),
  );

  it.effect(
    "ignores a pending compaction whose heartbeat stopped with a dead worker",
    Effect.fn(function* () {
      const { conversationId } = yield* seedConversation({
        pendingCompaction: {
          startedAgoMs: MANUAL_COMPACTION_STALE_MS + 60_000,
          heartbeatAgoMs: MANUAL_COMPACTION_STALE_MS + 60_000,
        },
      });
      const { exit } = yield* compact(conversationId);

      expect(exit).toStrictEqual(Exit.succeed(undefined));
    }, Effect.provide(layer())),
  );

  it.effect(
    "refuses a second compaction while a long-running one keeps its heartbeat fresh",
    Effect.fn(function* () {
      const { conversationId } = yield* seedConversation({
        pendingCompaction: {
          startedAgoMs: 2 * MANUAL_COMPACTION_STALE_MS,
          heartbeatAgoMs: 60_000,
        },
      });
      const { exit } = yield* compact(conversationId);

      expect(exit).toStrictEqual(
        Exit.fail(
          new GenerationInProgressException({ message: "Context is already being compacted." }),
        ),
      );
    }, Effect.provide(layer())),
  );

  it.effect(
    "banks a compaction as a Compact queue row carrying the command text",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation({ active: true });
      const rowId = yield* bank(conversationId, fabiaContext);

      const row = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
        where: { id: rowId },
      });

      expect(row).toMatchObject({
        kind: "Compact",
        status: "Pending",
        authorId: FABIA_MEMBER_ID,
        position: "a1",
        content: compactCommandContent(),
      });
      expect(
        yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
      ).toBe(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "runs a banked compaction now by consuming its row, and never a plain queued message",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation();
      const bankedId = yield* bank(conversationId);
      const queuedId = createId();
      yield* runMutator(aiQueueClientMutators.enqueueMessage, {
        args: { conversationId, id: queuedId, content: doc("later"), position: "a2" },
        ctx: brunoContext,
      });

      const queued = yield* compact(conversationId, queuedId);

      expect(queued.exit).toStrictEqual(
        Exit.fail(
          new NotAllowedException({ message: "This queued command can no longer be run." }),
        ),
      );

      const banked = yield* compact(conversationId, bankedId);

      expect(banked.exit).toStrictEqual(Exit.succeed(undefined));

      const row = yield* db.memberAgentConversationQueuedMessage.findUniqueOrThrow({
        where: { id: bankedId },
      });

      expect(row.status).toBe("Consumed");
      expect(row.consumedAt).not.toBeNull();
      expect(
        yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
      ).toBe(1);
    }, Effect.provide(layer())),
  );

  it.effect(
    "refuses to compact or bank a compaction in a Codex conversation",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation({ conversationType: "codex" });
      const compacted = yield* runMutator(aiCompactionClientMutators.compactConversation, {
        args: compactArgs(conversationId),
        ctx: brunoContext,
      }).pipe(Effect.flip);
      const banked = yield* runMutator(aiCompactionClientMutators.enqueueCompaction, {
        args: { conversationId, id: createId(), position: "a1" },
        ctx: brunoContext,
      }).pipe(Effect.flip);

      expect(compacted).toMatchObject(notAllowed("A codex conversation does not support compact."));
      expect(banked).toMatchObject(notAllowed("A codex conversation does not support compact."));
      expect(
        yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
      ).toBe(0);
      expect(
        yield* db.memberAgentConversationQueuedMessage.count({ where: { conversationId } }),
      ).toBe(0);
    }, Effect.provide(layer())),
  );

  it.effect(
    "compacts a Claude Code conversation only on a model its agent runs",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { conversationId } = yield* seedConversation({ conversationType: "claudeCode" });
      const refused = yield* runMutator(aiCompactionClientMutators.compactConversation, {
        args: compactArgs(conversationId),
        ctx: brunoContext,
      }).pipe(Effect.flip);
      const compacted = yield* runMutator(aiCompactionClientMutators.compactConversation, {
        args: {
          ...compactArgs(conversationId),
          modelProvider: "AnthropicClaudeCode",
          modelId: "claude-opus-4",
        },
        ctx: brunoContext,
      }).pipe(Effect.exit);

      expect(refused).toMatchObject(
        notAllowed("A claudeCode conversation cannot run OpenAICodex models."),
      );
      expect(compacted).toStrictEqual(Exit.succeed(undefined));
      expect(
        yield* db.memberAgentConversationSystemEvent.count({ where: { conversationId } }),
      ).toBe(1);
    }, Effect.provide(layer())),
  );
});
