import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Either, Layer, Option } from "effect";
import { AddJobError, type GetQueueError } from "#exports/errors/index";
import { RecoverBackfills } from "#jobs/recoverBackfills";
import { controlBackfill } from "./control";
import { discoverRun } from "./discovery";
import { BackfillScheduling } from "./scheduling";
import { startBackfill } from "./start";

const ACTOR = "backfill-operator";
const CUTOFF = new Date("2026-09-20T12:00:00.000Z");
const BEFORE = new Date("2026-09-20T11:00:00.000Z");
const AFTER = new Date("2026-09-20T13:00:00.000Z");

type Schedule = (runId: string) => Effect.Effect<void, AddJobError | GetQueueError>;

const testLayer = (schedule: Schedule = () => Effect.void) =>
  Layer.mergeAll(
    createAllDbsLayer({ seed: true }),
    Layer.succeed(BackfillScheduling, { schedule }),
  );

const startRequest = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  backfillId: "page-renders",
  mode: "execute",
  scope: { kind: "all" },
  parameters: {},
  requestId: createId(),
  ...overrides,
});

const seedPageRender = Effect.fn("BackfillCentralTest.seedPageRender")(function* (createdAt: Date) {
  const db = yield* PrismaService;

  const upload = yield* db.fileUpload.create({
    data: {
      id: createId(),
      fileName: "lifecycle.pdf",
      mimeType: "application/pdf",
      fileSize: 100,
      memberId: BRUNO_MEMBER_ID,
      bucket: "aphrodite",
      objectUrl: `backfill/${createId()}`,
      status: "Uploaded",
      createdAt,
      pageCount: 3,
      renderedPageCount: 1,
      transformStatus: "Completed",
    },
  });

  return upload.id;
});

describe("Backfill Central lifecycle", () => {
  it.effect(
    "persists an idempotent start once and rejects a reused request ID with changed input",
    () => {
      const scheduled: string[] = [];
      const requestId = createId();
      const request = startRequest({ requestId, note: "maintenance window" });

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const first = yield* startBackfill({ request, actor: ACTOR, cutoff: CUTOFF });
        const duplicate = yield* startBackfill({ request, actor: ACTOR, cutoff: AFTER });
        const changed = yield* Effect.either(
          startBackfill({
            request: { ...request, note: "different input" },
            actor: ACTOR,
          }),
        );
        const events = yield* db.backfillRunEvent.findMany({ where: { runId: first.id } });

        expect(duplicate.id).toBe(first.id);
        expect(duplicate.cutoff).toEqual(CUTOFF);
        expect(Either.isLeft(changed)).toBe(true);
        if (Either.isLeft(changed)) expect(changed.left._tag).toBe("BackfillConflict");
        expect(events.map(({ action }) => action)).toEqual(["created"]);
        expect(scheduled).toEqual([first.id]);
      }).pipe(
        Effect.provide(
          testLayer((runId) => Effect.sync(() => scheduled.push(runId)).pipe(Effect.asVoid)),
        ),
      );
    },
    { timeout: 120_000 },
  );

  it.effect(
    "enforces one unfinished execute run per definition while allowing previews",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const executing = yield* startBackfill({ request: startRequest(), actor: ACTOR });
        const competing = yield* Effect.either(
          startBackfill({ request: startRequest(), actor: ACTOR }),
        );
        const preview = yield* startBackfill({
          request: startRequest({ mode: "preview" }),
          actor: ACTOR,
        });
        const persisted = yield* db.backfillRun.findUniqueOrThrow({ where: { id: preview.id } });

        expect(Either.isLeft(competing)).toBe(true);
        if (Either.isLeft(competing)) expect(competing.left._tag).toBe("BackfillConflict");
        expect(executing.activeKey).toBe("page-renders");
        expect(persisted.activeKey).toBeNull();
        expect(yield* db.backfillRun.count({ where: { definitionId: "page-renders" } })).toBe(2);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "validates selected workspaces before persisting or scheduling a run",
    () => {
      const scheduled: string[] = [];
      const requestId = createId();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const invalid = yield* Effect.either(
          startBackfill({
            request: startRequest({
              requestId,
              scope: {
                kind: "workspaces",
                workspaceIds: [REINTERSECT_ORG_ID, "missing-workspace"],
              },
            }),
            actor: ACTOR,
          }),
        );
        const persisted = yield* db.backfillRun.findUnique({ where: { requestId } });
        const valid = yield* startBackfill({
          request: startRequest({
            mode: "preview",
            scope: { kind: "workspaces", workspaceIds: [REINTERSECT_ORG_ID] },
          }),
          actor: ACTOR,
        });

        expect(Either.isLeft(invalid)).toBe(true);
        if (Either.isLeft(invalid)) expect(invalid.left._tag).toBe("BackfillInvalidRequest");
        expect(persisted).toBeNull();
        expect(valid.workspaceIds).toEqual([REINTERSECT_ORG_ID]);
        expect(scheduled).toEqual([valid.id]);
      }).pipe(
        Effect.provide(
          testLayer((runId) => Effect.sync(() => scheduled.push(runId)).pipe(Effect.asVoid)),
        ),
      );
    },
    { timeout: 120_000 },
  );

  it.effect(
    "persists a cutoff-bounded discovery snapshot and keeps it after a target is deleted",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const eligibleId = yield* seedPageRender(BEFORE);
        const laterId = yield* seedPageRender(AFTER);
        const run = yield* startBackfill({
          request: startRequest(),
          actor: ACTOR,
          cutoff: CUTOFF,
        });

        yield* discoverRun(run);
        const discovered = yield* db.backfillRunItem.findMany({ where: { runId: run.id } });
        const current = yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } });
        yield* db.fileUpload.delete({ where: { id: eligibleId } });
        const persisted = yield* db.backfillRunItem.findMany({ where: { runId: run.id } });

        expect(current.discoveryComplete).toBe(true);
        expect(current.cutoff).toEqual(CUTOFF);
        expect(discovered).toHaveLength(1);
        expect(discovered[0]?.target).toMatchObject({ kind: "file", id: eligibleId });
        expect(discovered.map(({ key }) => key)).not.toContain(`file:${laterId}`);
        expect(persisted[0]?.target).toMatchObject({ kind: "file", id: eligibleId });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "persists pause, resume, and cancel controls without losing pending work",
    () => {
      const scheduled: string[] = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const uploadId = yield* seedPageRender(BEFORE);
        const run = yield* startBackfill({
          request: startRequest(),
          actor: ACTOR,
          cutoff: CUTOFF,
        });
        yield* discoverRun(run);

        const pausing = yield* controlBackfill({
          request: { runId: run.id, action: "pause" },
          actor: ACTOR,
        });
        yield* db.backfillRun.update({ where: { id: run.id }, data: { status: "paused" } });
        const waitingItem = yield* db.backfillRunItem.findFirstOrThrow({
          where: { runId: run.id },
        });
        const resumed = yield* controlBackfill({
          request: { runId: run.id, action: "resume" },
          actor: ACTOR,
        });
        const cancelling = yield* controlBackfill({
          request: { runId: run.id, action: "cancel" },
          actor: ACTOR,
        });
        const cancellingState = yield* db.backfillRun.findUniqueOrThrow({ where: { id: run.id } });
        const item = yield* db.backfillRunItem.findFirstOrThrow({ where: { runId: run.id } });
        const events = yield* db.backfillRunEvent.findMany({
          where: { runId: run.id },
          orderBy: { createdAt: "asc" },
        });

        expect(pausing.status).toBe("pausing");
        expect(waitingItem.status).toBe("pending");
        expect(waitingItem.target).toMatchObject({ id: uploadId });
        expect(resumed.status).toBe("queued");
        expect(cancelling.status).toBe("cancelling");
        expect(cancellingState.status).toBe("cancelling");
        expect(item.status).toBe("pending");
        expect(events.map(({ action }) => action).sort()).toEqual(
          ["created", "pause", "resume", "cancel"].sort(),
        );
        expect(scheduled).toEqual([run.id, run.id, run.id, run.id]);
      }).pipe(
        Effect.provide(
          testLayer((runId) => Effect.sync(() => scheduled.push(runId)).pipe(Effect.asVoid)),
        ),
      );
    },
    { timeout: 120_000 },
  );

  it.effect(
    "retries only failed targets with their checkpoints and the original cutoff",
    () => {
      const scheduled: string[] = [];
      const requestId = createId();

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const source = yield* db.backfillRun.create({
          data: {
            id: createId(),
            definitionId: "page-renders",
            definitionVersion: 1,
            mode: "execute",
            status: "completed_with_errors",
            scopeKind: "workspaces",
            workspaceIds: [REINTERSECT_ORG_ID],
            parameters: {},
            cutoff: CUTOFF,
            discoveryComplete: true,
            concurrency: 2,
            itemsPerMinute: 60,
            requestedBy: ACTOR,
            requestId: createId(),
            requestFingerprint: "source-request",
            finishedAt: AFTER,
          },
        });
        const sourceItems = yield* Effect.forEach(
          [
            { id: "failed-one", status: "failed", checkpoint: { page: 2 } },
            { id: "failed-two", status: "failed", checkpoint: { page: 3 } },
            { id: "already-done", status: "succeeded", checkpoint: null },
          ] as const,
          (item) =>
            db.backfillRunItem.create({
              data: {
                id: createId(),
                runId: source.id,
                key: `file:${item.id}`,
                workspaceIds: [REINTERSECT_ORG_ID],
                target: {
                  kind: "file",
                  id: item.id,
                  workspaceIds: [REINTERSECT_ORG_ID],
                  attributes: {},
                },
                ...(item.checkpoint === null ? {} : { checkpoint: item.checkpoint }),
                status: item.status,
              },
            }),
        );
        const retry = yield* controlBackfill({
          request: { runId: source.id, action: "retry_failed", requestId },
          actor: ACTOR,
        });
        const retryInput = yield* db.backfillRun.findUniqueOrThrow({ where: { id: retry.id } });

        yield* discoverRun(retryInput);
        const retryItems = yield* db.backfillRunItem.findMany({
          where: { runId: retry.id },
          orderBy: { key: "asc" },
        });
        const sourceAfter = yield* db.backfillRunItem.findMany({
          where: { runId: source.id },
          orderBy: { key: "asc" },
        });

        expect(retry.retryOfId).toBe(source.id);
        expect(retry.cutoff).toEqual(CUTOFF);
        expect(retry.scopeKind).toBe("workspaces");
        expect(retry.workspaceIds).toEqual([REINTERSECT_ORG_ID]);
        expect(retryItems.map(({ key }) => key)).toEqual(["file:failed-one", "file:failed-two"]);
        expect(retryItems.map(({ status }) => status)).toEqual(["pending", "pending"]);
        expect(retryItems.map(({ checkpoint }) => checkpoint)).toEqual([{ page: 2 }, { page: 3 }]);
        expect(sourceAfter.map(({ status }) => status)).toEqual(["succeeded", "failed", "failed"]);
        expect(sourceItems).toHaveLength(3);
        expect(scheduled).toEqual([retry.id]);
      }).pipe(
        Effect.provide(
          testLayer((runId) => Effect.sync(() => scheduled.push(runId)).pipe(Effect.asVoid)),
        ),
      );
    },
    { timeout: 120_000 },
  );

  it.effect(
    "keeps a persisted queued run when initial queue dispatch fails",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const requestId = createId();
        const run = yield* startBackfill({ request: startRequest({ requestId }), actor: ACTOR });
        const persisted = yield* db.backfillRun.findUniqueOrThrow({ where: { requestId } });

        expect(run.id).toBe(persisted.id);
        expect(persisted.status).toBe("queued");
        expect(persisted.activeKey).toBe("page-renders");
        expect(
          yield* db.backfillRunEvent.count({ where: { runId: run.id, action: "created" } }),
        ).toBe(1);
      }).pipe(
        Effect.provide(
          testLayer(() =>
            Effect.fail(new AddJobError({ jobId: "run-backfill", originalError: Option.none() })),
          ),
        ),
      ),
    { timeout: 120_000 },
  );

  it.effect(
    "schedules only recoverable runs from the persisted queue states",
    () => {
      const scheduled: string[] = [];
      const statuses = [
        "queued",
        "running",
        "pausing",
        "cancelling",
        "paused",
        "completed",
      ] as const;

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        const runs = yield* Effect.forEach(statuses, (status, index) =>
          db.backfillRun.create({
            data: {
              id: createId(),
              definitionId: "page-renders",
              definitionVersion: 1,
              mode: "execute",
              status,
              scopeKind: "all",
              workspaceIds: [],
              parameters: {},
              cutoff: CUTOFF,
              concurrency: 2,
              itemsPerMinute: 60,
              requestedBy: ACTOR,
              requestId: createId(),
              requestFingerprint: `recovery-${status}`,
              updatedAt: new Date(CUTOFF.getTime() + index),
            },
          }),
        );

        yield* RecoverBackfills.run({}, Option.none());

        expect(scheduled.sort()).toEqual(
          runs
            .slice(0, 4)
            .map(({ id }) => id)
            .sort(),
        );
      }).pipe(
        Effect.provide(
          testLayer((runId) => Effect.sync(() => scheduled.push(runId)).pipe(Effect.asVoid)),
        ),
      );
    },
    { timeout: 120_000 },
  );
});
