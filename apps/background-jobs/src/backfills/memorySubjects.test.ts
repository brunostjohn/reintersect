import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { normalizeEntityName } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Schema } from "effect";
import { backfillMemorySubjects, planMemorySubjects } from "#backfills/memorySubjects";

const ORGANIZATION_ID = "organization-1";

const CIRCLE_SCOPE_KEY = "circle:team-1";

interface PersonEntity {
  readonly name: string;
  readonly memberId: string | null;
}

interface MemoryStubRow {
  readonly id: string;
  readonly scopeKey?: string;
  readonly entities: ReadonlyArray<PersonEntity>;
}

const memoryRow = ({ id, scopeKey = CIRCLE_SCOPE_KEY, entities }: MemoryStubRow) => ({
  id,
  organizationId: ORGANIZATION_ID,
  scopeKey,
  repositoryFullName: null,
  entities: entities.map(({ name, memberId }) => ({
    name,
    normalizedName: normalizeEntityName(name),
    memberId,
  })),
});

const MEMBERS = [
  { id: "member-fabia", user: { name: "Fabia Moreno" } },
  { id: "member-twin-one", user: { name: "Sam Twin" } },
  { id: "member-twin-two", user: { name: "Sam Twin" } },
];

const MEMORIES = [
  memoryRow({ id: "memory-subject", entities: [{ name: "Fabia Moreno", memberId: null }] }),
  memoryRow({ id: "memory-stranger", entities: [{ name: "Ines Rocha", memberId: null }] }),
  memoryRow({ id: "memory-impersonal", entities: [] }),
  memoryRow({
    id: "memory-two-people",
    entities: [
      { name: "Fabia Moreno", memberId: "member-fabia" },
      { name: "Sam Twin", memberId: null },
    ],
  }),
  memoryRow({ id: "memory-twin", entities: [{ name: "Sam Twin", memberId: null }] }),
];

interface UpdateCall {
  readonly ids: ReadonlyArray<string>;
  readonly aboutMemberId: string;
}

interface StubCalls {
  readonly updates: Array<UpdateCall>;
  readonly revisions: Array<Prisma.Sql>;
}

const stubLayer = (calls: StubCalls) =>
  Layer.succeed(PrismaService, {
    organization: {
      findFirst: () => Effect.succeed({ id: ORGANIZATION_ID, name: "Reintersect" }),
    },
    member: { findMany: () => Effect.succeed(MEMBERS) },
    agentMemory: {
      findMany: () => Effect.succeed(MEMORIES),
      updateMany: ({
        where,
        data,
      }: {
        where: { id: { in: ReadonlyArray<string> } };
        data: { aboutMemberId: string };
      }) =>
        Effect.sync(() => {
          calls.updates.push({ ids: where.id.in, aboutMemberId: data.aboutMemberId });

          return { count: where.id.in.length };
        }),
    },
    $executeRaw: (query: Prisma.Sql) =>
      Effect.sync(() => {
        calls.revisions.push(query);

        return 1;
      }),
  } as never);

const noCalls = (): StubCalls => ({ updates: [], revisions: [] });

describe("planMemorySubjects", () => {
  it.effect("keeps the rows that name exactly one member and leaves the rest alone", () =>
    Effect.gen(function* () {
      const plan = yield* planMemorySubjects(ORGANIZATION_ID);

      expect(plan.scanned).toBe(5);
      expect(plan.candidates).toStrictEqual([
        {
          memoryId: "memory-subject",
          memberId: "member-fabia",
          name: "Fabia Moreno",
          scope: { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team-1" },
        },
      ]);
      expect(plan.noPerson).toBe(2);
      expect(plan.ambiguous).toBe(2);
    }).pipe(Effect.provide(stubLayer(noCalls()))),
  );
});

describe("backfillMemorySubjects", () => {
  it.effect("writes nothing on a dry run", () =>
    Effect.gen(function* () {
      const calls = noCalls();

      const result = yield* backfillMemorySubjects({ apply: false, slug: "reintersect" }).pipe(
        Effect.provide(stubLayer(calls)),
      );

      expect(result).toStrictEqual({
        updated: 0,
        candidates: 1,
        noPerson: 2,
        ambiguous: 2,
        scanned: 5,
      });
      expect(calls.updates).toStrictEqual([]);
      expect(calls.revisions).toStrictEqual([]);
    }),
  );

  it.effect("writes the subject and bumps the scope revision once under --apply", () =>
    Effect.gen(function* () {
      const calls = noCalls();

      const result = yield* backfillMemorySubjects({ apply: true, slug: "reintersect" }).pipe(
        Effect.provide(stubLayer(calls)),
      );

      expect(result.updated).toBe(1);
      expect(calls.updates).toStrictEqual([
        { ids: ["memory-subject"], aboutMemberId: "member-fabia" },
      ]);
      expect(calls.revisions).toHaveLength(1);
      const [revision] = calls.revisions;

      expect(revision?.sql).toContain('INSERT INTO "AgentMemoryScopeProfile"');
      expect(revision?.values).toStrictEqual([expect.any(String)]);
      expect(yield* Schema.decodeUnknown(Schema.parseJson())(revision?.values[0])).toStrictEqual([
        expect.objectContaining({
          organizationId: ORGANIZATION_ID,
          scopeKind: "circle",
          scopeKey: CIRCLE_SCOPE_KEY,
          teamId: "team-1",
        }),
      ]);
    }),
  );
});
