import { type AgentCodingCommandState, PrismaService } from "@reintersect/database";
import { VercelSandbox } from "@reintersect/effect/services";
import { Clock, Effect, Option } from "effect";
import { SANDBOX_STOPPED_SUMMARY } from "#exports/services/agentTasks";
import { markCodingCommandTerminal } from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];

export const teardownCodingSandbox = Effect.fn("codingRuntime.teardownSandbox")(function* (
  conversationId: string,
) {
  const db = yield* PrismaService;
  const runtime = yield* CodingSandboxRuntime;
  const vercel = yield* VercelSandbox;

  const sandbox = yield* db.memberAgentConversationCodingSandbox
    .findUnique({ where: { conversationId } })
    .pipe(Effect.map(Option.fromNullable));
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
  yield* db.memberAgentConversationCodingPreview.updateMany({
    where: { sandboxId: sandbox.value.id, state: { in: ["Active", "WaitingForServer"] } },
    data: { state: "Unavailable" },
  });
  yield* runtime.stopSandbox(sandbox.value.vercelSandboxName).pipe(Effect.ignore);
  yield* vercel
    .deleteSandbox(sandbox.value.vercelSandboxName)
    .pipe(Effect.catchTag("VercelSandboxNotFoundError", () => Effect.void));
  yield* db.memberAgentConversationCodingSandbox.updateMany({
    where: { id: sandbox.value.id },
    data: { state: "Expired", previewIdleUntil: null, previewGatewayOrigin: null },
  });
});
