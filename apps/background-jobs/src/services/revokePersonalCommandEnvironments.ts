import { type AgentCodingCommandState, PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import {
  appendCodingSystemEvent,
  disableCodingCommandContinuation,
  markCodingCommandTerminal,
} from "#exports/services/codingRuntime";
import { CodingSandboxRuntime } from "#exports/services/codingSandboxRuntime";
import { CodingRuntimeScheduling } from "#services/codingRuntimeScheduling";

const ACTIVE_COMMAND_STATES: AgentCodingCommandState[] = ["Queued", "Running"];

export const revokePersonalCommandEnvironments = Effect.fn(
  "codingRuntime.revokePersonalCommandEnvironments",
)(function* (conversationId: string) {
  const db = yield* PrismaService;
  const runtime = yield* CodingSandboxRuntime;
  const scheduling = yield* Effect.serviceOption(CodingRuntimeScheduling);

  const commands = yield* db.memberAgentConversationCodingCommand.findMany({
    where: {
      personalEnvironmentIncluded: true,
      state: { in: ACTIVE_COMMAND_STATES },
      sandbox: { conversationId },
    },
  });

  yield* Effect.forEach(
    commands,
    (command) =>
      Effect.gen(function* () {
        const sandboxRow = yield* db.memberAgentConversationCodingSandbox.findUnique({
          where: { id: command.sandboxId },
          select: { vercelSandboxName: true },
        });
        const sandboxName = yield* Option.fromNullable(sandboxRow?.vercelSandboxName);
        yield* disableCodingCommandContinuation(command.id);
        yield* runtime.stopCommand({
          sandboxName,
          commandId: command.vercelCommandId,
        });

        const transitioned = yield* markCodingCommandTerminal({
          commandId: command.id,
          state: "Cancelled",
        });

        yield* Option.match(scheduling, {
          onNone: () => Effect.void,
          onSome: (service) =>
            service.scheduleContinuation(command.id).pipe(Effect.when(() => transitioned)),
        });
      }).pipe(Effect.scoped),
    { concurrency: 2, discard: true },
  );

  yield* appendCodingSystemEvent({
    conversationId,
    kind: "coding-personal-environment-revoked",
    summary:
      "Commands using personal environment variables were stopped because this conversation was shared. Personal environment variables are no longer injected here.",
  }).pipe(Effect.when(() => commands.length > 0));
});
