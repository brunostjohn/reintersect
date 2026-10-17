import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { Effect, Exit } from "effect";
import { createServerTestLayer, runMutator } from "#__test__/index";
import { aiTranscriptUpgradeServerMutators } from "#mutations/server/ai/transcriptUpgrade";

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

interface SeedLegacyOptions {
  readonly sharedWithFabia?: boolean;
  readonly ongoingStreamId?: string;
  readonly completed?: boolean;
}

const seedLegacyConversation = Effect.fn("test.seedLegacyConversation")(function* ({
  sharedWithFabia = false,
  ongoingStreamId,
  completed = true,
}: SeedLegacyOptions = {}) {
  const db = yield* PrismaService;
  const conversationId = createId();
  const assistantMessageId = createId();
  const baseMs = Date.now();
  const eventId = createUlid(baseMs);

  yield* db.memberAgentConversation.create({
    data: {
      id: conversationId,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      purpose: "execute",
      title: "Execute: Ship the fix",
      state: { create: { ongoingStreamId: ongoingStreamId ?? null } },
    },
  });

  if (sharedWithFabia) {
    yield* db.sharedMemberToMemberAgentConversation.create({
      data: {
        id: createId(),
        memberId: FABIA_MEMBER_ID,
        conversationId,
        permission: "read",
        grantedById: BRUNO_MEMBER_ID,
      },
    });
  }

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: assistantMessageId,
      conversationId,
      triggeredById: BRUNO_MEMBER_ID,
      schemaVersion: 1,
      completedAt: completed ? new Date(baseMs + 5) : null,
      message: {
        id: assistantMessageId,
        role: "assistant",
        metadata: {
          timing: {
            startedAt: baseMs,
            finishedAt: baseMs + 5,
            steps: [{ startedAt: baseMs, finishedAt: baseMs + 5 }],
          },
        },
        parts: [
          { type: "step-start" },
          { type: "reasoning", text: "Reading the post.", state: "done" },
          { type: "text", text: "Opened the pull request.", state: "done" },
        ],
      },
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { id: eventId, conversationId, sortPath: eventId, assistantMessageId },
  });

  return { conversationId, assistantMessageId, eventId };
});

const readReply = Effect.fn("test.readReply")(function* (assistantMessageId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
    where: { id: assistantMessageId },
    include: { segments: { orderBy: { anchor: "asc" } } },
  });
});

const childEvents = Effect.fn("test.childEvents")(function* (parentId: string) {
  const db = yield* PrismaService;

  return yield* db.memberAgentConversationEvent.findMany({ where: { parentId } });
});

describe("ai.upgradeTranscripts", () => {
  it.effect(
    "gives a legacy reply its segment rows so a shared viewer can read it",
    Effect.fn(
      function* () {
        const seeded = yield* seedLegacyConversation({ sharedWithFabia: true });

        const result = yield* runMutator(aiTranscriptUpgradeServerMutators.upgradeTranscripts, {
          args: { conversationId: seeded.conversationId },
          ctx: fabiaContext,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(undefined));

        const reply = yield* readReply(seeded.assistantMessageId);
        const children = yield* childEvents(seeded.eventId);

        expect(reply.schemaVersion).toBe(2);
        expect(reply.message).toMatchObject({ id: seeded.assistantMessageId, parts: [] });
        expect(reply.segments.map(({ kind }) => kind)).toStrictEqual(["chain", "text", "footer"]);
        expect(children.map(({ assistantSegmentId }) => assistantSegmentId)).toStrictEqual(
          expect.arrayContaining(reply.segments.map(({ id }) => id)),
        );
        expect(children).toHaveLength(reply.segments.length);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "does nothing a second time",
    Effect.fn(
      function* () {
        const seeded = yield* seedLegacyConversation();
        const upgrade = runMutator(aiTranscriptUpgradeServerMutators.upgradeTranscripts, {
          args: { conversationId: seeded.conversationId },
          ctx: brunoContext,
        });

        yield* upgrade;
        const first = yield* readReply(seeded.assistantMessageId);

        yield* upgrade;
        const second = yield* readReply(seeded.assistantMessageId);

        expect(second.segments.map(({ id }) => id)).toStrictEqual(
          first.segments.map(({ id }) => id),
        );
        expect(yield* childEvents(seeded.eventId)).toHaveLength(first.segments.length);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves a reply that is still streaming alone",
    Effect.fn(
      function* () {
        const seeded = yield* seedLegacyConversation({
          ongoingStreamId: "stream-1",
          completed: false,
        });

        yield* runMutator(aiTranscriptUpgradeServerMutators.upgradeTranscripts, {
          args: { conversationId: seeded.conversationId },
          ctx: brunoContext,
        });

        expect((yield* readReply(seeded.assistantMessageId)).schemaVersion).toBe(1);
        expect(yield* childEvents(seeded.eventId)).toHaveLength(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );

  it.effect(
    "ignores a chat the caller cannot read",
    Effect.fn(
      function* () {
        const seeded = yield* seedLegacyConversation();

        yield* runMutator(aiTranscriptUpgradeServerMutators.upgradeTranscripts, {
          args: { conversationId: seeded.conversationId },
          ctx: fabiaContext,
        });

        expect((yield* readReply(seeded.assistantMessageId)).schemaVersion).toBe(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
    ),
  );
});
