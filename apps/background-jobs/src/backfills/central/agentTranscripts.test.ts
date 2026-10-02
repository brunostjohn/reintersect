import type { TranscriptRows } from "@reintersect/database/agentTranscript";
import type { UIMessage } from "ai";
import type { BackfillScope, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import {
  assistantMessage,
  reasoningPart,
  searchToolsPart,
  stepStart,
  textPart,
  untimedAssistantMessage,
} from "@reintersect/database/agentFixtures";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  assembleAssistantMessageRow,
  assistantTranscriptInclude,
} from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Exit } from "effect";
import { AgentTranscriptsBackfill } from "./agentTranscripts";
import { BackfillItemFailed } from "./types";

const CUTOFF = new Date("2001-01-01T00:00:00.000Z");
const BEFORE = new Date("2000-06-01T00:00:00.000Z");
const AFTER = new Date("2001-06-01T00:00:00.000Z");
const OTHER_ORG = "backfill-transcripts-other-org";
const OTHER_MEMBER = "backfill-transcripts-other-member";
const STARTED_MS = BEFORE.getTime();

const TIMING = {
  startedAt: STARTED_MS,
  finishedAt: STARTED_MS + 3000,
  steps: [
    { startedAt: STARTED_MS, finishedAt: STARTED_MS + 1000 },
    { startedAt: STARTED_MS + 2000, finishedAt: STARTED_MS + 3000 },
  ],
};

const plain = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

const multiStepMessage = (id: string) =>
  assistantMessage({
    id,
    parts: [
      stepStart(STARTED_MS),
      reasoningPart({ shape: "descriptiveWithDetail", state: "done" }),
      searchToolsPart({ state: "output-available", subject: "single", ordinal: 1 }),
      textPart("Found the connector."),
      stepStart(STARTED_MS + 2000),
      searchToolsPart({ state: "output-available", subject: "many", ordinal: 2 }),
      textPart("Both steps are done."),
    ],
    timing: TIMING,
  });

const processRequest = (
  id: string,
  scope: BackfillScope = { kind: "all" },
): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "message", id, workspaceIds: [REINTERSECT_ORG_ID], attributes: {} },
  checkpoint: null,
  itemId: createId(),
  runId: createId(),
});

const seedOtherWorkspace = Effect.gen(function* () {
  const db = yield* PrismaService;

  const member = yield* db.member.findUniqueOrThrow({ where: { id: BRUNO_MEMBER_ID } });
  yield* db.organization.create({
    data: { id: OTHER_ORG, name: "Transcripts other", createdAt: BEFORE },
  });
  yield* db.member.create({
    data: { id: OTHER_MEMBER, organizationId: OTHER_ORG, userId: member.userId, role: "member" },
  });
});

const seedConversation = Effect.fn("test.agentTranscripts.seedConversation")(function* (
  memberId: string,
  organizationId: string,
) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: { id: createId(), memberId, organizationId, createdAt: BEFORE },
  });

  return conversation.id;
});

interface SeedMessageOptions {
  readonly conversationId: string;
  readonly message?: (id: string) => UIMessage;
  readonly createdAt?: Date;
  readonly schemaVersion?: number;
  readonly withEvent?: boolean;
}

const seedMessage = Effect.fn("test.agentTranscripts.seedMessage")(function* (
  options: SeedMessageOptions,
) {
  const db = yield* PrismaService;

  const id = createId();
  const createdAt = options.createdAt ?? BEFORE;

  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id,
      conversationId: options.conversationId,
      message: (options.message ?? multiStepMessage)(id),
      schemaVersion: options.schemaVersion,
      createdAt,
      updatedAt: createdAt,
    },
  });

  if (options.withEvent === false) return id;

  const eventId = createUlid(createdAt.getTime());

  yield* db.memberAgentConversationEvent.create({
    data: {
      id: eventId,
      conversationId: options.conversationId,
      sortPath: eventId,
      assistantMessageId: id,
    },
  });

  return id;
});

const expectedRows = Effect.fn("test.agentTranscripts.expectedRows")(function* (id: string) {
  const db = yield* PrismaService;

  const stored = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
    where: { id },
  });
  const parent = yield* db.memberAgentConversationEvent.findUniqueOrThrow({
    where: { assistantMessageId: id },
  });

  return {
    parentId: parent.id,
    original: stored.message,
    rows: transcriptRows({
      conversationId: stored.conversationId,
      parentEvent: { id: parent.id, sortPath: parent.sortPath },
      message: { id, parts: stored.message.parts, metadata: stored.message.metadata },
      settled: true,
    }),
  };
});

interface ExpectTranscriptOptions {
  readonly id: string;
  readonly parentId: string;
  readonly rows: TranscriptRows;
}

const expectTranscript = Effect.fn("test.agentTranscripts.expectTranscript")(function* ({
  id,
  parentId,
  rows,
}: ExpectTranscriptOptions) {
  const db = yield* PrismaService;

  const segments = yield* db.memberAgentConversationAssistantSegment.findMany({
    where: { assistantMessageId: id },
    orderBy: { anchor: "asc" },
  });
  const events = yield* db.memberAgentConversationEvent.findMany({
    where: { parentId },
    orderBy: { sortPath: "asc" },
  });
  const items = yield* db.memberAgentConversationAssistantItem.findMany({
    where: { assistantMessageId: id },
    orderBy: { partIndex: "asc" },
  });
  const details = yield* db.memberAgentConversationAssistantItemDetail.findMany({
    where: { item: { assistantMessageId: id } },
  });

  expect(segments).toEqual(
    Array.map(plain(rows.segments), (segment) => ({
      ...segment,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    })),
  );
  expect(events).toMatchObject(plain(rows.events));
  expect(items).toEqual(plain(rows.items));
  expect(details).toHaveLength(rows.details.length);
  expect(details).toEqual(expect.arrayContaining(plain(rows.details)));
});

describe("AgentTranscriptsBackfill", () => {
  it.effect(
    "discovers only unconverted replies inside the selected workspaces and cutoff",
    () =>
      Effect.gen(function* () {
        yield* seedOtherWorkspace;

        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID, REINTERSECT_ORG_ID);
        const otherConversationId = yield* seedConversation(OTHER_MEMBER, OTHER_ORG);
        const legacy = yield* seedMessage({ conversationId });
        const converted = yield* seedMessage({ conversationId, schemaVersion: 2 });
        const later = yield* seedMessage({ conversationId, createdAt: AFTER });
        const eventless = yield* seedMessage({ conversationId, withEvent: false });
        const other = yield* seedMessage({ conversationId: otherConversationId });
        const scopes: ReadonlyArray<BackfillScope> = [
          { kind: "all" },
          { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] },
          { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID, OTHER_ORG] },
        ];

        yield* Effect.forEach(scopes, (scope) =>
          Effect.gen(function* () {
            const page = yield* AgentTranscriptsBackfill.discover({
              scope,
              cutoff: CUTOFF,
              cursor: null,
              parameters: {},
            });
            const ids = Array.map(page.items, ({ id }) => id);

            expect(page.nextCursor).toBeNull();
            expect(page.items).toContainEqual({
              kind: "message",
              id: legacy,
              workspaceIds: [REINTERSECT_ORG_ID],
              attributes: {},
            });
            expect(page.items).toContainEqual({
              kind: "message",
              id: eventless,
              workspaceIds: [REINTERSECT_ORG_ID],
              attributes: { skipReason: "missing_turn_event" },
            });
            expect(ids).not.toContain(converted);
            expect(ids).not.toContain(later);
            if (scope.kind === "all" || scope.workspaceIds.length === 2)
              expect(ids).toContain(other);
            else expect(ids).not.toContain(other);
          }),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "converts a multi-step reply into its transcript rows and reassembles the original parts",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID, REINTERSECT_ORG_ID);
        const id = yield* seedMessage({ conversationId });
        const expected = yield* expectedRows(id);
        const result = yield* AgentTranscriptsBackfill.process(processRequest(id));

        expect(result).toEqual({
          status: "succeeded",
          metrics: { parts: 7, steps: 2, segments: expected.rows.segments.length },
        });
        yield* expectTranscript({ id, parentId: expected.parentId, rows: expected.rows });

        const converted = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id },
          include: assistantTranscriptInclude,
        });

        expect(converted).toMatchObject({
          schemaVersion: 2,
          persistedSteps: 2,
          persistedParts: 7,
          completedAt: new Date(TIMING.finishedAt),
          updatedAt: BEFORE,
        });
        expect(converted.transcriptSummary).toEqual(plain(expected.rows.message.transcriptSummary));
        expect(converted.message).toEqual({ ...expected.original, parts: [] });
        expect(yield* assembleAssistantMessageRow(converted)).toEqual(expected.original);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "treats a rerun as a no-op and converges a partly written transcript",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID, REINTERSECT_ORG_ID);
        const id = yield* seedMessage({ conversationId });
        const expected = yield* expectedRows(id);

        yield* AgentTranscriptsBackfill.process(processRequest(id));
        const rerun = yield* AgentTranscriptsBackfill.process(processRequest(id));

        expect(rerun).toEqual({ status: "skipped", reason: "already_converted" });
        yield* expectTranscript({ id, parentId: expected.parentId, rows: expected.rows });

        yield* db.memberAgentConversationAssistantItem.deleteMany({
          where: { assistantMessageId: id, partIndex: { gte: 3 } },
        });
        yield* db.memberAgentConversationAssistantItemDetail.deleteMany({
          where: { conversationId },
        });
        yield* db.memberAgentConversationAssistantMessage.update({
          where: { id },
          data: { message: expected.original, schemaVersion: 1 },
        });
        const resumed = yield* AgentTranscriptsBackfill.process(processRequest(id));
        const converted = yield* db.memberAgentConversationAssistantMessage.findUniqueOrThrow({
          where: { id },
          include: assistantTranscriptInclude,
        });

        expect(resumed.status).toBe("succeeded");
        yield* expectTranscript({ id, parentId: expected.parentId, rows: expected.rows });
        expect(converted.schemaVersion).toBe(2);
        expect(yield* assembleAssistantMessageRow(converted)).toEqual(expected.original);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );

  it.effect(
    "fails a malformed envelope and skips unconvertible replies without touching the others",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedOtherWorkspace;

        const conversationId = yield* seedConversation(BRUNO_MEMBER_ID, REINTERSECT_ORG_ID);
        const otherConversationId = yield* seedConversation(OTHER_MEMBER, OTHER_ORG);
        const malformed = yield* seedMessage({
          conversationId,
          message: (id) => ({ id, role: "assistant", parts: [{ type: "text" }] }) as never,
        });
        const eventless = yield* seedMessage({ conversationId, withEvent: false });
        const outOfScope = yield* seedMessage({ conversationId: otherConversationId });
        const untimed = yield* seedMessage({
          conversationId,
          message: (id) => untimedAssistantMessage(id, [stepStart(), textPart("No timing.")]),
        });
        const [failure, withoutEvent, unscoped, converted] = yield* Effect.all([
          Effect.exit(AgentTranscriptsBackfill.process(processRequest(malformed))),
          AgentTranscriptsBackfill.process(processRequest(eventless)),
          AgentTranscriptsBackfill.process(
            processRequest(outOfScope, { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] }),
          ),
          AgentTranscriptsBackfill.process(processRequest(untimed)),
        ]);
        const messages = yield* db.memberAgentConversationAssistantMessage.findMany({
          where: { conversationId: { in: [conversationId, otherConversationId] } },
          select: { id: true, schemaVersion: true, completedAt: true },
        });

        expect(failure).toEqual(
          Exit.fail(new BackfillItemFailed({ code: "invalid_message_envelope" })),
        );
        expect(withoutEvent).toEqual({ status: "skipped", reason: "missing_turn_event" });
        expect(unscoped).toEqual({ status: "skipped", reason: "missing_or_out_of_scope" });
        expect(converted.status).toBe("succeeded");
        expect(messages).toEqual(
          expect.arrayContaining([
            { id: malformed, schemaVersion: 1, completedAt: null },
            { id: eventless, schemaVersion: 1, completedAt: null },
            { id: outOfScope, schemaVersion: 1, completedAt: null },
            { id: untimed, schemaVersion: 2, completedAt: BEFORE },
          ]),
        );
        expect(
          yield* db.memberAgentConversationAssistantSegment.count({
            where: { assistantMessageId: { in: [malformed, eventless, outOfScope] } },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 120_000 },
  );
});
