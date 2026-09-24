import type { ConnectorResourceSignal } from "@reintersect/effect/services";
import type { ScheduleConnectorResourceSyncOptions } from "#memory/connectorScheduling";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer, Option } from "effect";
import { ApplyConnectorResourceSignals } from "#jobs/applyConnectorResourceSignals";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const REPOSITORY = "reintersect/reintersect";

const SIBLING = "reintersect/reintersect-agent-plugins";

const HEAD_SHA = "a".repeat(40);

const OTHER_SHA = "b".repeat(40);

const dbLayer = createAllDbsLayer({ seed: true });

const scheduled: ScheduleConnectorResourceSyncOptions[] = [];

const SchedulingStub = Layer.succeed(ConnectorScheduling, {
  scheduleConnectorMemory: () => Effect.void,
  scheduleConnectorImport: () => Effect.void,
  scheduleConnectorMemoryRetraction: () => Effect.void,
  scheduleConnectorResourceResolve: () => Effect.void,
  scheduleConnectorResourceSync: (options: ScheduleConnectorResourceSyncOptions) =>
    Effect.sync(() => {
      scheduled.push(options);
    }),
  scheduleMemoryConsolidation: () => Effect.void,
  scheduleConnectorWriteBack: () => Effect.void,
  scheduleResourceWriteBack: () => Effect.void,
} as never);

const testLayer = Layer.mergeAll(dbLayer, SchedulingStub);

interface SeedRecordOptions {
  readonly details?: unknown;
  readonly externalRef: string;
  readonly provider?: "Github" | "Linear";
  readonly url: string;
}

const seedRecord = Effect.fn("test.seedRecord")(function* ({
  details,
  externalRef,
  provider = "Github",
  url,
}: SeedRecordOptions) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider,
      externalRef,
      url,
      title: externalRef,
      description: "",
      details: (details ?? { _tag: provider === "Github" ? "github" : "linear" }) as never,
    },
  });
});

const githubUrl = (path: string) => `https://github.com/${path}`;

const seedRepository = (fullName: string) =>
  Effect.all([
    seedRecord({
      externalRef: `github:repo:${fullName}`,
      url: githubUrl(fullName),
      details: { _tag: "github", kind: "repository", repositoryFullName: fullName },
    }),
    seedRecord({
      externalRef: `github:pr:${fullName}#12`,
      url: githubUrl(`${fullName}/pull/12`),
      details: {
        _tag: "github",
        kind: "pull_request",
        repositoryFullName: fullName,
        number: 12,
        headSha: HEAD_SHA,
      },
    }),
    seedRecord({
      externalRef: `github:run:${fullName}:990`,
      url: githubUrl(`${fullName}/actions/runs/990`),
      details: { _tag: "github", kind: "run", repositoryFullName: fullName, runId: 990 },
    }),
  ]);

const run = (signals: ReadonlyArray<ConnectorResourceSignal>, provider: "github" | "linear") =>
  Effect.sync(() => {
    scheduled.length = 0;
  }).pipe(
    Effect.andThen(
      ApplyConnectorResourceSignals.run(
        { organizationId: REINTERSECT_ORG_ID, provider, signals },
        Option.none(),
      ),
    ),
  );

const scheduledRefs = () => Array.map(scheduled, ({ externalRef }) => externalRef).sort();

const records = Effect.fn("test.records")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findMany({
    where: { organizationId: REINTERSECT_ORG_ID },
    select: { externalRef: true, goneAt: true, url: true },
    orderBy: { externalRef: "asc" },
  });
});

describe("ApplyConnectorResourceSignals", () => {
  it.effect(
    "refreshes only the references the ledger already holds",
    () =>
      Effect.gen(function* () {
        yield* seedRepository(REPOSITORY);

        yield* run(
          [
            { _tag: "refresh", externalRef: `github:pr:${REPOSITORY}#12` },
            { _tag: "refresh", externalRef: `github:pr:${REPOSITORY}#99` },
          ],
          "github",
        );

        expect(scheduledRefs()).toStrictEqual([`github:pr:${REPOSITORY}#12`]);
        expect(scheduled[0]?.reason).toBe("webhook");
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "finds the pull request a check names by its head sha",
    () =>
      Effect.gen(function* () {
        yield* seedRepository(REPOSITORY);

        yield* run(
          [{ _tag: "refreshByHeadSha", repositoryFullName: REPOSITORY, headSha: HEAD_SHA }],
          "github",
        );

        expect(scheduledRefs()).toStrictEqual([`github:pr:${REPOSITORY}#12`]);

        yield* run(
          [{ _tag: "refreshByHeadSha", repositoryFullName: REPOSITORY, headSha: OTHER_SHA }],
          "github",
        );

        expect(scheduledRefs()).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "finds the issues a label, a project and a cycle reach",
    () =>
      Effect.gen(function* () {
        yield* seedRecord({
          externalRef: "linear:issue:ABC-123",
          provider: "Linear",
          url: "https://linear.app/reintersect/issue/ABC-123/one",
          details: {
            _tag: "linear",
            kind: "issue",
            identifier: "ABC-123",
            issueLabels: [{ id: "label_1", name: "memory", color: "#bec2c8" }],
            projectId: "project_1",
            cycle: { id: "cycle_1", name: "Sprint 7", number: 7, startsAt: null, endsAt: null },
          },
        });
        yield* seedRecord({
          externalRef: "linear:project:8ab4c19fd2e1",
          provider: "Linear",
          url: "https://linear.app/reintersect/project/memory-8ab4c19fd2e1",
          details: { _tag: "linear", kind: "project", projectId: "project_1" },
        });
        yield* seedRecord({
          externalRef: "linear:cycle:ABC-7",
          provider: "Linear",
          url: "https://linear.app/reintersect/team/ABC/cycle/7",
          details: { _tag: "linear", kind: "cycle", cycleId: "cycle_1" },
        });

        yield* run([{ _tag: "refreshByLinearLabel", labelId: "label_1" }], "linear");

        expect(scheduledRefs()).toStrictEqual(["linear:issue:ABC-123"]);

        yield* run([{ _tag: "refreshByLinearProject", projectId: "project_1" }], "linear");

        expect(scheduledRefs()).toStrictEqual([
          "linear:issue:ABC-123",
          "linear:project:8ab4c19fd2e1",
        ]);

        yield* run([{ _tag: "refreshByLinearCycle", cycleId: "cycle_1" }], "linear");

        expect(scheduledRefs()).toStrictEqual(["linear:cycle:ABC-7", "linear:issue:ABC-123"]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "tombstones the one record a removal names",
    () =>
      Effect.gen(function* () {
        yield* seedRepository(REPOSITORY);

        yield* run([{ _tag: "tombstone", externalRef: `github:pr:${REPOSITORY}#12` }], "github");

        const rows = yield* records();

        expect(
          Array.filterMap(rows, ({ externalRef, goneAt }) =>
            goneAt === null ? Option.none() : Option.some(externalRef),
          ),
        ).toStrictEqual([`github:pr:${REPOSITORY}#12`]);
        expect(scheduled).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "tombstones every record a deleted repository owned and spares its namesake",
    () =>
      Effect.gen(function* () {
        yield* seedRepository(REPOSITORY);
        yield* seedRepository(SIBLING);

        yield* run(
          [
            {
              _tag: "tombstonePrefix",
              provider: "github",
              refPrefix: `github:repo:${REPOSITORY}`,
              urlPrefix: githubUrl(REPOSITORY),
            },
          ],
          "github",
        );

        const rows = yield* records();
        const gone = Array.filterMap(rows, ({ externalRef, goneAt }) =>
          goneAt === null ? Option.none() : Option.some(externalRef),
        );

        expect(gone).toStrictEqual([
          `github:pr:${REPOSITORY}#12`,
          `github:repo:${REPOSITORY}`,
          `github:run:${REPOSITORY}:990`,
        ]);
        expect(rows).toHaveLength(6);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rewrites every reference and url a rename moves and refreshes each one",
    () =>
      Effect.gen(function* () {
        yield* seedRepository("reintersect/rei");

        const renames: ReadonlyArray<ConnectorResourceSignal> = [
          "pr",
          "workflow",
          "run",
          "job",
          "repo",
        ].map((kind) => ({
          _tag: "rename",
          provider: "github",
          fromRefPrefix: `github:${kind}:reintersect/rei`,
          toRefPrefix: `github:${kind}:${REPOSITORY}`,
          fromUrlPrefix: githubUrl("reintersect/rei"),
          toUrlPrefix: githubUrl(REPOSITORY),
        }));

        yield* run(renames, "github");

        const rows = yield* records();

        expect(Array.map(rows, ({ externalRef }) => externalRef)).toStrictEqual([
          `github:pr:${REPOSITORY}#12`,
          `github:repo:${REPOSITORY}`,
          `github:run:${REPOSITORY}:990`,
        ]);
        expect(Array.map(rows, ({ url }) => url)).toStrictEqual([
          githubUrl(`${REPOSITORY}/pull/12`),
          githubUrl(REPOSITORY),
          githubUrl(`${REPOSITORY}/actions/runs/990`),
        ]);
        expect(scheduledRefs()).toContain(`github:pr:${REPOSITORY}#12`);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the record a renamed reference collides with and tombstones the old one",
    () =>
      Effect.gen(function* () {
        yield* seedRecord({
          externalRef: "github:pr:reintersect/rei#12",
          url: githubUrl("reintersect/rei/pull/12"),
        });
        yield* seedRecord({
          externalRef: `github:pr:${REPOSITORY}#12`,
          url: githubUrl(`${REPOSITORY}/pull/12`),
        });

        yield* run(
          [
            {
              _tag: "rename",
              provider: "github",
              fromRefPrefix: "github:pr:reintersect/rei",
              toRefPrefix: `github:pr:${REPOSITORY}`,
              fromUrlPrefix: githubUrl("reintersect/rei"),
              toUrlPrefix: githubUrl(REPOSITORY),
            },
          ],
          "github",
        );

        const rows = yield* records();

        expect(rows).toStrictEqual([
          {
            externalRef: "github:pr:reintersect/rei#12",
            goneAt: expect.any(Date),
            url: githubUrl("reintersect/rei/pull/12"),
          },
          {
            externalRef: `github:pr:${REPOSITORY}#12`,
            goneAt: null,
            url: githubUrl(`${REPOSITORY}/pull/12`),
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
