import type { MemoryScope, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_MEMORY_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  REINTERSECT_WORKSPACE_MEMORY_ID,
} from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { entityPage } from "./entityPage";

const BRUNO: MemorySubject = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const FABIA: MemorySubject = {
  memberId: FABIA_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: FABIA_USER_ID,
};

const MEMBER_SCOPE: MemoryScope = {
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId: BRUNO_MEMBER_ID,
};

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const MEMBER_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const WORKSPACE_SCOPE_KEY = `workspace:${REINTERSECT_ORG_ID}`;

const COMMITMENT_MEMORY_ID = "mem0entitypagecommitment";
const DECISION_MEMORY_ID = "mem0entitypagedecision01";
const DECISION_ID = "dec0entitypagedecision01";

const testLayer = Layer.merge(createAllDbsLayer({ seed: true }), MeilisearchTestLayer);

interface SeedMemoryOptions {
  readonly createdAt: Date;
  readonly dueAt?: Date;
  readonly id: string;
  readonly kind: "commitment" | "decision";
  readonly salience: "core" | "useful" | "detail";
  readonly text: string;
}

const seedWorkspaceMemory = Effect.fn("entityPage.test.seedWorkspaceMemory")(function* ({
  createdAt,
  dueAt,
  id,
  kind,
  salience,
  text,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: WORKSPACE_SCOPE_KEY,
      kind,
      text,
      salience,
      contentHash: id,
      dueAt: dueAt ?? null,
      createdAt,
      updatedAt: createdAt,
      extractionVersion: "test",
    },
    select: { id: true },
  });
});

const seedEntity = Effect.fn("entityPage.test.seedEntity")(function* (
  memoryId: string,
  scopeKey: string,
) {
  const db = yield* PrismaService;

  yield* db.agentMemoryEntity.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey,
      memoryId,
      name: "Zero",
      normalizedName: "zero",
      type: "system",
    },
    select: { id: true },
  });
});

const seedDecisionProvenance = Effect.fn("entityPage.test.seedDecisionProvenance")(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostDecisionRun.create({
    data: { id: `${DECISION_ID}-run`, postId: DECISION_DEMO_POST_ID, status: "published" },
  });
  yield* db.teamMessageBoardPostDecision.create({
    data: {
      id: DECISION_ID,
      postId: DECISION_DEMO_POST_ID,
      sourceRunId: `${DECISION_ID}-run`,
      titleText: "Keep the sync engine named Zero",
      summaryText: "The workspace keeps calling its sync engine Zero.",
      document: { type: "doc", content: [] },
      resolvedById: BRUNO_MEMBER_ID,
    },
    select: { id: true },
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: DECISION_MEMORY_ID,
      sourceKind: "decision",
      sourceKey: `decision:${DECISION_ID}`,
      postId: DECISION_DEMO_POST_ID,
      decisionId: DECISION_ID,
      observedAt: new Date("2026-09-12T09:00:00.000Z"),
    },
    select: { id: true },
  });
});

const seedZeroPage = Effect.fn("entityPage.test.seedZeroPage")(function* () {
  const db = yield* PrismaService;

  yield* seedWorkspaceMemory({
    createdAt: new Date("2026-09-10T09:00:00.000Z"),
    dueAt: new Date("2026-09-20T09:00:00.000Z"),
    id: COMMITMENT_MEMORY_ID,
    kind: "commitment",
    salience: "core",
    text: "Bruno takes the Zero upgrade to production before the launch.",
  });
  yield* seedWorkspaceMemory({
    createdAt: new Date("2026-09-12T09:00:00.000Z"),
    id: DECISION_MEMORY_ID,
    kind: "decision",
    salience: "detail",
    text: "The workspace keeps calling its sync engine Zero.",
  });
  yield* seedDecisionProvenance();
  yield* seedEntity(COMMITMENT_MEMORY_ID, WORKSPACE_SCOPE_KEY);
  yield* seedEntity(DECISION_MEMORY_ID, WORKSPACE_SCOPE_KEY);
  yield* seedEntity(REINTERSECT_WORKSPACE_MEMORY_ID, WORKSPACE_SCOPE_KEY);
  yield* seedEntity(BRUNO_MEMORY_ID, MEMBER_SCOPE_KEY);

  yield* db.agentMemoryEntityAlias.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
      alias: "Zero Sync",
      aliasNormalized: "zero sync",
      canonicalName: "Zero",
      canonicalNormalized: "zero",
      source: "extraction",
    },
    select: { id: true },
  });
  yield* db.agentMemoryRelation.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: WORKSPACE_SCOPE_KEY,
      memoryId: REINTERSECT_WORKSPACE_MEMORY_ID,
      subjectName: "Reintersect",
      subjectNormalized: "reintersect",
      relation: "uses",
      objectName: "Zero",
      objectNormalized: "zero",
    },
    select: { id: true },
  });
});

const TWIN_TEXT = "The connector mirror writes one fact into every linked circle.";

const seedCircleTwin = Effect.fn("entityPage.test.seedCircleTwin")(function* (
  id: string,
  teamId: string,
) {
  const db = yield* PrismaService;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey: `circle:${teamId}`,
      teamId,
      kind: "decision",
      text: TWIN_TEXT,
      salience: "useful",
      contentHash: id,
      createdAt: new Date("2026-09-14T09:00:00.000Z"),
      updatedAt: new Date("2026-09-14T09:00:00.000Z"),
      extractionVersion: "test",
    },
    select: { id: true },
  });
  yield* db.agentMemoryEntity.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKey: `circle:${teamId}`,
      memoryId: id,
      name: "Mirror",
      normalizedName: "mirror",
      type: "system",
    },
    select: { id: true },
  });
});

describe("entityPage", () => {
  it.effect(
    "sorts the facts by salience, splits out the decisions and the commitments, dates the page and answers to an alias",
    () =>
      Effect.gen(function* () {
        yield* seedZeroPage();

        const page = yield* entityPage({
          entity: "  Zero  ",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: BRUNO,
        });
        const byAlias = yield* entityPage({
          entity: "Zero Sync",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(byAlias.entity).toBe("Zero Sync");
        expect(byAlias.facts.map(({ id }) => id)).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
        expect(page.facts.map(({ id }) => id)).toStrictEqual([
          COMMITMENT_MEMORY_ID,
          REINTERSECT_WORKSPACE_MEMORY_ID,
          BRUNO_MEMORY_ID,
          DECISION_MEMORY_ID,
        ]);
        expect(page.decisions.map(({ id, decisionId }) => [id, decisionId])).toStrictEqual([
          [DECISION_MEMORY_ID, DECISION_ID],
        ]);
        expect(page.commitments.map(({ id, dueAt }) => [id, dueAt])).toStrictEqual([
          [COMMITMENT_MEMORY_ID, new Date("2026-09-20T09:00:00.000Z")],
        ]);
        expect(page.aliases).toStrictEqual(["Zero Sync"]);
        expect(page.relations.map(({ relation }) => relation)).toStrictEqual(["uses"]);
        expect(page.lastSeenAt).toStrictEqual(new Date("2026-09-12T09:00:00.000Z"));
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a kept commitment among the facts but not among the open commitments",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedZeroPage();
        yield* db.agentMemory.update({
          where: { id: COMMITMENT_MEMORY_ID },
          data: { keptAt: new Date("2026-09-15T09:00:00.000Z") },
        });

        const page = yield* entityPage({
          entity: "Zero",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(page.facts.map(({ id }) => id)).toContain(COMMITMENT_MEMORY_ID);
        expect(page.commitments).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "never serves a fact the caller cannot read and answers an empty name with an empty page",
    () =>
      Effect.gen(function* () {
        yield* seedZeroPage();

        const other = yield* entityPage({
          entity: "Zero",
          scopes: [MEMBER_SCOPE, WORKSPACE_SCOPE],
          subject: FABIA,
        });
        const blank = yield* entityPage({
          entity: "   ",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(other.facts.map(({ id }) => id)).not.toContain(BRUNO_MEMORY_ID);
        expect(other.facts.map(({ id }) => id)).toContain(REINTERSECT_WORKSPACE_MEMORY_ID);
        expect(blank).toStrictEqual({
          entity: "   ",
          aliases: [],
          facts: [],
          relations: [],
          decisions: [],
          commitments: [],
          lastSeenAt: null,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "collapses the same fact mirrored into two circles the reader belongs to",
    () =>
      Effect.gen(function* () {
        yield* seedCircleTwin("mem0entitytwinallhands01", ALL_HANDS_TEAM_ID);
        yield* seedCircleTwin("mem0entitytwinfrens00001", FRENS_TEAM_ID);

        const page = yield* entityPage({
          entity: "Mirror",
          scopes: [
            { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
            { kind: "circle", organizationId: REINTERSECT_ORG_ID, teamId: FRENS_TEAM_ID },
          ],
          subject: BRUNO,
        });

        expect(page.facts.map(({ text }) => text)).toStrictEqual([TWIN_TEXT]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "groups one outside person's facts under every name they were heard by, across a merge",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const kept = yield* db.person.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "external",
            name: "Sam Lee",
            normalizedName: "sam lee",
          },
        });
        const merged = yield* db.person.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "external",
            name: "Sammy",
            normalizedName: "sammy",
            mergedIntoId: kept.id,
          },
        });
        const facts = [
          { id: "mem0entitypersonsamlee01", name: "Sam Lee", personId: kept.id },
          { id: "mem0entitypersonsammy001", name: "Sammy", personId: merged.id },
        ];

        yield* Effect.forEach(facts, ({ id, name, personId }) =>
          Effect.gen(function* () {
            yield* seedWorkspaceMemory({
              createdAt: new Date("2026-09-12T09:00:00.000Z"),
              id,
              kind: "commitment",
              salience: "useful",
              text: `${name} will send the security questionnaire`,
            });
            yield* db.agentMemoryEntity.create({
              data: {
                organizationId: REINTERSECT_ORG_ID,
                scopeKey: WORKSPACE_SCOPE_KEY,
                memoryId: id,
                name,
                normalizedName: name.toLowerCase(),
                type: "person",
                personId,
              },
              select: { id: true },
            });
          }),
        );

        const page = yield* entityPage({
          entity: "Sam Lee",
          scopes: [WORKSPACE_SCOPE],
          subject: BRUNO,
        });

        expect(page.facts.map(({ id }) => id).sort()).toStrictEqual(
          facts.map(({ id }) => id).sort(),
        );
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
