import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { teamMemberReadState } from "@reintersect/database/turnState";
import { RedisError, RedisGenericCause } from "@reintersect/effect/errors";
import { meilisearchTokenKey, RedisClientService } from "@reintersect/effect/services";
import {
  MeilisearchTest,
  MeilisearchTestLayer,
  PosthogTest,
  RedisTestLayer,
  runRedisCommand,
  S3TestLayer,
} from "@reintersect/effect/test";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Context, Effect, Exit, Layer, Option, Ref } from "effect";
import { CREATE_CIRCLES_CHUNK, runChatImportCreateCircles } from "#chatImport/createCircles";
import {
  circleSlugCandidates,
  collidingSlugCandidates,
  planCircles,
} from "#chatImport/createCirclesSlugs";
import { ChatImportSchedulingRecorder, ChatImportSchedulingTest } from "#chatImport/scheduling";
import { MarketingScheduling } from "#services/marketingScheduling";

const IMPORT_ID = "chat-import-create-circles";

const CONFIRMED_AT = new Date("2026-09-20T00:00:00.000Z");

const CIRCLES_RESTART_KEY = `circles-${CONFIRMED_AT.getTime()}`;

const CHUNK_STATEMENTS = [
  "begin",
  "queryRaw",
  "team.count",
  "team.createMany",
  "teamHead.createMany",
  "teamMember.createMany",
  "executeRaw",
  "executeRaw",
  "executeRaw",
  "commit",
];

class Activations extends Context.Tag("test/Activations")<
  Activations,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const marketingLayer = Layer.unwrapEffect(
  Effect.gen(function* () {
    const activations = yield* Ref.make<ReadonlyArray<string>>([]);

    return Layer.merge(
      Layer.succeed(Activations, activations),
      Layer.succeed(MarketingScheduling, {
        scheduleActivation: (milestone, userId) =>
          Ref.update(activations, Array.append(`${milestone}:${userId}`)),
      }),
    );
  }),
);

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  ChatImportSchedulingTest,
  MeilisearchTestLayer,
  RedisTestLayer,
  S3TestLayer,
  marketingLayer,
);

const cacheSearchTokens = (memberIds: ReadonlyArray<string>) =>
  runRedisCommand((redis) =>
    redis.mset(...Array.flatMap(memberIds, (memberId) => [meilisearchTokenKey(memberId), "token"])),
  );

const cachedSearchTokenOwners = (memberIds: ReadonlyArray<string>) =>
  Effect.filter(memberIds, (memberId) =>
    runRedisCommand((redis) => redis.exists(meilisearchTokenKey(memberId))).pipe(
      Effect.map((count) => count === 1),
    ),
  );

const recordStatements = (db: PrismaService, log: Ref.Ref<ReadonlyArray<string>>) => {
  const record = (entry: string) => Ref.update(log, Array.append(entry));
  const recorded =
    <Args extends ReadonlyArray<unknown>, A, E, R>(
      entry: string,
      run: (...args: Args) => Effect.Effect<A, E, R>,
    ) =>
    (...args: Args) =>
      record(entry).pipe(Effect.zipRight(run(...args)));

  return {
    ...db,
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>, options?: { timeout?: number }) =>
      record("begin").pipe(
        Effect.zipRight(db.$transaction(effect, options)),
        Effect.tap(() => record("commit")),
      ),
    $executeRaw: recorded("executeRaw", db.$executeRaw),
    $queryRaw: recorded("queryRaw", db.$queryRaw),
    team: {
      ...db.team,
      count: recorded("team.count", db.team.count),
      createMany: recorded("team.createMany", db.team.createMany),
    },
    teamHead: {
      ...db.teamHead,
      createMany: recorded("teamHead.createMany", db.teamHead.createMany),
    },
    teamMember: {
      ...db.teamMember,
      createMany: recorded("teamMember.createMany", db.teamMember.createMany),
    },
  } as unknown as PrismaService;
};

const withPrisma = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  override: (db: PrismaService) => PrismaService,
) =>
  Effect.flatMap(PrismaService, (db) =>
    effect.pipe(Effect.provideService(PrismaService, override(db))),
  );

const runRecorded = Effect.gen(function* () {
  const log = yield* Ref.make<ReadonlyArray<string>>([]);

  yield* withPrisma(runChatImportCreateCircles(IMPORT_ID), (db) => recordStatements(db, log));

  return yield* Ref.get(log);
});

interface SeedGroup {
  readonly createSlug: string | null;
  readonly createVisibility: "public" | "private" | null;
  readonly teamId: string | null;
  readonly widenedChannelIds?: ReadonlyArray<string>;
}

const createGroup = (slug: string, visibility: "public" | "private"): SeedGroup => ({
  createSlug: slug,
  createVisibility: visibility,
  teamId: null,
});

interface SeedOptions {
  readonly groups: ReadonlyArray<SeedGroup>;
  readonly optionsConfirmed: boolean;
}

const seedImport = Effect.fn("test.seedCreateCircles")(function* ({
  groups,
  optionsConfirmed,
}: SeedOptions) {
  const db = yield* PrismaService;

  yield* db.chatImport.create({
    data: {
      id: IMPORT_ID,
      organizationId: REINTERSECT_ORG_ID,
      activeOrganizationId: REINTERSECT_ORG_ID,
      createdByMemberId: BRUNO_MEMBER_ID,
      circlesConfirmedByMemberId: AUSTIN_MEMBER_ID,
      provider: "slack",
      source: "export",
      circlesConfirmedAt: CONFIRMED_AT,
      circlesStatus: "queued",
      optionsConfirmedAt: optionsConfirmed ? CONFIRMED_AT : null,
      groups: {
        createMany: {
          data: Array.map(groups, ({ widenedChannelIds = [], ...group }, position) => ({
            ...group,
            widenedChannelIds: [...widenedChannelIds],
            id: `group-${String(position).padStart(3, "0")}`,
            name: `Circle ${position}`,
            emoji: "🧭",
            position,
            confirmed: true,
          })),
        },
      },
      exportParts: {
        createMany: {
          data: Array.map(["inspected", "inspected", "uploaded"] as const, (status, index) => ({
            id: `part-${index}`,
            objectKey: `parts/${index}.zip`,
            fileName: `export-${index}.zip`,
            sizeBytes: 1,
            status,
            createdAt: new Date(Date.UTC(2026, 8, 20, index)),
          })),
        },
      },
    },
  });
});

const loadGroups = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.chatImportGroup.findMany({
    where: { importId: IMPORT_ID },
    orderBy: { position: "asc" },
    include: {
      team: {
        include: {
          head: true,
          teamMembers: { orderBy: { memberId: "asc" }, include: { readState: true } },
        },
      },
    },
  });
});

const indexedCircleIds = Effect.flatMap(
  MeilisearchTest,
  (meilisearch) => meilisearch.getCircles,
).pipe(Effect.map(({ added }) => new Set(Array.map(added, ({ id }) => id))));

const createdEvents = Effect.flatMap(PosthogTest, (posthog) => posthog.getCapturedEvents).pipe(
  Effect.map(Array.filter(({ event }) => event === "import_circles_created")),
);

const circleCreatedEvents = Effect.flatMap(
  PosthogTest,
  (posthog) => posthog.getCapturedEvents,
).pipe(Effect.map(Array.filter(({ event }) => event === "circle_created")));

describe("planCircles", () => {
  it("suffixes taken slugs the way freeCircleSlug does and keeps the import's own slugs apart", () => {
    const planned = planCircles({
      circles: Array.map(["launch", "launch", "ops"], (requestedSlug, index) => ({
        groupId: `group-${index}`,
        name: requestedSlug,
        emoji: "🧭",
        requestedSlug,
        kind: null,
        visibility: "public" as const,
        memberSourceIds: [],
        joinedSourceIds: [],
      })),
      takenSlugs: ["launch", "launch-2"],
    });

    expect(Array.map(planned, ({ slug }) => slug)).toEqual(["launch-3", "launch-4", "ops"]);
    expect(new Set(Array.map(planned, ({ teamId }) => teamId)).size).toBe(3);
  });

  it.each([false, true])(
    "checks the group-id fallback before using it (taken: %s)",
    (fallbackTaken) => {
      const circles = [
        {
          groupId: "group-busy",
          name: "Busy",
          emoji: "🧭",
          requestedSlug: "busy",
          kind: null,
          visibility: "private" as const,
          memberSourceIds: [],
          joinedSourceIds: [],
        },
      ];
      const [planned] = planCircles({
        circles,
        takenSlugs: [
          ...circleSlugCandidates("busy"),
          ...(fallbackTaken ? ["busy-group-busy"] : []),
        ],
      });

      if (fallbackTaken) {
        expect(planned?.slug).toMatch(/^busy-[a-z0-9]{24}$/);
        expect(planned?.slug).not.toBe("busy-group-busy");
      } else {
        expect(planned?.slug).toBe("busy-group-busy");
      }

      expect(collidingSlugCandidates(circles)).toContain("busy-group-busy");
    },
  );

  it("never plans the reserved all slug, even when nothing else holds it", () => {
    const planned = planCircles({
      circles: Array.map(["all", "All"], (requestedSlug, index) => ({
        groupId: `group-${index}`,
        name: requestedSlug,
        emoji: "🧭",
        requestedSlug,
        kind: null,
        visibility: "public" as const,
        memberSourceIds: [],
        joinedSourceIds: [],
      })),
      takenSlugs: [],
    });

    expect(Array.map(planned, ({ slug }) => slug)).toEqual(["all-2", "All-2"]);
    expect(circleSlugCandidates("all")).not.toContain("all");
  });
});

describe("runChatImportCreateCircles", () => {
  it.effect(
    "creates 200 circles in chunked transactions with a constant statement count",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const recorder = yield* ChatImportSchedulingRecorder;
        const activations = yield* Activations;

        yield* seedImport({
          groups: Array.makeBy(200, (index) =>
            createGroup(`imported-${index}`, index % 2 === 0 ? "public" : "private"),
          ),
          optionsConfirmed: false,
        });
        yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

        const activeMemberIds = yield* db.member
          .findMany({
            where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
            orderBy: { id: "asc" },
            select: { id: true },
          })
          .pipe(Effect.map(Array.map(({ id }) => id)));
        const log = yield* runRecorded;
        const groups = yield* loadGroups;
        const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

        expect(Array.chunksOf(log, CHUNK_STATEMENTS.length)).toEqual(
          Array.replicate(CHUNK_STATEMENTS, Math.ceil(200 / CREATE_CIRCLES_CHUNK)),
        );
        expect(imported.circlesStatus).toBe("completed");

        for (const [index, { team }] of groups.entries()) {
          const owner = team?.teamMembers.find(({ role }) => role === "owner");

          expect(team).toMatchObject({
            slug: `imported-${index}`,
            name: `Circle ${index}`,
            emoji: "🧭",
            orgId: REINTERSECT_ORG_ID,
            visibility: index % 2 === 0 ? "public" : "private",
          });
          expect(team?.head).toMatchObject({
            postCount: 0,
            eventCount: 0,
            latestActivityId: null,
            latestStreamEntryId: null,
            createdAt: team?.createdAt,
          });
          expect(owner).toMatchObject({
            memberId: AUSTIN_MEMBER_ID,
            disabled: false,
            notificationMode: "all",
          });
          expect(Array.map(team?.teamMembers ?? [], ({ memberId }) => memberId)).toEqual(
            index % 2 === 0 ? activeMemberIds : [AUSTIN_MEMBER_ID],
          );
        }

        const publicTeam = groups[0]?.team;
        const provisioned = publicTeam?.teamMembers.filter(({ role }) => role === "member");

        expect(provisioned).toHaveLength(activeMemberIds.length - 1);
        expect(provisioned?.[0]).toMatchObject({
          id: `${publicTeam?.id}_${provisioned?.[0]?.memberId}`,
          disabled: false,
          notificationMode: "all",
        });
        expect(
          Option.map(Option.fromNullable(provisioned?.[0]), teamMemberReadState),
        ).toStrictEqual(Option.some({ chatReadEntryId: null, lastSeenActivityId: null }));
        expect(yield* indexedCircleIds).toEqual(
          new Set(Array.filterMap(groups, ({ teamId }) => Option.fromNullable(teamId))),
        );
        expect(
          new Set(Array.map(yield* posthog.getGroupIdentifies, ({ groupKey }) => groupKey)).size,
        ).toBe(200);

        const circleCreated = yield* circleCreatedEvents;

        expect(circleCreated).toHaveLength(200);
        expect(
          new Set(Array.map(circleCreated, ({ properties }) => properties?.target_circle_id)),
        ).toEqual(new Set(Array.filterMap(groups, ({ teamId }) => Option.fromNullable(teamId))));
        expect(
          Array.findFirst(
            circleCreated,
            ({ properties }) => properties?.target_circle_id === groups[0]?.teamId,
          ),
        ).toEqual(
          Option.some(
            expect.objectContaining({
              distinctId: AUSTIN_USER_ID,
              properties: expect.objectContaining({
                circle_visibility: "public",
                source: "chat_import",
                provider: "slack",
                $set_once: { first_circle_created_at: expect.anything() },
              }),
            }),
          ),
        );
        expect(Array.map(yield* createdEvents, ({ properties }) => properties)).toMatchObject([
          {
            import_id: IMPORT_ID,
            provider: "slack",
            circles: 200,
            public_circles: 100,
            private_circles: 100,
          },
        ]);
        expect(yield* Ref.get(activations)).toEqual([`createdCircle:${AUSTIN_USER_ID}`]);
        expect(yield* Ref.get(recorder)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 120_000 },
  );

  it.effect("resolves slug collisions against the workspace and the import itself", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* db.team.createMany({
        data: Array.map(["launch", "launch-2"], (slug) => ({
          name: slug,
          slug,
          emoji: "🚀",
          orgId: REINTERSECT_ORG_ID,
        })),
      });
      yield* seedImport({
        groups: [
          createGroup("all-hands", "public"),
          createGroup("all-hands", "private"),
          createGroup("launch", "public"),
        ],
        optionsConfirmed: false,
      });
      yield* runChatImportCreateCircles(IMPORT_ID);

      const groups = yield* loadGroups;

      expect(Array.map(groups, ({ team }) => team?.slug)).toEqual([
        "all-hands-2",
        "all-hands-3",
        "launch-3",
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.live("rolls back a partial chunk and replans after a database uniqueness conflict", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const raced = yield* Ref.make(false);

      yield* seedImport({
        groups: [createGroup("fresh", "private"), createGroup("race", "private")],
        optionsConfirmed: false,
      });
      yield* withPrisma(
        runChatImportCreateCircles(IMPORT_ID),
        (base) =>
          ({
            ...base,
            team: {
              ...base.team,
              count: () => Effect.succeed(0),
              findMany: (args: Parameters<typeof base.team.findMany>[0]) =>
                base.team.findMany(args).pipe(
                  Effect.tap(() =>
                    base.team
                      .create({
                        data: {
                          name: "Race",
                          slug: "race",
                          emoji: "🏁",
                          orgId: REINTERSECT_ORG_ID,
                        },
                      })
                      .pipe(
                        Effect.whenEffect(
                          Ref.getAndSet(raced, true).pipe(Effect.map((done) => !done)),
                        ),
                      ),
                  ),
                ),
            },
          }) as unknown as PrismaService,
      );

      const groups = yield* loadGroups;
      const racers = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID, slug: "race" } });
      const fresh = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID, slug: "fresh" } });

      expect(Array.map(groups, ({ team }) => team?.slug)).toEqual(["fresh", "race-2"]);
      expect(racers).toBe(1);
      expect(fresh).toBe(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a re-run as a no-op once the circles are created", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const meilisearch = yield* MeilisearchTest;
      const activations = yield* Activations;

      yield* seedImport({
        groups: [createGroup("one", "public"), createGroup("two", "private")],
        optionsConfirmed: false,
      });
      yield* runChatImportCreateCircles(IMPORT_ID);

      const teamsBefore = yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } });
      const orgMemberships = db.teamMember.count({
        where: { team: { orgId: REINTERSECT_ORG_ID } },
      });
      const membershipsBefore = yield* orgMemberships;
      const addedBefore = (yield* meilisearch.getCircles).added.length;
      const rerunLog = yield* runRecorded;

      expect(rerunLog).toEqual([]);
      expect(yield* db.team.count({ where: { orgId: REINTERSECT_ORG_ID } })).toBe(teamsBefore);
      expect(yield* orgMemberships).toBe(membershipsBefore);
      expect(yield* createdEvents).toHaveLength(1);
      expect(yield* circleCreatedEvents).toHaveLength(2);
      expect((yield* meilisearch.getCircles).added).toHaveLength(addedBefore);
      expect(yield* Ref.get(activations)).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes after a run that stopped between chunks", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const transactions = yield* Ref.make(0);
      const total = CREATE_CIRCLES_CHUNK + 5;

      yield* seedImport({
        groups: Array.makeBy(total, (index) => createGroup(`resume-${index}`, "public")),
        optionsConfirmed: false,
      });

      const crashed = yield* withPrisma(
        runChatImportCreateCircles(IMPORT_ID),
        (base) =>
          ({
            ...base,
            $transaction: <A, E, R>(
              effect: Effect.Effect<A, E, R>,
              options?: { timeout?: number },
            ) =>
              Ref.getAndUpdate(transactions, (count) => count + 1).pipe(
                Effect.flatMap((count) =>
                  count === 1 ? Effect.die("worker stopped") : base.$transaction(effect, options),
                ),
              ),
          }) as unknown as PrismaService,
      ).pipe(Effect.exit);
      const afterCrash = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const linkedAfterCrash = yield* db.chatImportGroup.count({
        where: { importId: IMPORT_ID, teamId: { not: null } },
      });

      expect(Exit.isFailure(crashed)).toBe(true);
      expect(afterCrash.circlesStatus).toBe("running");
      expect(linkedAfterCrash).toBe(CREATE_CIRCLES_CHUNK);

      yield* runChatImportCreateCircles(IMPORT_ID);

      const groups = yield* loadGroups;
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const created = yield* db.team.count({
        where: { orgId: REINTERSECT_ORG_ID, slug: { startsWith: "resume-" } },
      });
      const owners = yield* db.teamMember.count({
        where: {
          memberId: AUSTIN_MEMBER_ID,
          role: "owner",
          team: { slug: { startsWith: "resume-" } },
        },
      });

      expect(imported.circlesStatus).toBe("completed");
      expect(created).toBe(total);
      expect(owners).toBe(total);
      expect(new Set(Array.map(groups, ({ teamId }) => teamId)).size).toBe(total);
      expect(Array.map(yield* createdEvents, ({ properties }) => properties)).toMatchObject([
        { circles: total, public_circles: total, private_circles: 0 },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "completes without circles to create and schedules messages even when analytics fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;
        const meilisearch = yield* MeilisearchTest;
        const recorder = yield* ChatImportSchedulingRecorder;
        const activations = yield* Activations;

        yield* seedImport({
          groups: [{ createSlug: null, createVisibility: null, teamId: BRUNO_TEAM_ID }],
          optionsConfirmed: true,
        });
        yield* posthog.failCaptures;

        const log = yield* runRecorded;
        const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

        expect(log).toEqual([]);
        expect(imported.circlesStatus).toBe("completed");
        expect(yield* Ref.get(recorder)).toEqual([
          { job: "messages", partId: "part-0", restartKey: CIRCLES_RESTART_KEY },
          { job: "messages", partId: "part-1", restartKey: CIRCLES_RESTART_KEY },
        ]);
        expect(yield* Ref.get(activations)).toEqual([]);
        expect((yield* meilisearch.getCircles).added).toEqual([]);
        expect(
          Array.filter(
            yield* posthog.getCaptureAttempts,
            ({ event }) => event === "import_circles_created",
          ),
        ).toMatchObject([{ properties: { circles: 0, public_circles: 0, private_circles: 0 } }]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("touches the import with every committed chunk so the sweep sees progress", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const stale = new Date("2026-01-01T00:00:00.000Z");
      const transactions = yield* Ref.make(0);

      yield* seedImport({
        groups: Array.makeBy(CREATE_CIRCLES_CHUNK + 5, (index) =>
          createGroup(`beat-${index}`, "private"),
        ),
        optionsConfirmed: false,
      });

      const crashed = yield* withPrisma(
        runChatImportCreateCircles(IMPORT_ID),
        (base) =>
          ({
            ...base,
            $transaction: <A, E, R>(
              effect: Effect.Effect<A, E, R>,
              options?: { timeout?: number },
            ) =>
              Ref.getAndUpdate(transactions, (count) => count + 1).pipe(
                Effect.flatMap((count) =>
                  count === 0
                    ? base.chatImport
                        .update({ where: { id: IMPORT_ID }, data: { updatedAt: stale } })
                        .pipe(Effect.zipRight(base.$transaction(effect, options)))
                    : Effect.die("worker stopped"),
                ),
              ),
          }) as unknown as PrismaService,
      ).pipe(Effect.exit);
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(Exit.isFailure(crashed)).toBe(true);
      expect(imported.circlesStatus).toBe("running");
      expect(imported.updatedAt.getTime()).toBeGreaterThan(stale.getTime());
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("indexes the circles a crashed run committed but never synced", () =>
    Effect.gen(function* () {
      const meilisearch = yield* MeilisearchTest;

      const transactions = yield* Ref.make(0);

      yield* seedImport({
        groups: [createGroup("gap-public", "public"), createGroup("gap-private", "private")],
        optionsConfirmed: false,
      });

      const crashed = yield* withPrisma(
        runChatImportCreateCircles(IMPORT_ID),
        (base) =>
          ({
            ...base,
            $transaction: <A, E, R>(
              effect: Effect.Effect<A, E, R>,
              options?: { timeout?: number },
            ) =>
              base
                .$transaction(effect, options)
                .pipe(
                  Effect.zipLeft(Ref.update(transactions, (count) => count + 1)),
                  Effect.zipRight(Effect.die("worker stopped")),
                ),
          }) as unknown as PrismaService,
      ).pipe(Effect.exit);

      expect(Exit.isFailure(crashed)).toBe(true);
      expect(yield* Ref.get(transactions)).toBe(1);
      expect((yield* meilisearch.getCircles).added).toEqual([]);

      yield* cacheSearchTokens([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      const groups = yield* loadGroups;

      expect(yield* indexedCircleIds).toEqual(
        new Set(Array.filterMap(groups, ({ teamId }) => Option.fromNullable(teamId))),
      );
      expect((yield* meilisearch.getCircles).added).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "Circle 0",
            slug: "gap-public",
            description: null,
            orgId: REINTERSECT_ORG_ID,
          }),
        ]),
      );
      expect(yield* cachedSearchTokenOwners([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID])).toEqual([]);
      expect(yield* createdEvents).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("resumes the extras that waited for the circles under a key of their own", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const recorder = yield* ChatImportSchedulingRecorder;

      yield* seedImport({ groups: [createGroup("extras", "private")], optionsConfirmed: true });
      yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { extrasStatus: "queued" } });
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(Array.filter(yield* Ref.get(recorder), ({ job }) => job === "extras")).toEqual([
        { job: "extras", importId: IMPORT_ID, restartKey: CIRCLES_RESTART_KEY },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect.each(["idle", "running", "completed", "skipped"] as const)(
    "leaves %s extras alone when the circles complete",
    (extrasStatus) =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const recorder = yield* ChatImportSchedulingRecorder;

        yield* seedImport({ groups: [createGroup("extras", "private")], optionsConfirmed: true });
        yield* db.chatImport.update({ where: { id: IMPORT_ID }, data: { extrasStatus } });
        yield* runChatImportCreateCircles(IMPORT_ID);

        expect(Array.filter(yield* Ref.get(recorder), ({ job }) => job === "extras")).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves an import alone until its circles are confirmed", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ groups: [createGroup("later", "public")], optionsConfirmed: true });
      yield* db.chatImport.update({
        where: { id: IMPORT_ID },
        data: { circlesConfirmedAt: null, circlesStatus: "idle" },
      });

      const log = yield* runRecorded;
      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });

      expect(log).toEqual([]);
      expect(imported.circlesStatus).toBe("idle");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("evicts every active member's cached search token once a public circle commits", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({ groups: [createGroup("open", "public")], optionsConfirmed: false });
      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      const memberIds = yield* db.member
        .findMany({ where: { organizationId: REINTERSECT_ORG_ID }, select: { id: true } })
        .pipe(Effect.map(Array.map(({ id }) => id)));

      yield* cacheSearchTokens(memberIds);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* cachedSearchTokenOwners(memberIds)).toEqual([FABIA_MEMBER_ID]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("evicts only the owner's cached search token for private circles", () =>
    Effect.gen(function* () {
      const memberIds = [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID];

      yield* seedImport({ groups: [createGroup("closed", "private")], optionsConfirmed: false });
      yield* cacheSearchTokens(memberIds);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* cachedSearchTokenOwners(memberIds)).toEqual([BRUNO_MEMBER_ID]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("creates the circles when evicting cached search tokens fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const redis = yield* RedisClientService;

      yield* seedImport({ groups: [createGroup("open", "public")], optionsConfirmed: false });
      yield* runChatImportCreateCircles(IMPORT_ID).pipe(
        Effect.provideService(RedisClientService, {
          ...redis,
          unlink: () =>
            Effect.fail(
              new RedisError({ cause: new RedisGenericCause({ message: "Redis is unavailable" }) }),
            ),
        }),
      );

      const imported = yield* db.chatImport.findUniqueOrThrow({ where: { id: IMPORT_ID } });
      const [group] = yield* loadGroups;

      expect(imported.circlesStatus).toBe("completed");
      expect(group?.team?.slug).toBe("open");
    }).pipe(Effect.provide(testLayer)),
  );
});

interface SeedSource {
  readonly id: string;
  readonly groupId: string;
  readonly isPrivate: boolean;
  readonly members: ReadonlyArray<string>;
  readonly decision?: "keep" | "merge" | "fold" | "skip";
  readonly kind?: "text" | "privateThread";
}

const SOURCE_PEOPLE = [
  { sourceUserId: "U_BRUNO", matchedMemberId: BRUNO_MEMBER_ID },
  { sourceUserId: "U_FABIA", matchedMemberId: FABIA_MEMBER_ID },
  { sourceUserId: "U_GHOST", matchedMemberId: null },
] as const;

const seedSources = Effect.fn("test.seedCircleSources")(function* (
  sources: ReadonlyArray<SeedSource>,
) {
  const db = yield* PrismaService;

  yield* db.chatImportPerson.createMany({
    data: Array.map(SOURCE_PEOPLE, ({ sourceUserId, matchedMemberId }) => ({
      importId: IMPORT_ID,
      sourceUserId,
      displayName: sourceUserId,
      matchedMemberId,
    })),
  });
  yield* db.chatImportChannel.createMany({
    data: Array.map(sources, ({ id, groupId, isPrivate, members, decision, kind }) => ({
      id,
      importId: IMPORT_ID,
      sourceChannelId: `S_${id}`,
      name: id,
      groupId,
      isPrivate,
      memberSourceIds: [...members],
      decision: decision ?? "keep",
      kind: kind ?? "text",
    })),
  });
});

const circleOf = Effect.fn("test.circleOf")(function* (position: number) {
  const groups = yield* loadGroups;
  const team = groups[position]?.team;

  return {
    visibility: team?.visibility,
    memberIds: Array.map(team?.teamMembers ?? [], ({ memberId }) => memberId),
  };
});

describe("runChatImportCreateCircles privacy", () => {
  it.effect(
    "creates a circle with a private channel as private with only its members and the admin",
    () =>
      Effect.gen(function* () {
        yield* seedImport({ groups: [createGroup("secret", "public")], optionsConfirmed: false });
        yield* seedSources([
          {
            id: "leads",
            groupId: "group-000",
            isPrivate: true,
            members: ["U_BRUNO", "U_GHOST"],
          },
        ]);
        yield* runChatImportCreateCircles(IMPORT_ID);

        expect(yield* circleOf(0)).toStrictEqual({
          visibility: "private",
          memberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID].sort(),
        });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("joins a public circle's channel members and lets everyone else peek", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("launch", "public")], optionsConfirmed: false });
      yield* seedSources([
        { id: "launch", groupId: "group-000", isPrivate: false, members: ["U_BRUNO", "U_GHOST"] },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      const groups = yield* loadGroups;
      const members = groups[0]?.team?.teamMembers ?? [];
      const joined = (memberId: string) =>
        members.find((member) => member.memberId === memberId)?.joinedAt != null;

      expect(groups[0]?.team?.visibility).toBe("public");
      expect(joined(AUSTIN_MEMBER_ID)).toBe(true);
      expect(joined(BRUNO_MEMBER_ID)).toBe(true);
      expect(joined(FABIA_MEMBER_ID)).toBe(false);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps a circle public when the admin widened every private channel in it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedImport({
        groups: [{ ...createGroup("widened", "public"), widenedChannelIds: ["leads"] }],
        optionsConfirmed: false,
      });
      yield* seedSources([
        { id: "leads", groupId: "group-000", isPrivate: true, members: ["U_BRUNO"] },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      const activeMemberIds = yield* db.member
        .findMany({
          where: { organizationId: REINTERSECT_ORG_ID, deactivated: false },
          orderBy: { id: "asc" },
          select: { id: true },
        })
        .pipe(Effect.map(Array.map(({ id }) => id)));

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "public",
        memberIds: activeMemberIds,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives a mixed group only the private channel's members", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("mixed", "public")], optionsConfirmed: false });
      yield* seedSources([
        { id: "general", groupId: "group-000", isPrivate: false, members: ["U_FABIA"] },
        { id: "leads", groupId: "group-000", isPrivate: true, members: ["U_BRUNO"] },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "private",
        memberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID].sort(),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps only the people who could see every private channel in a group", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("leads", "private")], optionsConfirmed: false });
      yield* seedSources([
        {
          id: "leads",
          groupId: "group-000",
          isPrivate: true,
          members: ["U_BRUNO", "U_FABIA"],
        },
        { id: "hiring", groupId: "group-000", isPrivate: true, members: ["U_BRUNO"] },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "private",
        memberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID].sort(),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("treats a private channel folded into a public group as private", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("folded", "public")], optionsConfirmed: false });
      yield* seedSources([
        { id: "launch", groupId: "group-000", isPrivate: false, members: ["U_FABIA"] },
        {
          id: "incident",
          groupId: "group-000",
          isPrivate: true,
          members: ["U_FABIA"],
          decision: "fold",
        },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "private",
        memberIds: [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID].sort(),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("ignores a private channel the group skipped", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("open", "public")], optionsConfirmed: false });
      yield* seedSources([
        { id: "launch", groupId: "group-000", isPrivate: false, members: ["U_FABIA"] },
        {
          id: "leads",
          groupId: "group-000",
          isPrivate: true,
          members: ["U_BRUNO"],
          decision: "skip",
        },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect((yield* circleOf(0)).visibility).toBe("public");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives a private circle of public channels the people who could read them", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("chosen", "private")], optionsConfirmed: false });
      yield* seedSources([
        { id: "general", groupId: "group-000", isPrivate: false, members: ["U_FABIA"] },
        { id: "random", groupId: "group-000", isPrivate: false, members: ["U_BRUNO", "U_GHOST"] },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "private",
        memberIds: [AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, FABIA_MEMBER_ID].sort(),
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("limits an opted-in private thread's circle to the thread's participants", () =>
    Effect.gen(function* () {
      yield* seedImport({ groups: [createGroup("offsite", "private")], optionsConfirmed: false });
      yield* seedSources([
        {
          id: "offsite",
          groupId: "group-000",
          isPrivate: true,
          members: ["U_FABIA", "U_GHOST"],
          kind: "privateThread",
        },
      ]);
      yield* runChatImportCreateCircles(IMPORT_ID);

      expect(yield* circleOf(0)).toStrictEqual({
        visibility: "private",
        memberIds: [AUSTIN_MEMBER_ID, FABIA_MEMBER_ID].sort(),
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
