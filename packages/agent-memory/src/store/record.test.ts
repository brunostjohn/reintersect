import type { MemoryRecordOperation, MemoryScope, MemoryTag, MemoryWrite } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FORGOTTEN_MEMORY_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SUPERSEDED_MEMORY_ID,
  SUPERSEDING_MEMORY_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { scopeKey } from "#schema/index";
import { memoryContentHash } from "./contentHash";
import { recordMemories } from "./record";

const RECORDED_AT = new Date("2026-03-01T09:00:00.000Z");
const EXTRACTION_VERSION = "2026-09-14.1";
const USER_MESSAGE_ID = "ltkspendchoiceu1";
const DUE_AT = new Date("2026-03-08T09:00:00.000Z");
const ANSWER_STYLE_TAG: MemoryTag = "answer_style";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = {
  kind: "workspace",
  organizationId: REINTERSECT_ORG_ID,
};

const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId: ALL_HANDS_TEAM_ID,
};

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const CIRCLE_SCOPE_KEY = `circle:${ALL_HANDS_TEAM_ID}`;

const GRAPH_ENTITIES: MemoryWrite["entities"] = [
  {
    name: "Bruno St John",
    normalizedName: "bruno st john",
    type: "person",
    memberId: BRUNO_MEMBER_ID,
    aliases: [],
  },
  {
    name: "Zero",
    normalizedName: "zero",
    type: "system",
    memberId: null,
    aliases: [{ alias: "the sync engine", normalized: "the sync engine" }],
  },
];

const GRAPH_RELATIONS: MemoryWrite["relations"] = [
  {
    subjectName: "Bruno St John",
    subjectNormalized: "bruno st john",
    relation: "works_on",
    objectName: "Zero",
    objectNormalized: "zero",
  },
];

const write = (scope: MemoryScope, text: string): MemoryWrite => ({
  scope,
  kind: "knowledge",
  text,
  salience: "useful",
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  tag: null,
  entities: [],
  relations: [],
  provenance: [
    {
      source: {
        sourceKind: "agentConversation",
        conversationId: PENDING_CHOICE_CONVERSATION_ID,
        userMessageId: USER_MESSAGE_ID,
      },
      authorMemberId: BRUNO_MEMBER_ID,
      observedAt: RECORDED_AT,
      quote: null,
    },
  ],
  extractionVersion: null,
  recordedAt: RECORDED_AT,
});

const roleFact = (scope: MemoryScope, text: string, aboutMemberId: string | null): MemoryWrite => ({
  ...write(scope, text),
  kind: "profile",
  aboutMemberId,
});

const MEMBER_ROLE_FACT = roleFact(
  MEMBER_SCOPE,
  "Bruno St John owns the billing service.",
  BRUNO_MEMBER_ID,
);

const CIRCLE_ROLE_FACT = roleFact(
  CIRCLE_SCOPE,
  "Bruno St John owns the search platform from 1 March 2026.",
  BRUNO_MEMBER_ID,
);

const OTHER_SUBJECT_ROLE_FACT = roleFact(
  CIRCLE_SCOPE,
  "Fabia Moreno owns the billing service from 1 March 2026.",
  FABIA_MEMBER_ID,
);

const ADD_PERSONAL = write(MEMBER_SCOPE, "Bruno runs the stack from a worktree.");
const ADD_WORKSPACE = write(WORKSPACE_SCOPE, "The workspace deploys the dashboard to Vercel.");
const REPLACEMENT = write(MEMBER_SCOPE, "Bruno leads the agent memory work.");

const writeAt = (memory: MemoryWrite, recordedAt: Date): MemoryWrite => ({ ...memory, recordedAt });

const MAY = new Date("2026-05-01T09:00:00.000Z");

const withGraph = (memory: MemoryWrite): MemoryWrite => ({
  ...memory,
  entities: GRAPH_ENTITIES,
  relations: GRAPH_RELATIONS,
});

const CURRENT_SCOPE_CONTENT_INDEX = `CREATE UNIQUE INDEX IF NOT EXISTS "AgentMemory_current_scope_content_key"
  ON "AgentMemory"("organizationId", "scopeKey", "contentHash")
  WHERE "supersededAt" IS NULL AND "forgottenAt" IS NULL`;

const SECRET_TEXTS: ReadonlyArray<string> = [
  "The staging database is postgres://app:S3cr3tP4ss@db.internal:5432/staging.",
  "The cache runs at redis://default:Hunter2Hunter2@cache.internal:6379.",
  "The service token is eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop.",
  "Set ACME_LICENSE_KEY=4f3c9b2a7e1d8065 before the worker starts.",
  "The rotation digest is 0123456789abcdef0123456789abcdef01234567 for this release.",
];

const BATCH: ReadonlyArray<MemoryRecordOperation> = [
  { operation: "add", memory: ADD_PERSONAL },
  { operation: "add", memory: ADD_WORKSPACE },
  { operation: "supersede", supersedesId: SUPERSEDED_MEMORY_ID, memory: REPLACEMENT },
];

const record = (operations: ReadonlyArray<MemoryRecordOperation>) =>
  recordMemories({
    extractionVersion: EXTRACTION_VERSION,
    operations,
    organizationId: REINTERSECT_ORG_ID,
  });

const factsRevisionFor = (key: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.agentMemoryScopeProfile
      .findUnique({
        where: {
          organizationId_scopeKey: { organizationId: REINTERSECT_ORG_ID, scopeKey: key },
        },
        select: { factsRevision: true },
      })
      .pipe(Effect.map((row) => row?.factsRevision ?? 0)),
  );

const memberFactsRevision = Effect.flatMap(PrismaService, (db) =>
  db.agentMemoryScopeProfile
    .findUniqueOrThrow({
      where: {
        organizationId_scopeKey: {
          organizationId: REINTERSECT_ORG_ID,
          scopeKey: MEMBER_SCOPE_KEY,
        },
      },
      select: { factsRevision: true },
    })
    .pipe(Effect.map(({ factsRevision }) => factsRevision)),
);

const memoryCount = Effect.flatMap(PrismaService, (db) => db.agentMemory.count({}));

const provenanceCount = Effect.flatMap(PrismaService, (db) => db.agentMemoryProvenance.count({}));

const entityCount = Effect.flatMap(PrismaService, (db) => db.agentMemoryEntity.count({}));

const relationCount = Effect.flatMap(PrismaService, (db) => db.agentMemoryRelation.count({}));

describe("recordMemories", () => {
  it.effect(
    "replaces a batch atomically with each fact's timestamp and the last alias value",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const original = yield* record(
          Array.from(
            { length: 14 },
            (_, index): MemoryRecordOperation => ({
              operation: "add",
              memory: writeAt(
                withGraph(write(MEMBER_SCOPE, `Original batch fact ${index}.`)),
                new Date(RECORDED_AT.getTime() + index * 1000),
              ),
            }),
          ),
        );
        const operations = original.added.map(
          (originalRow, index): MemoryRecordOperation => ({
            operation: "supersede",
            supersedesId: originalRow.id,
            memory: writeAt(
              withGraph(write(MEMBER_SCOPE, `Replacement batch fact ${index}.`)),
              new Date(MAY.getTime() + index * 1000),
            ),
          }),
        );
        const result = yield* record(operations);

        expect(result.added).toHaveLength(14);
        expect(result.superseded).toHaveLength(14);
        expect(result.supersedeRaced).toBe(0);

        const previousIds = original.added.map(({ id }) => id);
        const previous = yield* db.agentMemory.findMany({ where: { id: { in: previousIds } } });
        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: { in: previousIds } },
        });

        for (const [index, memory] of original.added.entries()) {
          const replacement = result.added.find(
            (row) => row.text === operations[index]?.memory.text,
          );
          const recordedAt = operations[index]?.memory.recordedAt;

          expect(previous.find(({ id }) => id === memory.id)).toMatchObject({
            supersededById: replacement?.id,
            supersededAt: recordedAt,
          });
          expect(relations.find(({ memoryId }) => memoryId === memory.id)).toMatchObject({
            supersededAt: recordedAt,
          });
        }

        const alias = yield* db.agentMemoryEntityAlias.findUniqueOrThrow({
          where: {
            organizationId_scopeKey_aliasNormalized: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: MEMBER_SCOPE_KEY,
              aliasNormalized: "the sync engine",
            },
          },
        });

        expect(alias.memoryId).toBe(
          result.added.find(({ text }) => text === "Replacement batch fact 13.")?.id,
        );
        expect(alias.createdAt).toStrictEqual(RECORDED_AT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "lets the first eligible replacement win when multiple operations name the same tip",
    () =>
      Effect.gen(function* () {
        const initial = yield* record([{ operation: "add", memory: withGraph(ADD_PERSONAL) }]);
        const previousId = initial.added[0]?.id ?? "missing";
        const result = yield* record([
          { operation: "supersede", supersedesId: previousId, memory: ADD_WORKSPACE },
          { operation: "supersede", supersedesId: previousId, memory: REPLACEMENT },
          {
            operation: "supersede",
            supersedesId: previousId,
            memory: write(MEMBER_SCOPE, "A competing replacement in the same batch."),
          },
        ]);
        const winner = result.added.find(({ text }) => text === REPLACEMENT.text);

        expect(result.superseded).toStrictEqual([{ previousId, newId: winner?.id }]);
        expect(result.supersedeRaced).toBe(2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the new facts, their provenance, and supersedes the tip of the chain",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const result = yield* record(BATCH);

        expect(result.added).toHaveLength(3);
        expect(result.added.every(({ provenance }) => provenance.length === 1)).toBe(true);
        expect(
          result.added.every(({ extractionVersion }) => extractionVersion === EXTRACTION_VERSION),
        ).toBe(true);
        expect(result.skippedDuplicate).toBe(0);
        expect(result.blockedByForget).toBe(0);
        expect(result.supersedeRaced).toBe(0);

        const replacement = result.added.find(({ text }) => text === REPLACEMENT.text);

        expect(replacement).toBeDefined();
        expect(result.superseded).toStrictEqual([
          { previousId: SUPERSEDING_MEMORY_ID, newId: replacement?.id },
        ]);

        const tip = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: SUPERSEDING_MEMORY_ID },
          select: { supersededAt: true, supersededById: true },
        });

        expect(tip.supersededById).toBe(replacement?.id);
        expect(tip.supersededAt).toStrictEqual(RECORDED_AT);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "skips older evidence that would supersede a newer fact",
    () =>
      Effect.gen(function* () {
        const before = yield* memoryCount;
        const first = yield* record([{ operation: "add", memory: writeAt(ADD_PERSONAL, MAY) }]);
        const newerId = first.added[0]?.id ?? "";

        const stale = yield* record([
          { operation: "supersede", supersedesId: newerId, memory: REPLACEMENT },
        ]);

        expect(stale.added).toStrictEqual([]);
        expect(stale.superseded).toStrictEqual([]);
        expect(stale.skippedDuplicate).toBe(1);
        expect(yield* memoryCount).toBe(before + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "revives a superseded fact only from evidence newer than the supersession",
    () =>
      Effect.gen(function* () {
        const first = yield* record([{ operation: "add", memory: ADD_PERSONAL }]);
        const originalId = first.added[0]?.id ?? "";

        yield* record([
          { operation: "supersede", supersedesId: originalId, memory: writeAt(REPLACEMENT, MAY) },
        ]);

        const stale = yield* record([
          {
            operation: "add",
            memory: writeAt(ADD_PERSONAL, new Date("2026-04-01T09:00:00.000Z")),
          },
        ]);
        const fresh = yield* record([
          {
            operation: "add",
            memory: writeAt(ADD_PERSONAL, new Date("2026-06-01T09:00:00.000Z")),
          },
        ]);

        expect(stale.added).toStrictEqual([]);
        expect(stale.skippedDuplicate).toBe(1);
        expect(fresh.added).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "round-trips the due date and the tag of a write through the recorded row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const result = yield* record([
          { operation: "add", memory: { ...ADD_PERSONAL, dueAt: DUE_AT, tag: ANSWER_STYLE_TAG } },
        ]);
        const [added] = result.added;

        expect(added?.dueAt).toStrictEqual(DUE_AT);
        expect(added?.tag).toBe(ANSWER_STYLE_TAG);

        const stored = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: added?.id ?? "" },
          select: { dueAt: true, tag: true },
        });

        expect(stored).toStrictEqual({ dueAt: DUE_AT, tag: ANSWER_STYLE_TAG });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the entities and relations of the facts it inserted, carrying scope and salience",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const result = yield* record([
          { operation: "add", memory: withGraph({ ...ADD_PERSONAL, salience: "core" }) },
        ]);
        const [added] = result.added;

        expect(added?.salience).toBe("core");

        const entities = yield* db.agentMemoryEntity.findMany({
          where: { memoryId: added?.id ?? "" },
          orderBy: { normalizedName: "asc" },
          select: {
            createdAt: true,
            memberId: true,
            name: true,
            normalizedName: true,
            organizationId: true,
            scopeKey: true,
            type: true,
          },
        });

        expect(entities).toStrictEqual([
          {
            createdAt: RECORDED_AT,
            memberId: BRUNO_MEMBER_ID,
            name: "Bruno St John",
            normalizedName: "bruno st john",
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: MEMBER_SCOPE_KEY,
            type: "person",
          },
          {
            createdAt: RECORDED_AT,
            memberId: null,
            name: "Zero",
            normalizedName: "zero",
            organizationId: REINTERSECT_ORG_ID,
            scopeKey: MEMBER_SCOPE_KEY,
            type: "system",
          },
        ]);

        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: added?.id ?? "" },
          select: {
            forgottenAt: true,
            objectName: true,
            objectNormalized: true,
            relation: true,
            scopeKey: true,
            subjectName: true,
            subjectNormalized: true,
            supersededAt: true,
          },
        });

        expect(relations).toStrictEqual([
          {
            forgottenAt: null,
            objectName: "Zero",
            objectNormalized: "zero",
            relation: "works_on",
            scopeKey: MEMBER_SCOPE_KEY,
            subjectName: "Bruno St John",
            subjectNormalized: "bruno st john",
            supersededAt: null,
          },
        ]);

        const aliases = yield* db.agentMemoryEntityAlias.findMany({
          where: { memoryId: added?.id ?? "" },
          select: {
            alias: true,
            aliasNormalized: true,
            canonicalName: true,
            canonicalNormalized: true,
            memberId: true,
            scopeKey: true,
            source: true,
          },
        });

        expect(aliases).toStrictEqual([
          {
            alias: "the sync engine",
            aliasNormalized: "the sync engine",
            canonicalName: "Zero",
            canonicalNormalized: "zero",
            memberId: null,
            scopeKey: MEMBER_SCOPE_KEY,
            source: "extraction",
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes no graph for a fact the insert skipped as a duplicate",
    () =>
      Effect.gen(function* () {
        yield* record([{ operation: "add", memory: withGraph(ADD_PERSONAL) }]);

        const entities = yield* entityCount;
        const relations = yield* relationCount;

        const replay = yield* record([{ operation: "add", memory: withGraph(ADD_PERSONAL) }]);

        expect(replay.added).toStrictEqual([]);
        expect(yield* entityCount).toBe(entities);
        expect(yield* relationCount).toBe(relations);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "retires the previous memory's relations when a fact is superseded",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const first = yield* record([{ operation: "add", memory: withGraph(ADD_PERSONAL) }]);
        const previousId = first.added[0]?.id ?? "";

        const second = yield* record([
          { operation: "supersede", supersedesId: previousId, memory: withGraph(REPLACEMENT) },
        ]);

        expect(second.superseded).toHaveLength(1);

        const retired = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: previousId },
          select: { supersededAt: true },
        });

        expect(retired).toStrictEqual([{ supersededAt: RECORDED_AT }]);

        const current = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: second.added[0]?.id ?? "" },
          select: { supersededAt: true },
        });

        expect(current).toStrictEqual([{ supersededAt: null }]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never writes a fact whose entity or relation name carries a secret",
    () =>
      Effect.gen(function* () {
        const entities = yield* entityCount;

        const result = yield* record([
          {
            operation: "add",
            memory: {
              ...ADD_PERSONAL,
              entities: [
                {
                  name: "ghp_abcdefghijklmnopqrstuvwxyz0123",
                  normalizedName: "ghp_abcdefghijklmnopqrstuvwxyz0123",
                  type: "other",
                  memberId: null,
                  aliases: [],
                },
              ],
            },
          },
          {
            operation: "add",
            memory: {
              ...ADD_WORKSPACE,
              relations: [
                {
                  subjectName: "Zero",
                  subjectNormalized: "zero",
                  relation: "uses",
                  objectName: "AKIAIOSFODNN7EXAMPLE",
                  objectNormalized: "akiaiosfodnn7example",
                },
              ],
            },
          },
        ]);

        expect(result.droppedSecret).toBe(2);
        expect(result.added).toStrictEqual([]);
        expect(yield* entityCount).toBe(entities);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "bumps the fact revision once per touched scope",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const workspaceProfile = db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
            },
          },
          select: { factsRevision: true, summarizedRevision: true },
        });
        const before = yield* memberFactsRevision;
        const workspaceBefore = yield* workspaceProfile;

        yield* record(BATCH);

        expect(yield* memberFactsRevision).toBe(before + 1);
        expect(yield* workspaceProfile).toStrictEqual({
          factsRevision: workspaceBefore.factsRevision + 1,
          summarizedRevision: workspaceBefore.summarizedRevision,
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "does nothing when the same batch is replayed",
    () =>
      Effect.gen(function* () {
        yield* record(BATCH);

        const memories = yield* memoryCount;
        const provenance = yield* provenanceCount;
        const revision = yield* memberFactsRevision;

        const replay = yield* record(BATCH);

        expect(replay.added).toStrictEqual([]);
        expect(replay.skippedDuplicate).toBe(3);
        expect(replay.superseded).toStrictEqual([]);
        expect(yield* memoryCount).toBe(memories);
        expect(yield* provenanceCount).toBe(provenance);
        expect(yield* memberFactsRevision).toBe(revision);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never writes a fact that carries a secret",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const memories = yield* memoryCount;

        const result = yield* record([
          ...SECRET_TEXTS.map(
            (text): MemoryRecordOperation => ({
              operation: "add",
              memory: write(WORKSPACE_SCOPE, text),
            }),
          ),
          { operation: "add", memory: ADD_PERSONAL },
        ]);

        expect(result.droppedSecret).toBe(SECRET_TEXTS.length);
        expect(result.added.map(({ text }) => text)).toStrictEqual([ADD_PERSONAL.text]);
        expect(yield* memoryCount).toBe(memories + 1);
        expect(yield* db.agentMemory.count({ where: { text: { contains: "S3cr3tP4ss" } } })).toBe(
          0,
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "reports a secret batch without touching the database",
    () =>
      Effect.gen(function* () {
        const memories = yield* memoryCount;
        const revision = yield* memberFactsRevision;

        const result = yield* record(
          SECRET_TEXTS.map(
            (text): MemoryRecordOperation => ({
              operation: "add",
              memory: write(MEMBER_SCOPE, text),
            }),
          ),
        );

        expect(result.droppedSecret).toBe(SECRET_TEXTS.length);
        expect(result.added).toStrictEqual([]);
        expect(yield* memoryCount).toBe(memories);
        expect(yield* memberFactsRevision).toBe(revision);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "commits the rest of the batch when the database skips a colliding row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.$executeRawUnsafe(CURRENT_SCOPE_CONTENT_INDEX);

        const memories = yield* memoryCount;
        const provenance = yield* provenanceCount;

        const result = yield* record([
          { operation: "add", memory: ADD_PERSONAL },
          { operation: "add", memory: write(MEMBER_SCOPE, `  ${ADD_PERSONAL.text}  `) },
          { operation: "add", memory: ADD_WORKSPACE },
        ]);

        expect([...result.added].map(({ text }) => text).sort()).toStrictEqual(
          [ADD_PERSONAL.text, ADD_WORKSPACE.text].sort(),
        );
        expect(result.skippedDuplicate).toBe(1);
        expect(yield* memoryCount).toBe(memories + 2);
        expect(yield* provenanceCount).toBe(provenance + 2);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a supersede target in another scope alone",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const result = yield* record([
          { operation: "supersede", supersedesId: SUPERSEDED_MEMORY_ID, memory: ADD_WORKSPACE },
        ]);

        expect(result.added).toHaveLength(1);
        expect(result.superseded).toStrictEqual([]);
        expect(result.supersedeRaced).toBe(1);

        const tip = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: SUPERSEDING_MEMORY_ID },
          select: { supersededAt: true, supersededById: true },
        });

        expect(tip).toStrictEqual({ supersededAt: null, supersededById: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses to write a fact that was forgotten in the same scope",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* db.agentMemory.update({
          where: { id: FORGOTTEN_MEMORY_ID },
          data: { contentHash: memoryContentHash(ADD_PERSONAL.text) },
        });

        const result = yield* record([{ operation: "add", memory: ADD_PERSONAL }]);

        expect(result.added).toStrictEqual([]);
        expect(result.blockedByForget).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "rolls the whole batch back when one row cannot be written",
    () =>
      Effect.gen(function* () {
        const memories = yield* memoryCount;
        const revision = yield* memberFactsRevision;
        const orphaned: MemoryWrite = {
          ...ADD_WORKSPACE,
          provenance: [
            {
              source: {
                sourceKind: "agentConversation",
                conversationId: "mem0missingconversation1",
                userMessageId: USER_MESSAGE_ID,
              },
              authorMemberId: BRUNO_MEMBER_ID,
              observedAt: RECORDED_AT,
              quote: null,
            },
          ],
        };

        yield* Effect.flip(
          record([
            { operation: "add", memory: ADD_PERSONAL },
            { operation: "add", memory: orphaned },
          ]),
        );

        expect(yield* memoryCount).toBe(memories);
        expect(yield* memberFactsRevision).toBe(revision);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "commits nothing when a supersede target is gone",
    () =>
      Effect.gen(function* () {
        const memories = yield* memoryCount;
        const provenance = yield* provenanceCount;
        const revision = yield* memberFactsRevision;

        const failure = yield* Effect.flip(
          record([
            { operation: "add", memory: ADD_PERSONAL },
            {
              operation: "supersede",
              supersedesId: "mem0missingtarget0000001",
              memory: REPLACEMENT,
            },
          ]),
        );

        expect(failure._tag).toBe("MemoryNotFoundError");
        expect(yield* memoryCount).toBe(memories);
        expect(yield* provenanceCount).toBe(provenance);
        expect(yield* memberFactsRevision).toBe(revision);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
  it.effect(
    "retires the subject's member scope role fact when a circle memory replaces it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const seeded = yield* record([{ operation: "add", memory: MEMBER_ROLE_FACT }]);
        const targetId = seeded.added[0]?.id ?? "";
        const memberRevision = yield* factsRevisionFor(MEMBER_SCOPE_KEY);
        const circleRevision = yield* factsRevisionFor(CIRCLE_SCOPE_KEY);

        const result = yield* record([
          { operation: "supersede", supersedesId: targetId, memory: CIRCLE_ROLE_FACT },
        ]);
        const replacementId = result.added[0]?.id ?? "";

        expect(result.added).toHaveLength(1);
        expect(result.supersedeRaced).toBe(0);
        expect(result.superseded).toStrictEqual([{ previousId: targetId, newId: replacementId }]);

        const target = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: targetId },
          select: { supersededAt: true, supersededById: true },
        });

        expect(target).toStrictEqual({
          supersededAt: RECORDED_AT,
          supersededById: replacementId,
        });
        expect([...result.touchedScopes.map(scopeKey)].sort()).toStrictEqual(
          [CIRCLE_SCOPE_KEY, MEMBER_SCOPE_KEY].sort(),
        );
        expect(yield* factsRevisionFor(MEMBER_SCOPE_KEY)).toBe(memberRevision + 1);
        expect(yield* factsRevisionFor(CIRCLE_SCOPE_KEY)).toBe(circleRevision + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a member scope role fact a circle memory about somebody else names",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const seeded = yield* record([{ operation: "add", memory: MEMBER_ROLE_FACT }]);
        const targetId = seeded.added[0]?.id ?? "";
        const memberRevision = yield* factsRevisionFor(MEMBER_SCOPE_KEY);

        const result = yield* record([
          { operation: "supersede", supersedesId: targetId, memory: OTHER_SUBJECT_ROLE_FACT },
        ]);

        expect(result.added).toHaveLength(1);
        expect(result.superseded).toStrictEqual([]);
        expect(result.supersedeRaced).toBe(1);
        expect(result.touchedScopes.map(scopeKey)).toStrictEqual([CIRCLE_SCOPE_KEY]);
        expect(yield* factsRevisionFor(MEMBER_SCOPE_KEY)).toBe(memberRevision);

        const target = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: targetId },
          select: { supersededAt: true, supersededById: true },
        });

        expect(target).toStrictEqual({ supersededAt: null, supersededById: null });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
