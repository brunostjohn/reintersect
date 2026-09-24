import type { MemoryRecordOperation, MemoryScope, MemorySubject, MemoryWrite } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect } from "effect";
import { consolidatedSalience, consolidateGroup, retireSupersededChains } from "./consolidate";
import { forgetMemories } from "./forget";
import { recordMemories } from "./record";

const RECORDED_AT = new Date("2026-03-01T09:00:00.000Z");
const CONSOLIDATED_AT = new Date("2026-03-20T22:45:00.000Z");
const EXTRACTION_VERSION = "2026-09-14.1";

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

interface WriteOptions {
  readonly entity?: string;
  readonly nonce: string;
  readonly text: string;
}

const write = ({ entity, nonce, text }: WriteOptions): MemoryWrite => ({
  scope: MEMBER_SCOPE,
  kind: "knowledge",
  text,
  salience: "useful",
  aboutMemberId: null,
  validUntil: null,
  dueAt: null,
  tag: null,
  entities:
    entity === undefined
      ? []
      : [
          {
            name: entity,
            normalizedName: entity.toLowerCase(),
            type: "system",
            memberId: null,
            aliases: [],
          },
        ],
  relations:
    entity === undefined
      ? []
      : [
          {
            subjectName: "Bruno St John",
            subjectNormalized: "bruno st john",
            relation: "works_on",
            objectName: entity,
            objectNormalized: entity.toLowerCase(),
          },
        ],
  provenance: [
    {
      source: {
        sourceKind: "manual",
        conversationId: PENDING_CHOICE_CONVERSATION_ID,
        memberId: BRUNO_MEMBER_ID,
        nonce,
      },
      authorMemberId: BRUNO_MEMBER_ID,
      observedAt: RECORDED_AT,
      quote: null,
    },
  ],
  extractionVersion: null,
  recordedAt: RECORDED_AT,
});

const GROUP: ReadonlyArray<MemoryWrite> = [
  write({ entity: "Railway", nonce: "n1", text: "The billing service runs on Railway." }),
  write({
    entity: "Railway",
    nonce: "n2",
    text: "The billing service runs on Railway in eu-west.",
  }),
  write({ entity: "Redis", nonce: "n3", text: "The billing service runs on Railway with Redis." }),
];

const CANONICAL: MemoryWrite = {
  ...write({
    nonce: "canonical",
    text: "The billing service runs on Railway in eu-west, with Redis.",
  }),
  salience: "core",
  provenance: [],
  extractionVersion: "2026-09-17.1",
  recordedAt: CONSOLIDATED_AT,
};

const record = (operations: ReadonlyArray<MemoryRecordOperation>) =>
  recordMemories({
    extractionVersion: EXTRACTION_VERSION,
    operations,
    organizationId: REINTERSECT_ORG_ID,
  });

const recordGroup = Effect.gen(function* () {
  const result = yield* record(GROUP.map((memory) => ({ operation: "add" as const, memory })));

  return result.added.map(({ id }) => id);
});

const consolidate = (supersedesIds: ReadonlyArray<string>) =>
  consolidateGroup({
    canonical: CANONICAL,
    organizationId: REINTERSECT_ORG_ID,
    scope: MEMBER_SCOPE,
    supersedesIds,
  });

describe("consolidatedSalience", () => {
  const nowMillis = CONSOLIDATED_AT.getTime();
  const daysAgo = (days: number) => new Date(nowMillis - days * 24 * 60 * 60 * 1000);

  it("keeps the strongest salience in the group", () => {
    expect(
      consolidatedSalience({
        members: [
          { createdAt: daysAgo(400), salience: "detail" },
          { createdAt: daysAgo(380), salience: "useful" },
        ],
        nowMillis,
      }),
    ).toBe("useful");
  });

  it("promotes one level when three memories were recorded within thirty days", () => {
    expect(
      consolidatedSalience({
        members: [
          { createdAt: daysAgo(1), salience: "detail" },
          { createdAt: daysAgo(10), salience: "detail" },
          { createdAt: daysAgo(29), salience: "detail" },
        ],
        nowMillis,
      }),
    ).toBe("useful");
  });

  it("leaves the salience alone when only two memories are recent", () => {
    expect(
      consolidatedSalience({
        members: [
          { createdAt: daysAgo(1), salience: "detail" },
          { createdAt: daysAgo(10), salience: "detail" },
          { createdAt: daysAgo(31), salience: "detail" },
        ],
        nowMillis,
      }),
    ).toBe("detail");
  });

  it("caps the promotion at core", () => {
    expect(
      consolidatedSalience({
        members: [
          { createdAt: daysAgo(1), salience: "core" },
          { createdAt: daysAgo(2), salience: "useful" },
          { createdAt: daysAgo(3), salience: "detail" },
        ],
        nowMillis,
      }),
    ).toBe("core");
  });
});

describe("consolidateGroup", () => {
  it.effect(
    "writes one canonical memory and supersedes every memory in the group",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ids = yield* recordGroup;
        const { canonicalId, supersededIds } = yield* consolidate(ids);

        expect(supersededIds.sort()).toStrictEqual(ids.sort());

        const canonical = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: canonicalId },
          select: {
            createdAt: true,
            extractionVersion: true,
            forgottenAt: true,
            kind: true,
            retiredAt: true,
            salience: true,
            scopeKey: true,
            supersededAt: true,
            text: true,
          },
        });

        expect(canonical).toStrictEqual({
          createdAt: CONSOLIDATED_AT,
          extractionVersion: "2026-09-17.1",
          forgottenAt: null,
          kind: "knowledge",
          retiredAt: null,
          salience: "core",
          scopeKey: MEMBER_SCOPE_KEY,
          supersededAt: null,
          text: CANONICAL.text,
        });

        const replaced = yield* db.agentMemory.findMany({
          where: { id: { in: [...ids] } },
          select: { supersededAt: true, supersededById: true },
        });

        expect(replaced).toHaveLength(3);
        expect(
          replaced.every(
            (row) =>
              row.supersededById === canonicalId &&
              row.supersededAt?.getTime() === CONSOLIDATED_AT.getTime(),
          ),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "copies every provenance row of the group onto the canonical memory",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ids = yield* recordGroup;
        const { canonicalId } = yield* consolidate(ids);

        const provenance = yield* db.agentMemoryProvenance.findMany({
          where: { memoryId: canonicalId },
          orderBy: { sourceKey: "asc" },
          select: { authorMemberId: true, conversationId: true, sourceKey: true },
        });

        expect(provenance).toStrictEqual([
          {
            authorMemberId: BRUNO_MEMBER_ID,
            conversationId: PENDING_CHOICE_CONVERSATION_ID,
            sourceKey: `manual:${BRUNO_MEMBER_ID}:n1`,
          },
          {
            authorMemberId: BRUNO_MEMBER_ID,
            conversationId: PENDING_CHOICE_CONVERSATION_ID,
            sourceKey: `manual:${BRUNO_MEMBER_ID}:n2`,
          },
          {
            authorMemberId: BRUNO_MEMBER_ID,
            conversationId: PENDING_CHOICE_CONVERSATION_ID,
            sourceKey: `manual:${BRUNO_MEMBER_ID}:n3`,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "unions the entities and relations of the group and supersedes the old relations",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ids = yield* recordGroup;
        const { canonicalId } = yield* consolidate(ids);

        const entities = yield* db.agentMemoryEntity.findMany({
          where: { memoryId: canonicalId },
          orderBy: { normalizedName: "asc" },
          select: { normalizedName: true, scopeKey: true },
        });
        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: canonicalId },
          orderBy: { objectNormalized: "asc" },
          select: { objectNormalized: true, supersededAt: true },
        });
        const replacedRelations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: { in: [...ids] } },
          select: { supersededAt: true },
        });

        expect(entities).toStrictEqual([
          { normalizedName: "railway", scopeKey: MEMBER_SCOPE_KEY },
          { normalizedName: "redis", scopeKey: MEMBER_SCOPE_KEY },
        ]);
        expect(relations).toStrictEqual([
          { objectNormalized: "railway", supersededAt: null },
          { objectNormalized: "redis", supersededAt: null },
        ]);
        expect(
          replacedRelations.every(
            ({ supersededAt }) => supersededAt?.getTime() === CONSOLIDATED_AT.getTime(),
          ),
        ).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "bumps the scope revision so the profile refresh picks the canonical up",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ids = yield* recordGroup;
        const before = yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: MEMBER_SCOPE_KEY,
            },
          },
          select: { factsRevision: true },
        });

        yield* consolidate(ids);

        const after = yield* db.agentMemoryScopeProfile.findUniqueOrThrow({
          where: {
            organizationId_scopeKey: {
              organizationId: REINTERSECT_ORG_ID,
              scopeKey: MEMBER_SCOPE_KEY,
            },
          },
          select: { factsRevision: true },
        });

        expect(after.factsRevision).toBe(before.factsRevision + 1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a forgotten member's provenance, entities and relations off the canonical",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const recorded = yield* record(
          GROUP.map((memory) => ({ operation: "add" as const, memory })),
        );
        const forgotten = recorded.added.find(({ text }) => text.includes("Redis"));

        yield* forgetMemories({
          memoryIds: [forgotten?.id ?? ""],
          reason: null,
          subject: BRUNO,
          surface: "test",
        });

        const { canonicalId } = yield* consolidate(recorded.added.map(({ id }) => id));

        const provenance = yield* db.agentMemoryProvenance.findMany({
          where: { memoryId: canonicalId },
          orderBy: { sourceKey: "asc" },
          select: { sourceKey: true },
        });
        const entities = yield* db.agentMemoryEntity.findMany({
          where: { memoryId: canonicalId },
          orderBy: { normalizedName: "asc" },
          select: { normalizedName: true },
        });
        const relations = yield* db.agentMemoryRelation.findMany({
          where: { memoryId: canonicalId },
          orderBy: { objectNormalized: "asc" },
          select: { objectNormalized: true },
        });

        expect(provenance.map(({ sourceKey }) => sourceKey)).toStrictEqual([
          `manual:${BRUNO_MEMBER_ID}:n1`,
          `manual:${BRUNO_MEMBER_ID}:n2`,
        ]);
        expect(entities.map(({ normalizedName }) => normalizedName)).toStrictEqual(["railway"]);
        expect(relations.map(({ objectNormalized }) => objectNormalized)).toStrictEqual([
          "railway",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a memory another run already superseded out of the supersession",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const ids = yield* recordGroup;
        const [first, ...rest] = ids;
        const replacement = yield* record([
          {
            operation: "supersede",
            memory: write({ nonce: "n4", text: "The billing service moved to Fly." }),
            supersedesId: first ?? "",
          },
        ]);
        const { canonicalId, supersededIds } = yield* consolidate(ids);

        expect(supersededIds.sort()).toStrictEqual(rest.sort());

        const replaced = yield* db.agentMemory.findUniqueOrThrow({
          where: { id: first ?? "" },
          select: { supersededById: true },
        });

        expect(replaced.supersededById).toBe(replacement.added[0]?.id);
        expect(replaced.supersededById).not.toBe(canonicalId);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("retireSupersededChains", () => {
  it.effect(
    "retires the memories deeper than the hops it keeps and repoints them at the tip",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const first = yield* record([
          { operation: "add", memory: write({ nonce: "c1", text: "Billing runs on Railway." }) },
        ]);
        const oldest = first.added[0]?.id ?? "";
        const chain = yield* Effect.forEach(
          ["c2", "c3", "c4"] as const,
          (nonce, step) =>
            record([
              {
                operation: "supersede",
                memory: write({ nonce, text: `Billing runs on Railway, revision ${step + 2}.` }),
                supersedesId: oldest,
              },
            ]).pipe(Effect.map((result) => result.added[0]?.id ?? "")),
          { concurrency: 1 },
        );
        const tip = chain.at(-1) ?? "";

        const retired = yield* retireSupersededChains({
          keepHops: 2,
          organizationId: REINTERSECT_ORG_ID,
          scope: MEMBER_SCOPE,
        });

        expect(retired).toStrictEqual([oldest]);

        const rows = yield* db.agentMemory.findMany({
          where: { id: { in: [oldest, ...chain] } },
          select: { id: true, retiredAt: true, supersededById: true },
        });
        const retiredRow = rows.find(({ id }) => id === oldest);
        const keptRows = rows.filter(({ id }) => id !== oldest && id !== tip);

        expect(retiredRow?.retiredAt).not.toBeNull();
        expect(retiredRow?.supersededById).toBe(tip);
        expect(keptRows.every(({ retiredAt }) => retiredAt === null)).toBe(true);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a short chain alone",
    () =>
      Effect.gen(function* () {
        const ids = yield* recordGroup;

        yield* consolidate(ids);

        const retired = yield* retireSupersededChains({
          keepHops: 2,
          organizationId: REINTERSECT_ORG_ID,
          scope: MEMBER_SCOPE,
        });

        expect(retired).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
