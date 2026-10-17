import type { Prisma } from "@reintersect/database";
import type { MemoryEntityType, MemorySubject } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTestLayer } from "@reintersect/effect/test/meilisearch";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, TestClock } from "effect";
import { normalizeEntityName } from "#schema/index";
import { AgentMemory } from "#service";
import { memberGraphKey } from "./canonical";
import { readableGraph } from "./readable";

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

const BRUNO_SCOPE_KEY = `member:${BRUNO_MEMBER_ID}`;
const FABIA_SCOPE_KEY = `member:${FABIA_MEMBER_ID}`;
const WORKSPACE_KEY = `workspace:${REINTERSECT_ORG_ID}`;
const BRUNO_NODE = memberGraphKey(BRUNO_MEMBER_ID);

const NOW_MILLIS = Date.UTC(2026, 8, 15, 9);
const EARLY = new Date(Date.UTC(2026, 1, 1));
const MARCH = new Date(Date.UTC(2026, 2, 1));
const MID_MARCH = new Date(Date.UTC(2026, 2, 15));
const APRIL = new Date(Date.UTC(2026, 3, 1));
const MAY = new Date(Date.UTC(2026, 4, 1));
const JUNE = new Date(Date.UTC(2026, 5, 1));
const JULY = new Date(Date.UTC(2026, 6, 1));

const PERSONAL_ID = "mem0graphpersonalbruno01";
const FABIA_PERSONAL_ID = "mem0graphpersonalfabia01";
const AUTHORED_ID = "mem0graphworkspaceauth01";
const PLAIN_ID = "mem0graphworkspaceplain1";
const EXPIRED_ID = "mem0graphexpired00000001";

interface SeedEntity {
  readonly memberId?: string;
  readonly name: string;
  readonly type: MemoryEntityType;
}

interface SeedMemory {
  readonly at: Date;
  readonly entities: ReadonlyArray<SeedEntity>;
  readonly id: string;
  readonly row: Omit<
    Prisma.AgentMemoryCreateManyInput,
    "contentHash" | "kind" | "organizationId" | "text"
  >;
}

const ZERO: SeedEntity = { name: "Zero", type: "system" };

const MEMORIES: ReadonlyArray<SeedMemory> = [
  {
    id: PERSONAL_ID,
    at: MARCH,
    row: { scopeKind: "member", scopeKey: BRUNO_SCOPE_KEY, memberId: BRUNO_MEMBER_ID },
    entities: [{ name: "Lisbon", type: "place" }],
  },
  {
    id: FABIA_PERSONAL_ID,
    at: EARLY,
    row: { scopeKind: "member", scopeKey: FABIA_SCOPE_KEY, memberId: FABIA_MEMBER_ID },
    entities: [{ name: "Fabia Secret", type: "other" }, ZERO],
  },
  {
    id: "mem0graphcirclefrens0001",
    at: MID_MARCH,
    row: { scopeKind: "circle", scopeKey: `circle:${FRENS_TEAM_ID}`, teamId: FRENS_TEAM_ID },
    entities: [
      { name: "Launch Retro", type: "project" },
      { name: "Reintersect", type: "organisation" },
    ],
  },
  {
    id: "mem0graphcirclefabia0001",
    at: EARLY,
    row: { scopeKind: "circle", scopeKey: `circle:${FABIA_TEAM_ID}`, teamId: FABIA_TEAM_ID },
    entities: [{ name: "Fabia Circle Plan", type: "project" }, ZERO],
  },
  {
    id: AUTHORED_ID,
    at: APRIL,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY },
    entities: [
      ZERO,
      { name: "Reintersect", type: "organisation" },
      { name: "Bruno St John", type: "person", memberId: BRUNO_MEMBER_ID },
    ],
  },
  {
    id: "mem0graphworkspaceabout1",
    at: MAY,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY, aboutMemberId: BRUNO_MEMBER_ID },
    entities: [{ name: "Design System", type: "project" }],
  },
  {
    id: PLAIN_ID,
    at: JUNE,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY },
    entities: [
      { name: "Meilisearch", type: "system" },
      { name: "ZR", type: "system" },
      { name: "Bruno", type: "person", memberId: BRUNO_MEMBER_ID },
    ],
  },
  {
    id: "mem0graphsuperseded00001",
    at: EARLY,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY, supersededAt: MAY },
    entities: [{ name: "Old Plan", type: "project" }, ZERO],
  },
  {
    id: "mem0graphforgotten000001",
    at: EARLY,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY, forgottenAt: MAY },
    entities: [{ name: "Forgotten Plan", type: "project" }, ZERO],
  },
  {
    id: "mem0graphretired00000001",
    at: EARLY,
    row: { scopeKind: "workspace", scopeKey: WORKSPACE_KEY, retiredAt: MAY },
    entities: [{ name: "Retired Plan", type: "project" }, ZERO],
  },
  {
    id: EXPIRED_ID,
    at: EARLY,
    row: {
      scopeKind: "workspace",
      scopeKey: WORKSPACE_KEY,
      validUntil: new Date(Date.UTC(2026, 8, 1)),
    },
    entities: [{ name: "Devin Park", type: "person" }, ZERO],
  },
  {
    id: "mem0graphrepoavailable01",
    at: JULY,
    row: {
      scopeKind: "repository",
      scopeKey: "repository:repo-open",
      repositoryId: "repo-open",
      repositoryFullName: "reintersect/open",
    },
    entities: [{ name: "Open Repo", type: "repository" }],
  },
  {
    id: "mem0graphrepohidden00001",
    at: EARLY,
    row: {
      scopeKind: "repository",
      scopeKey: "repository:repo-hidden",
      repositoryId: "repo-hidden",
      repositoryFullName: "reintersect/hidden",
      repositoryAvailable: false,
    },
    entities: [{ name: "Hidden Repo", type: "repository" }, ZERO],
  },
];

interface SeedRelationOptions {
  readonly at: Date;
  readonly memoryId: string;
  readonly object: string;
  readonly relation: string;
  readonly scopeKey: string;
  readonly subject: string;
  readonly supersededAt?: Date;
}

const relationRow = ({ at, object, subject, ...rest }: SeedRelationOptions) => ({
  ...rest,
  organizationId: REINTERSECT_ORG_ID,
  subjectName: subject,
  subjectNormalized: normalizeEntityName(subject),
  objectName: object,
  objectNormalized: normalizeEntityName(object),
  createdAt: at,
});

const seedVantage = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.agentMemory.createMany({
    data: MEMORIES.map(({ at, id, row }) => ({
      ...row,
      id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "knowledge" as const,
      text: id,
      contentHash: id,
      extractionVersion: "test",
      createdAt: at,
      updatedAt: at,
    })),
  });
  yield* db.agentMemoryEntity.createMany({
    data: MEMORIES.flatMap(({ at, entities, id, row }) =>
      entities.map(({ memberId, name, type }) => ({
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: row.scopeKey,
        memoryId: id,
        name,
        normalizedName: normalizeEntityName(name),
        type,
        memberId: memberId ?? null,
        createdAt: at,
      })),
    ),
  });
  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: AUTHORED_ID,
      sourceKind: "manual",
      sourceKey: "manual:graph-test",
      authorMemberId: BRUNO_MEMBER_ID,
      observedAt: APRIL,
    },
    select: { id: true },
  });
  yield* db.agentMemoryEntityAlias.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: WORKSPACE_KEY,
        alias: "ZR",
        aliasNormalized: "zr",
        canonicalName: "Zero",
        canonicalNormalized: "zero",
        source: "extraction",
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        scopeKey: FABIA_SCOPE_KEY,
        alias: "Meilisearch",
        aliasNormalized: "meilisearch",
        canonicalName: "Fabia Secret",
        canonicalNormalized: "fabia secret",
        source: "manual",
      },
    ],
  });
  yield* db.agentMemoryRelation.createMany({
    data: [
      {
        memoryId: AUTHORED_ID,
        scopeKey: WORKSPACE_KEY,
        at: APRIL,
        subject: "Reintersect",
        relation: "uses",
        object: "Zero",
      },
      {
        memoryId: AUTHORED_ID,
        scopeKey: WORKSPACE_KEY,
        at: EARLY,
        subject: "Reintersect",
        relation: "deployed_with",
        object: "Zero",
        supersededAt: MAY,
      },
      {
        memoryId: PLAIN_ID,
        scopeKey: WORKSPACE_KEY,
        at: JUNE,
        subject: "Meilisearch",
        relation: "indexes",
        object: "ZR",
      },
      {
        memoryId: FABIA_PERSONAL_ID,
        scopeKey: FABIA_SCOPE_KEY,
        at: EARLY,
        subject: "Fabia Secret",
        relation: "mentions",
        object: "Zero",
      },
      {
        memoryId: EXPIRED_ID,
        scopeKey: WORKSPACE_KEY,
        at: EARLY,
        subject: "Zero",
        relation: "indexes",
        object: "Meilisearch",
      },
    ].map(relationRow),
  });
  yield* TestClock.setTime(NOW_MILLIS);
});

const testLayer = createAllDbsLayer({ seed: true });

const serviceLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(Layer.merge(testLayer, MeilisearchTestLayer)),
);

describe("readableGraph", () => {
  it.effect(
    "draws only the names in memories the member may read right now",
    () =>
      Effect.gen(function* () {
        const memory = yield* AgentMemory;

        yield* seedVantage;

        const bruno = yield* memory.graph.readable({ subject: BRUNO });
        const fabia = yield* memory.graph.readable({ subject: FABIA });
        const fabiaKeys = fabia.nodes.map(({ key }) => key);

        expect(bruno.nodes.map(({ key }) => key)).toStrictEqual([
          BRUNO_NODE,
          "name:design system",
          "name:launch retro",
          "name:lisbon",
          "name:meilisearch",
          "name:open repo",
          "name:reintersect",
          "name:zero",
        ]);
        expect(fabiaKeys).toContain("name:fabia secret");
        expect(fabiaKeys).toContain("name:fabia circle plan");
        expect(fabiaKeys).not.toContain("name:lisbon");
        expect(fabiaKeys).not.toContain("name:launch retro");
      }).pipe(Effect.provide(serviceLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "marks what the member touched or shares through a circle and merges aliases and member names",
    () =>
      Effect.gen(function* () {
        yield* seedVantage;

        const { nodes } = yield* readableGraph({ subject: BRUNO });

        expect(nodes).toStrictEqual([
          {
            key: BRUNO_NODE,
            name: "Bruno St John",
            type: "person",
            memberId: BRUNO_MEMBER_ID,
            mentions: 2,
            firstSeenAt: APRIL,
            touched: true,
            inCircle: false,
          },
          {
            key: "name:design system",
            name: "Design System",
            type: "project",
            memberId: null,
            mentions: 1,
            firstSeenAt: MAY,
            touched: true,
            inCircle: false,
          },
          {
            key: "name:launch retro",
            name: "Launch Retro",
            type: "project",
            memberId: null,
            mentions: 1,
            firstSeenAt: MID_MARCH,
            touched: false,
            inCircle: true,
          },
          {
            key: "name:lisbon",
            name: "Lisbon",
            type: "place",
            memberId: null,
            mentions: 1,
            firstSeenAt: MARCH,
            touched: true,
            inCircle: false,
          },
          {
            key: "name:meilisearch",
            name: "Meilisearch",
            type: "system",
            memberId: null,
            mentions: 1,
            firstSeenAt: JUNE,
            touched: false,
            inCircle: false,
          },
          {
            key: "name:open repo",
            name: "Open Repo",
            type: "repository",
            memberId: null,
            mentions: 1,
            firstSeenAt: JULY,
            touched: false,
            inCircle: false,
          },
          {
            key: "name:reintersect",
            name: "Reintersect",
            type: "organisation",
            memberId: null,
            mentions: 2,
            firstSeenAt: MID_MARCH,
            touched: true,
            inCircle: true,
          },
          {
            key: "name:zero",
            name: "Zero",
            type: "system",
            memberId: null,
            mentions: 2,
            firstSeenAt: APRIL,
            touched: true,
            inCircle: false,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links names through current readable relations and shared memories",
    () =>
      Effect.gen(function* () {
        yield* seedVantage;

        const { coMentions, edges } = yield* readableGraph({ subject: BRUNO });

        expect(edges).toStrictEqual([
          {
            source: "name:meilisearch",
            target: "name:zero",
            relation: "indexes",
            count: 1,
            firstSeenAt: JUNE,
          },
          {
            source: "name:reintersect",
            target: "name:zero",
            relation: "uses",
            count: 1,
            firstSeenAt: APRIL,
          },
        ]);
        expect(coMentions).toStrictEqual([
          { left: BRUNO_NODE, right: "name:meilisearch", count: 1 },
          { left: BRUNO_NODE, right: "name:reintersect", count: 1 },
          { left: BRUNO_NODE, right: "name:zero", count: 2 },
          { left: "name:launch retro", right: "name:reintersect", count: 1 },
          { left: "name:meilisearch", right: "name:zero", count: 1 },
          { left: "name:reintersect", right: "name:zero", count: 1 },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
