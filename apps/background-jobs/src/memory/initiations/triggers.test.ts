import type { ConsolidationCandidateGroup } from "#memory/consolidation/types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Effect, Layer } from "effect";
import { initiationCandidates, recordConflictInitiations } from "#memory/initiations/triggers";

const ORGANIZATION_ID = "organization-initiations";

const WEEKDAY_MORNING = new Date("2026-09-17T15:00:00.000Z");

const SATURDAY_MORNING = new Date("2026-09-19T15:00:00.000Z");

const NIGHTLY_PASS = new Date("2026-09-17T05:45:00.000Z");

interface CandidateFixtureOptions {
  readonly commitments?: ReadonlyArray<Record<string, unknown>>;
  readonly expiring?: ReadonlyArray<Record<string, unknown>>;
  readonly importedOnly?: ReadonlyArray<string>;
  readonly members?: ReadonlyArray<Record<string, unknown>>;
}

const created: Array<ReadonlyArray<Record<string, unknown>>> = [];

const prismaFixture = ({
  commitments = [],
  expiring = [],
  importedOnly = [],
  members = [],
}: CandidateFixtureOptions) =>
  Layer.succeed(PrismaService, {
    $queryRaw: () => Effect.succeed(importedOnly.map((memoryId) => ({ memoryId }))),
    agentMemory: {
      findMany: (request: { readonly where: { readonly kind?: string } }) =>
        Effect.succeed(request.where.kind === "commitment" ? commitments : expiring),
    },
    member: {
      findMany: ({ where }: { readonly where: { readonly agentInitiationsEnabled?: boolean } }) =>
        Effect.succeed(
          where.agentInitiationsEnabled === true
            ? members.filter(({ agentInitiationsEnabled }) => agentInitiationsEnabled !== false)
            : members,
        ),
    },
    memberAgentInitiation: {
      createMany: ({ data }: { readonly data: ReadonlyArray<Record<string, unknown>> }) =>
        Effect.sync(() => {
          created.push(data);

          return { count: data.length };
        }),
    },
  } as never);

const fixture = (options: CandidateFixtureOptions) =>
  Layer.mergeAll(prismaFixture(options), Layer.succeed(PosthogService, {} as never));

const PACIFIC = { id: "member-pacific", timeZone: "America/Los_Angeles" };

const WARSAW = { id: "member-warsaw", timeZone: "Europe/Warsaw" };

const MEMBERS = [PACIFIC, WARSAW];

describe("initiationCandidates", () => {
  it.effect("prefers a commitment due in the member's local day", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: [PACIFIC],
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([
        {
          dayLocal: "2026-09-17",
          memberId: "member-pacific",
          memoryIds: ["commitment-today"],
          trigger: "commitment_due",
        },
      ]);
    }).pipe(
      Effect.provide(
        fixture({
          commitments: [
            {
              aboutMemberId: null,
              dueAt: new Date("2026-09-17T23:00:00.000Z"),
              id: "commitment-today",
              memberId: "member-pacific",
            },
          ],
          expiring: [{ id: "fact-expiring", memberId: "member-pacific" }],
        }),
      ),
    ),
  );

  it.effect("never reads a commitment already kept as due", () => {
    const wheres: Array<Record<string, unknown>> = [];

    return Effect.gen(function* () {
      yield* initiationCandidates({
        members: [PACIFIC],
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(wheres.find(({ kind }) => kind === "commitment")).toMatchObject({ keptAt: null });
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, {
            agentMemory: {
              findMany: (request: { readonly where: Record<string, unknown> }) =>
                Effect.sync(() => {
                  wheres.push(request.where);

                  return [];
                }),
            },
          } as never),
          Layer.succeed(PosthogService, {} as never),
        ),
      ),
    );
  });

  it.effect("counts a shared commitment about the member as due today", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: [PACIFIC],
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([
        {
          dayLocal: "2026-09-17",
          memberId: "member-pacific",
          memoryIds: ["commitment-shared"],
          trigger: "commitment_due",
        },
      ]);
    }).pipe(
      Effect.provide(
        fixture({
          commitments: [
            {
              aboutMemberId: "member-pacific",
              dueAt: new Date("2026-09-17T23:00:00.000Z"),
              id: "commitment-shared",
              memberId: null,
            },
          ],
          expiring: [{ id: "fact-expiring", memberId: "member-pacific" }],
        }),
      ),
    ),
  );

  it.effect("falls back to an expiring core fact when nothing is due today", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: [PACIFIC],
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([
        {
          dayLocal: "2026-09-17",
          memberId: "member-pacific",
          memoryIds: ["fact-expiring"],
          trigger: "core_fact_expiring",
        },
      ]);
    }).pipe(
      Effect.provide(
        fixture({
          commitments: [
            {
              aboutMemberId: null,
              dueAt: new Date("2026-09-19T12:00:00.000Z"),
              id: "commitment-later",
              memberId: "member-pacific",
            },
          ],
          expiring: [{ id: "fact-expiring", memberId: "member-pacific" }],
        }),
      ),
    ),
  );

  it.effect("leaves a member alone on their local weekend", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: [PACIFIC],
        now: SATURDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([]);
    }).pipe(
      Effect.provide(fixture({ expiring: [{ id: "fact-pacific", memberId: "member-pacific" }] })),
    ),
  );

  it.effect("reads the local day of every member it is given", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: MEMBERS,
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([
        {
          dayLocal: "2026-09-17",
          memberId: "member-pacific",
          memoryIds: ["fact-pacific"],
          trigger: "core_fact_expiring",
        },
        {
          dayLocal: "2026-09-17",
          memberId: "member-warsaw",
          memoryIds: ["fact-warsaw"],
          trigger: "core_fact_expiring",
        },
      ]);
    }).pipe(
      Effect.provide(
        fixture({
          expiring: [
            { id: "fact-pacific", memberId: "member-pacific" },
            { id: "fact-warsaw", memberId: "member-warsaw" },
          ],
        }),
      ),
    ),
  );

  it.effect("reads no memories when no member is due", () =>
    Effect.gen(function* () {
      const candidates = yield* initiationCandidates({
        members: [],
        now: WEEKDAY_MORNING,
        organizationId: ORGANIZATION_ID,
      });

      expect(candidates).toStrictEqual([]);
    }).pipe(
      Effect.provide(fixture({ expiring: [{ id: "fact-pacific", memberId: "member-pacific" }] })),
    ),
  );
});

const conflictGroup = (scopeKind: "circle" | "member"): ConsolidationCandidateGroup => ({
  groupId: "g0",
  scope:
    scopeKind === "circle"
      ? { kind: "circle", organizationId: ORGANIZATION_ID, teamId: "team-1" }
      : { kind: "member", organizationId: ORGANIZATION_ID, memberId: "member-pacific" },
  memories: [
    {
      aboutMemberId: "member-warsaw",
      createdAt: new Date("2026-09-12T09:00:00.000Z"),
      id: "memory-newer",
      kind: "knowledge",
      salience: "useful",
      text: "Devin owns onboarding.",
      validUntil: null,
    },
    {
      aboutMemberId: "member-pacific",
      createdAt: new Date("2026-08-02T09:00:00.000Z"),
      id: "memory-older",
      kind: "knowledge",
      salience: "useful",
      text: "Mara owns onboarding.",
      validUntil: null,
    },
  ],
});

describe("recordConflictInitiations", () => {
  it.effect("files one pending row per subject for their own next morning", () =>
    Effect.gen(function* () {
      created.length = 0;

      yield* recordConflictInitiations({
        groups: [conflictGroup("circle")],
        now: NIGHTLY_PASS,
        organizationId: ORGANIZATION_ID,
      });

      expect(created).toStrictEqual([
        [
          {
            organizationId: ORGANIZATION_ID,
            memberId: "member-pacific",
            dayLocal: "2026-09-17",
            trigger: "work_fact_conflict",
            status: "pending",
            memoryIds: ["memory-older", "memory-newer"],
          },
          {
            organizationId: ORGANIZATION_ID,
            memberId: "member-warsaw",
            dayLocal: "2026-09-17",
            trigger: "work_fact_conflict",
            status: "pending",
            memoryIds: ["memory-older", "memory-newer"],
          },
        ],
      ]);
    }).pipe(Effect.provide(fixture({ members: MEMBERS }))),
  );

  it.effect("leaves out a subject who turned initiations off", () =>
    Effect.gen(function* () {
      created.length = 0;

      yield* recordConflictInitiations({
        groups: [conflictGroup("circle")],
        now: NIGHTLY_PASS,
        organizationId: ORGANIZATION_ID,
      });

      expect(created).toStrictEqual([
        [
          {
            organizationId: ORGANIZATION_ID,
            memberId: "member-pacific",
            dayLocal: "2026-09-17",
            trigger: "work_fact_conflict",
            status: "pending",
            memoryIds: ["memory-older", "memory-newer"],
          },
        ],
      ]);
    }).pipe(
      Effect.provide(
        fixture({ members: [MEMBERS[0], { ...MEMBERS[1], agentInitiationsEnabled: false }] }),
      ),
    ),
  );

  it.effect("ignores a conflict inside one member's own scope", () =>
    Effect.gen(function* () {
      created.length = 0;

      yield* recordConflictInitiations({
        groups: [conflictGroup("member")],
        now: NIGHTLY_PASS,
        organizationId: ORGANIZATION_ID,
      });

      expect(created).toStrictEqual([]);
    }).pipe(Effect.provide(fixture({ members: MEMBERS }))),
  );

  it.effect("stays quiet about a conflict that only imported history holds", () =>
    Effect.gen(function* () {
      created.length = 0;

      yield* recordConflictInitiations({
        groups: [conflictGroup("circle")],
        now: NIGHTLY_PASS,
        organizationId: ORGANIZATION_ID,
      });

      expect(created).toStrictEqual([]);
    }).pipe(
      Effect.provide(fixture({ importedOnly: ["memory-older", "memory-newer"], members: MEMBERS })),
    ),
  );

  it.effect("still files a conflict when one side of it was said live", () =>
    Effect.gen(function* () {
      created.length = 0;

      yield* recordConflictInitiations({
        groups: [conflictGroup("circle")],
        now: NIGHTLY_PASS,
        organizationId: ORGANIZATION_ID,
      });

      expect(created.flat().map(({ memberId, memoryIds }) => ({ memberId, memoryIds }))).toEqual([
        { memberId: "member-pacific", memoryIds: ["memory-older", "memory-newer"] },
        { memberId: "member-warsaw", memoryIds: ["memory-older", "memory-newer"] },
      ]);
    }).pipe(Effect.provide(fixture({ importedOnly: ["memory-older"], members: MEMBERS }))),
  );
});
