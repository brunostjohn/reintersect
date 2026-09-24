import type { MemoryRecordOperation, MemoryScope } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { recordMemories } from "./record";
import { retractMemories, retractSourceEvents } from "./retract";

const RECORDED_AT = new Date("2026-03-01T09:00:00.000Z");
const EDITED_EVENT_ID = "01K4ZP7QW2N8C6V0R3XJ5M9TQD";
const KEPT_EVENT_ID = "01K4ZP7QW2N8C6V0R3XJ5M9TQE";

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const operation = (text: string, eventId: string): MemoryRecordOperation => ({
  operation: "add",
  memory: {
    scope: WORKSPACE_SCOPE,
    kind: "knowledge",
    text,
    salience: "useful",
    aboutMemberId: null,
    validUntil: null,
    dueAt: null,
    tag: null,
    entities: [
      { name: "Zero", normalizedName: "zero", type: "system", memberId: null, aliases: [] },
    ],
    relations: [
      {
        subjectName: "Zero",
        subjectNormalized: "zero",
        relation: "runs_on",
        objectName: "Zero",
        objectNormalized: "zero",
      },
    ],
    provenance: [
      {
        source: {
          sourceKind: "agentConversation",
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          eventId,
        },
        authorMemberId: BRUNO_MEMBER_ID,
        observedAt: RECORDED_AT,
        quote: null,
      },
    ],
    extractionVersion: "test",
    recordedAt: RECORDED_AT,
  },
});

const recordBoth = recordMemories({
  extractionVersion: "test",
  operations: [
    operation("The stack starts with pnpm stack.", EDITED_EVENT_ID),
    operation("The dashboard deploys to Vercel.", KEPT_EVENT_ID),
  ],
  organizationId: REINTERSECT_ORG_ID,
});

describe("retractSourceEvents", () => {
  it.effect(
    "retracts only the facts whose every source event was edited away",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recorded = yield* recordBoth;
        const edited = recorded.added.find(({ text }) => text.includes("pnpm stack"));
        const kept = recorded.added.find(({ text }) => text.includes("Vercel"));

        expect(recorded.added).toHaveLength(2);

        const result = yield* retractSourceEvents({
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          missingEventIds: [EDITED_EVENT_ID],
        });

        expect(result.retracted).toStrictEqual([edited?.id]);
        expect(result.touchedScopes).toStrictEqual([WORKSPACE_SCOPE]);

        const retracted = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: edited?.id ?? "" },
          select: { supersededAt: true, supersededById: true, retractedReason: true },
        });

        expect(retracted.supersededAt).not.toBeNull();
        expect(retracted.supersededById).toBeNull();
        expect(retracted.retractedReason).toBe("source_removed");

        const survivor = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: kept?.id ?? "" },
          select: { supersededAt: true },
        });

        expect(survivor.supersededAt).toBeNull();

        const retiredRelations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: edited?.id ?? "" },
          select: { supersededAt: true },
        });
        const keptRelations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: kept?.id ?? "" },
          select: { supersededAt: true },
        });

        expect(retiredRelations).toHaveLength(1);
        expect(retiredRelations[0]?.supersededAt).not.toBeNull();
        expect(keptRelations).toStrictEqual([{ supersededAt: null }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "deletes the aliases a retracted memory taught",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recorded = yield* recordBoth;
        const edited = recorded.added.find(({ text }) => text.includes("pnpm stack"));

        yield* db.agentMemoryEntityAlias.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            memoryId: edited?.id ?? "",
            alias: "the sync engine",
            aliasNormalized: "the sync engine",
            canonicalName: "Zero",
            canonicalNormalized: "zero",
            source: "extraction",
          },
          select: { id: true },
        });

        yield* retractSourceEvents({
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          missingEventIds: [EDITED_EVENT_ID],
        });

        const aliases = yield* db.agentMemoryEntityAlias.findMany({
          where: { memoryId: edited?.id ?? "" },
          select: { id: true },
        });

        expect(aliases).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing when no event was named",
    () =>
      Effect.gen(function* () {
        yield* recordBoth;

        const result = yield* retractSourceEvents({
          conversationId: PENDING_CHOICE_CONVERSATION_ID,
          missingEventIds: [],
        });

        expect(result.retracted).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("retractMemories", () => {
  it.effect(
    "supersedes the named memories, their relations and their aliases",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recorded = yield* recordBoth;
        const retracted = recorded.added.find(({ text }) => text.includes("pnpm stack"));
        const kept = recorded.added.find(({ text }) => text.includes("Vercel"));

        yield* db.agentMemoryEntityAlias.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            memoryId: retracted?.id ?? "",
            alias: "the stack",
            aliasNormalized: "the stack",
            canonicalName: "Zero",
            canonicalNormalized: "zero",
            source: "extraction",
          },
          select: { id: true },
        });

        const result = yield* retractMemories({
          organizationId: REINTERSECT_ORG_ID,
          memoryIds: [retracted?.id ?? ""],
        });

        expect(result.retracted).toStrictEqual([retracted?.id]);
        expect(result.touchedScopes).toStrictEqual([WORKSPACE_SCOPE]);

        const row = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: retracted?.id ?? "" },
          select: { supersededAt: true, supersededById: true, retractedReason: true },
        });
        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: retracted?.id ?? "" },
          select: { supersededAt: true },
        });
        const aliases = yield* db.agentMemoryEntityAlias.findMany({
          where: { memoryId: retracted?.id ?? "" },
          select: { id: true },
        });
        const survivor = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: kept?.id ?? "" },
          select: { supersededAt: true },
        });

        expect(row.supersededAt).not.toBeNull();
        expect(row.supersededById).toBeNull();
        expect(row.retractedReason).toBe("source_removed");
        expect(relations).toHaveLength(1);
        expect(relations[0]?.supersededAt).not.toBeNull();
        expect(aliases).toStrictEqual([]);
        expect(survivor.supersededAt).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves memories owned by another organization alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recorded = yield* recordBoth;
        const target = recorded.added.find(({ text }) => text.includes("pnpm stack"));

        const result = yield* retractMemories({
          organizationId: SANDBOX_ORG_ID,
          memoryIds: [target?.id ?? ""],
        });

        const row = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: target?.id ?? "" },
          select: { supersededAt: true, retractedReason: true },
        });

        expect(result.retracted).toStrictEqual([]);
        expect(row.supersededAt).toBeNull();
        expect(row.retractedReason).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
