import { type AgentCodingCommandState, PrismaService } from "@reintersect/database";
import { S3Service, VercelSandbox } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Clock, Effect, Option } from "effect";
import { markHarnessTasksLost } from "#ai/harness/activity/index";
import { SANDBOX_STOPPED_SUMMARY } from "#exports/services/agentTasks";
import { CLEARED_SANDBOX_LEASES, markCodingCommandTerminal } from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { HarnessSessions } from "./harnessSessions";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];

const discardHarnessSession = Effect.fn("codingRuntime.discardHarnessSession")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const s3 = yield* S3Service;

  const backupKey = yield* db.memberAgentConversationHarnessSession
    .findUnique({ where: { conversationId }, select: { backupKey: true } })
    .pipe(Effect.map((session) => Option.fromNullable(session?.backupKey)));
  yield* Option.match(backupKey, {
    onNone: () => Effect.void,
    onSome: (key) => s3.deleteAgentAttachment(key),
  });
  yield* db.memberAgentConversationHarnessSession.deleteMany({ where: { conversationId } });
});

export const teardownCodingSandbox = Effect.fn("codingRuntime.teardownSandbox")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const runtime = yield* CodingSandboxRuntime;
  const vercel = yield* VercelSandbox;
  const harnessSessions = yield* HarnessSessions;

  const now = yield* Clock.currentTimeMillis;
  const sandbox = yield* db.memberAgentConversationCodingSandbox
    .findUnique({ where: { conversationId } })
    .pipe(Effect.map(Option.fromNullable));
  const conversation = yield* db.memberAgentConversation
    .findUnique({ where: { id: conversationId }, select: { deletedAt: true } })
    .pipe(Effect.map(Option.fromNullable));
  const conversationLive = Option.exists(conversation, ({ deletedAt }) => deletedAt === null);
  const retentionExpired = Option.exists(sandbox, ({ expiresAt }) => expiresAt.getTime() <= now);

  yield* discardHarnessSession(conversationId).pipe(
    Effect.when(() => !conversationLive || retentionExpired),
  );
  if (Option.isNone(sandbox) || sandbox.value.state === "Expired") return;

  yield* db.memberAgentConversationTask.updateMany({
    where: {
      conversationId,
      continuationState: { in: ["AwaitingCompletion", "Pending", "Claimed"] },
    },
    data: { continuationState: "Disabled" },
  });
  const activeCommands = yield* db.memberAgentConversationCodingCommand.findMany({
    where: { sandboxId: sandbox.value.id, state: { in: ACTIVE_COMMAND_STATES } },
    select: { id: true },
  });
  yield* Effect.forEach(
    activeCommands,
    ({ id }) => markCodingCommandTerminal({ commandId: id, state: "Cancelled" }),
    { discard: true },
  );
  yield* db.memberAgentConversationTask.updateMany({
    where: { conversationId, kind: "RepositorySetup", state: "Running" },
    data: {
      state: "Cancelled",
      finishedAt: new Date(yield* Clock.currentTimeMillis),
      summary: SANDBOX_STOPPED_SUMMARY,
    },
  });
  yield* markHarnessTasksLost(conversationId);
  yield* db.memberAgentConversationCodingPreview.updateMany({
    where: { sandboxId: sandbox.value.id, state: { in: ["Active", "WaitingForServer"] } },
    data: { state: "Unavailable" },
  });
  yield* harnessSessions.revokeRecallToken(conversationId).pipe(
    logAndIgnoreFailure({
      label: "Failed to revoke the recall token of a torn down sandbox",
      context: { conversationId },
    }),
    Effect.withSpan("codingRuntime.teardownSandbox.revokeRecallToken"),
  );
  yield* runtime.stopSandbox(sandbox.value.vercelSandboxName).pipe(Effect.ignore);
  yield* vercel
    .deleteSandbox(sandbox.value.vercelSandboxName)
    .pipe(Effect.catchTag("VercelSandboxNotFoundError", () => Effect.void));
  yield* db.memberAgentConversationCodingReviewSnapshot.deleteMany({
    where: { repository: { sandboxId: sandbox.value.id } },
  });
  yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { id: sandbox.value.id },
    data: { state: "Expired", ...CLEARED_SANDBOX_LEASES },
  });
});
