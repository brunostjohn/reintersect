import { describe, expect, it } from "@effect/vitest";
import { PrismaConnectionError, PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { S3DeleteCause, S3Error } from "@reintersect/effect/errors";
import {
  S3Service,
  VercelSandbox,
  VercelSandboxNotFoundError,
  VercelSandboxOperationFailedError,
} from "@reintersect/effect/services";
import { Effect, Layer, Option } from "effect";
import {
  CodingSandboxRuntime,
  CodingSandboxRuntimeError,
} from "#exports/services/codingSandboxRuntime";
import { teardownCodingSandbox } from "./codingSandboxTeardown";
import { HarnessSessions } from "./harnessSessions";

interface TeardownFixtureOptions {
  readonly sandboxRow?: Record<string, unknown> | null;
  readonly activeCommands?: ReadonlyArray<{ readonly id: string }>;
  readonly stopFails?: boolean;
  readonly deleteFailure?: "none" | "notFound" | "unavailable";
  readonly harnessBackupKey?: string | null;
  readonly backupDeleteFails?: boolean;
  readonly conversationDeletedAt?: Date | null;
  readonly revokeFails?: boolean;
}

const HARNESS_BACKUP_KEY = "harness-sessions/org-1/conversation-1/revision-1.tar.gz";
const RETAINED_UNTIL = new Date("2100-01-01T00:00:00.000Z");

const revokeFailure = new PrismaConnectionError({
  cause: new Prisma.PrismaClientKnownRequestError("Timed out fetching a connection", {
    code: "P2024",
    clientVersion: "7",
  }),
  operation: "updateMany",
  model: "MemberAgentConversationHarnessSession",
});

const teardownFixture = (options: TeardownFixtureOptions = {}) => {
  const updates: Array<Record<string, unknown>> = [];
  const taskUpdates: Array<Record<string, unknown>> = [];
  const sandboxUpdates: Array<Record<string, unknown>> = [];
  const stops: Array<string> = [];
  const deletions: Array<string> = [];
  const deletedBackups: Array<string> = [];
  const harnessSessionDeletes: Array<Record<string, unknown>> = [];
  const reviewSnapshotDeletes: Array<Record<string, unknown>> = [];
  const revocations: Array<string> = [];
  const harnessBackupKey =
    options.harnessBackupKey === undefined ? HARNESS_BACKUP_KEY : options.harnessBackupKey;
  const sandboxRow =
    options.sandboxRow === undefined
      ? {
          id: "sandbox-row",
          vercelSandboxName: "vercel-1",
          state: "Running",
          expiresAt: RETAINED_UNTIL,
        }
      : options.sandboxRow;
  const deletedAt =
    options.conversationDeletedAt === undefined ? new Date(0) : options.conversationDeletedAt;
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      memberAgentConversationCodingSandbox: {
        findUnique: () => Effect.succeed(sandboxRow),
        updateMany: (request: Record<string, unknown>) => {
          sandboxUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingPreview: { updateMany: () => Effect.succeed({ count: 0 }) },
      memberAgentConversationCodingReviewSnapshot: {
        deleteMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            reviewSnapshotDeletes.push(request);

            return { count: 1 };
          }),
      },
      memberAgentConversationCodingCommand: {
        findMany: () => Effect.succeed(options.activeCommands ?? []),
        findUniqueOrThrow: () => Effect.succeed({ firstDiagnostic: null, task: null }),
        updateMany: (request: Record<string, unknown>) => {
          updates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationTask: {
        updateMany: (request: Record<string, unknown>) => {
          taskUpdates.push(request);

          return Effect.succeed({ count: 1 });
        },
      },
      memberAgentConversationCodingCommandEnvironment: {
        deleteMany: () => Effect.succeed({ count: 1 }),
      },
      memberAgentConversationEvent: {
        findFirst: () => Effect.succeed(null),
        create: () => Effect.succeed({}),
      },
      memberAgentConversationSystemEvent: {
        create: () => Effect.succeed({ id: "system-event-1" }),
      },
      memberAgentConversation: {
        findUnique: () => Effect.succeed({ deletedAt }),
        update: () => Effect.succeed({}),
      },
      memberAgentConversationHarnessSession: {
        findUnique: () =>
          Effect.succeed(harnessBackupKey === null ? null : { backupKey: harnessBackupKey }),
        deleteMany: (request: Record<string, unknown>) =>
          Effect.sync(() => {
            harnessSessionDeletes.push(request);

            return { count: 1 };
          }),
      },
    } as unknown as PrismaService),
    Layer.succeed(S3Service, {
      deleteAgentAttachment: (key: string) =>
        options.backupDeleteFails
          ? Effect.fail(new S3Error({ cause: new S3DeleteCause({ originalError: Option.none() }) }))
          : Effect.sync(() => {
              deletedBackups.push(key);
            }),
    } as unknown as S3Service),
    Layer.succeed(CodingSandboxRuntime, {
      stopSandbox: (sandboxName: string) =>
        options.stopFails
          ? Effect.fail(new CodingSandboxRuntimeError({ operation: "stopSandbox", sandboxName }))
          : Effect.sync(() => {
              stops.push(sandboxName);
            }),
      inspectCommand: () => Effect.die("unused"),
      sendCommandInput: () => Effect.die("unused"),
      stopCommand: () => Effect.die("unused"),
    }),
    Layer.succeed(VercelSandbox, {
      deleteSandbox: (sandboxName: string) => {
        if (options.deleteFailure === "notFound") {
          return Effect.fail(
            new VercelSandboxNotFoundError({
              message: "The Vercel sandbox was not found",
              operation: "sandbox.delete",
              resourceId: sandboxName,
            }),
          );
        }
        if (options.deleteFailure === "unavailable") {
          return Effect.fail(
            new VercelSandboxOperationFailedError({
              message: "The Vercel sandbox operation failed",
              operation: "sandbox.delete",
              resourceId: sandboxName,
            }),
          );
        }

        return Effect.sync(() => {
          deletions.push(sandboxName);
        });
      },
    } as unknown as VercelSandbox),
    Layer.succeed(HarnessSessions, {
      revokeRecallToken: (conversationId: string) =>
        options.revokeFails
          ? Effect.fail(revokeFailure)
          : Effect.sync(() => {
              revocations.push(conversationId);
            }),
    } as unknown as HarnessSessions),
  );

  return {
    deletedBackups,
    deletions,
    harnessSessionDeletes,
    layer,
    reviewSnapshotDeletes,
    revocations,
    sandboxUpdates,
    stops,
    taskUpdates,
    updates,
  };
};

const runTeardown = (fixture: ReturnType<typeof teardownFixture>) =>
  teardownCodingSandbox("conversation-1").pipe(Effect.provide(fixture.layer));

describe("teardownCodingSandbox", () => {
  it.effect("disables continuations, cancels commands, and expires the sandbox", () => {
    const fixture = teardownFixture({ activeCommands: [{ id: "command-1" }] });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.taskUpdates[0]).toMatchObject({
        where: {
          conversationId: "conversation-1",
          continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
        },
        data: { continuationState: "Disabled" },
      });
      expect(fixture.taskUpdates).toContainEqual(
        expect.objectContaining({
          where: { conversationId: "conversation-1", kind: "RepositorySetup", state: "Running" },
          data: expect.objectContaining({
            state: "Cancelled",
            summary: "The sandbox stopped before setup finished.",
          }),
        }),
      );
      expect(fixture.taskUpdates).toContainEqual({
        where: {
          conversationId: "conversation-1",
          commandId: null,
          kind: { in: ["Subagent", "BackgroundCommand", "Monitor", "Command"] },
          state: "Running",
        },
        data: { state: "Lost", finishedAt: expect.any(Date) },
      });
      const cancelled = fixture.updates.find(
        (update) => (update.data as { state?: string }).state === "Cancelled",
      );
      expect(cancelled).toMatchObject({ where: { id: "command-1" } });
      expect(fixture.revocations).toStrictEqual(["conversation-1"]);
      expect(fixture.stops).toStrictEqual(["vercel-1"]);
      expect(fixture.deletions).toStrictEqual(["vercel-1"]);
      expect(fixture.reviewSnapshotDeletes).toStrictEqual([
        { where: { repository: { sandboxId: "sandbox-row" } } },
      ]);
      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("does nothing without a sandbox row", () => {
    const fixture = teardownFixture({ sandboxRow: null });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.taskUpdates).toHaveLength(0);
      expect(fixture.deletions).toHaveLength(0);
      expect(fixture.sandboxUpdates).toHaveLength(0);
      expect(fixture.revocations).toHaveLength(0);
    });
  });

  it.effect("does nothing for an already expired sandbox", () => {
    const fixture = teardownFixture({
      sandboxRow: {
        id: "sandbox-row",
        vercelSandboxName: "vercel-1",
        state: "Expired",
        expiresAt: RETAINED_UNTIL,
      },
    });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.updates).toHaveLength(0);
      expect(fixture.deletions).toHaveLength(0);
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });

  it.effect("continues past a failed sandbox stop", () => {
    const fixture = teardownFixture({ stopFails: true });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("stops and expires the sandbox even when the recall token cannot be revoked", () => {
    const fixture = teardownFixture({ revokeFails: true });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.revocations).toStrictEqual([]);
      expect(fixture.stops).toStrictEqual(["vercel-1"]);
      expect(fixture.sandboxUpdates).toHaveLength(1);
    });
  });

  it.effect("treats an already deleted provider sandbox as removed", () => {
    const fixture = teardownFixture({ deleteFailure: "notFound" });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.sandboxUpdates).toStrictEqual([
        {
          where: { id: "sandbox-row" },
          data: {
            state: "Expired",
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        },
      ]);
    });
  });

  it.effect("deletes the harness session backup and its row with a deleted conversation", () => {
    const fixture = teardownFixture();

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.deletedBackups).toStrictEqual([HARNESS_BACKUP_KEY]);
      expect(fixture.harnessSessionDeletes).toStrictEqual([
        { where: { conversationId: "conversation-1" } },
      ]);
    });
  });

  it.effect("deletes the harness session once the sandbox retention has expired", () => {
    const fixture = teardownFixture({
      conversationDeletedAt: null,
      sandboxRow: {
        id: "sandbox-row",
        vercelSandboxName: "vercel-1",
        state: "Stopped",
        expiresAt: new Date(0),
      },
    });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.deletedBackups).toStrictEqual([HARNESS_BACKUP_KEY]);
      expect(fixture.harnessSessionDeletes).toHaveLength(1);
    });
  });

  it.effect("keeps the harness session when a live conversation's sandbox is replaced", () => {
    const fixture = teardownFixture({ conversationDeletedAt: null });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.deletedBackups).toStrictEqual([]);
      expect(fixture.harnessSessionDeletes).toStrictEqual([]);
      expect(fixture.deletions).toStrictEqual(["vercel-1"]);
      expect(fixture.sandboxUpdates).toHaveLength(1);
    });
  });

  it.effect("deletes the harness session of a deleted conversation whose sandbox expired", () => {
    const fixture = teardownFixture({
      sandboxRow: {
        id: "sandbox-row",
        vercelSandboxName: "vercel-1",
        state: "Expired",
        expiresAt: RETAINED_UNTIL,
      },
    });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.deletedBackups).toStrictEqual([HARNESS_BACKUP_KEY]);
      expect(fixture.harnessSessionDeletes).toHaveLength(1);
      expect(fixture.deletions).toStrictEqual([]);
      expect(fixture.sandboxUpdates).toStrictEqual([]);
    });
  });

  it.effect("clears a harness session that never backed up without touching storage", () => {
    const fixture = teardownFixture({ harnessBackupKey: null });

    return Effect.gen(function* () {
      yield* runTeardown(fixture);

      expect(fixture.deletedBackups).toStrictEqual([]);
      expect(fixture.harnessSessionDeletes).toHaveLength(1);
      expect(fixture.sandboxUpdates).toHaveLength(1);
    });
  });

  it.effect("fails without expiring when the harness backup cannot be deleted", () => {
    const fixture = teardownFixture({ backupDeleteFails: true });

    return Effect.gen(function* () {
      const error = yield* runTeardown(fixture).pipe(Effect.flip);

      expect(error._tag).toBe("S3Error");
      expect(fixture.harnessSessionDeletes).toHaveLength(0);
      expect(fixture.deletions).toHaveLength(0);
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });

  it.effect("fails without expiring when the provider deletion fails", () => {
    const fixture = teardownFixture({ deleteFailure: "unavailable" });

    return Effect.gen(function* () {
      const error = yield* runTeardown(fixture).pipe(Effect.flip);

      expect(error._tag).toBe("VercelSandboxOperationFailedError");
      expect(fixture.sandboxUpdates).toHaveLength(0);
    });
  });
});
