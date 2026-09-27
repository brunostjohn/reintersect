import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { BRUNO_USER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect } from "effect";
import { captureBackfillCompletion } from "./completion";

const RUN_ID = "memory-central-completed-run";
const OTHER_WORKSPACE = "memory-central-other-workspace";
const CUTOFF = new Date("2030-01-01T00:00:00.000Z");
const FINISHED_AT = new Date("2030-01-01T00:00:02.000Z");
const testLayer = createAllDbsLayer({ seed: true });

interface SeedOptions {
  readonly mode?: string;
  readonly status?: string;
  readonly scopeKind?: string;
}

const seedRun = Effect.fn("test.seedCompletedMemoryBackfill")(function* (
  options: SeedOptions = {},
) {
  const db = yield* PrismaService;

  yield* db.backfillRun.create({
    data: {
      id: RUN_ID,
      definitionId: "agent-memory",
      definitionVersion: 1,
      mode: options.mode ?? "execute",
      status: options.status ?? "completed_with_errors",
      scopeKind: options.scopeKind ?? "workspaces",
      workspaceIds: [REINTERSECT_ORG_ID, OTHER_WORKSPACE],
      parameters: { includePosts: true, overrideFeatureGates: false },
      cutoff: CUTOFF,
      concurrency: 2,
      itemsPerMinute: 60,
      requestedBy: "operator",
      requestId: RUN_ID,
      requestFingerprint: RUN_ID,
      startedAt: CUTOFF,
      finishedAt: FINISHED_AT,
    },
  });
  yield* db.organization.create({
    data: { id: OTHER_WORKSPACE, name: "Another workspace", createdAt: CUTOFF },
  });
  yield* db.member.create({
    data: {
      id: "memory-central-other-owner",
      organizationId: OTHER_WORKSPACE,
      userId: BRUNO_USER_ID,
      role: "owner",
    },
  });
  yield* db.backfillRunItem.createMany({
    data: [
      {
        id: "memory-completed-conversation",
        key: "conversation:one",
        runId: RUN_ID,
        workspaceIds: [REINTERSECT_ORG_ID],
        target: { kind: "conversation" },
        status: "succeeded",
        metrics: { added: 3, superseded: 2, skippedDuplicate: 1, droppedInvalid: 0 },
      },
      {
        id: "memory-completed-decision",
        key: "decision:two",
        runId: RUN_ID,
        workspaceIds: [REINTERSECT_ORG_ID],
        target: { kind: "decision" },
        status: "succeeded",
        metrics: { added: 2, superseded: 0, skippedDuplicate: 0 },
      },
      {
        id: "memory-failed-post",
        key: "post:three",
        runId: RUN_ID,
        workspaceIds: [REINTERSECT_ORG_ID],
        target: { kind: "post" },
        status: "failed",
        metrics: { added: 999 },
      },
    ],
  });
});

describe("captureBackfillCompletion", () => {
  it.effect("aggregates committed primary outputs per workspace, including empty targets", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* seedRun();
      yield* captureBackfillCompletion(RUN_ID);
      const events = yield* posthog.getCapturedEvents;
      const primary = events.find(
        ({ properties }) => properties?.target_workspace_id === REINTERSECT_ORG_ID,
      );
      const empty = events.find(
        ({ properties }) => properties?.target_workspace_id === OTHER_WORKSPACE,
      );

      expect(events).toHaveLength(2);
      expect(primary).toMatchObject({
        event: "agent_memory_backfill_completed",
        distinctId: BRUNO_USER_ID,
        properties: {
          $insert_id: `memory-backfill-${RUN_ID}-${REINTERSECT_ORG_ID}`,
          backfill_run_id: RUN_ID,
          include_posts: true,
          dry_run: false,
          added: 5,
          superseded: 2,
          skipped_duplicate: 1,
          dropped_invalid: 0,
          conversations_processed: 1,
          decisions_mirrored: 1,
          posts_processed: 0,
          failed: 1,
          duration_ms: 2000,
        },
      });
      expect(empty?.properties).toMatchObject({
        added: 0,
        conversations_processed: 0,
        decisions_mirrored: 0,
        posts_processed: 0,
        failed: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("uses stable event identities if delivery is retried", () =>
    Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      yield* seedRun({ scopeKind: "all" });
      yield* captureBackfillCompletion(RUN_ID);
      yield* captureBackfillCompletion(RUN_ID);
      const events = yield* posthog.getCapturedEvents;
      const matching = events.filter(
        ({ properties }) => properties?.target_workspace_id === REINTERSECT_ORG_ID,
      );

      expect(matching).toHaveLength(2);
      expect(matching[0]?.uuid).toBe(matching[1]?.uuid);
      expect(matching[0]?.uuid).toBeDefined();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does not capture previews or unfinished runs", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seedRun({ mode: "preview" });
      yield* captureBackfillCompletion(RUN_ID);
      yield* db.backfillRun.update({
        where: { id: RUN_ID },
        data: { mode: "execute", status: "running" },
      });
      yield* captureBackfillCompletion(RUN_ID);

      expect(yield* posthog.getCapturedEvents).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves committed completion intact when analytics is unavailable", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      yield* seedRun();
      yield* posthog.failCaptures;
      yield* captureBackfillCompletion(RUN_ID);
      const run = yield* db.backfillRun.findUniqueOrThrow({ where: { id: RUN_ID } });

      expect(run.status).toBe("completed_with_errors");
      expect(yield* posthog.getCapturedEvents).toEqual([]);
      expect(yield* posthog.getCaptureAttempts).toHaveLength(2);
    }).pipe(Effect.provide(testLayer)),
  );
});
