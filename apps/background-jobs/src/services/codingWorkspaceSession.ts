import type { MemberAgentConversationCodingSandbox } from "@reintersect/database";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { PREVIEW_MAX_SESSION_MS } from "@reintersect/effect/previewUrls";
import { Effect } from "effect";
import { markCodingCommandTerminal } from "#exports/services/codingRuntime";

export const synchronizeCodingRuntimeSession = Effect.fn(
  "codingWorkspace.synchronizeRuntimeSession",
)(function* (row: MemberAgentConversationCodingSandbox, wrapper: VercelSandboxInstance) {
  const db = yield* PrismaService;

  const session = yield* wrapper.runtimeSession;
  if (row.runtimeSessionId !== session.id) {
    const interrupted = yield* db.memberAgentConversationCodingCommand.findMany({
      where: {
        sandboxId: row.id,
        vercelSessionId: { not: session.id },
        state: { in: ["Queued", "Running"] },
      },
      select: { id: true },
    });
    yield* Effect.forEach(
      interrupted,
      ({ id }) => markCodingCommandTerminal({ commandId: id, state: "Lost" }),
      { discard: true },
    );
    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.memberAgentConversationCodingPreview.updateMany({
          where: { sandboxId: row.id, state: { in: ["Active", "WaitingForServer"] } },
          data: { state: "Unavailable" },
        });
        yield* db.memberAgentConversationCodingSandbox.update({
          where: { id: row.id },
          data: {
            runtimeSessionId: session.id,
            previewMaxUntil: new Date(session.createdAt.getTime() + PREVIEW_MAX_SESSION_MS),
            previewIdleUntil: null,
            previewGatewayOrigin: null,
            terminalIdleUntil: null,
          },
        });
      }),
    );
  }
});
