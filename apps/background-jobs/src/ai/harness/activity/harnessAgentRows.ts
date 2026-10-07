import type { AgentTaskState } from "@reintersect/database";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";

const ENDED_TASK_STATES: AgentTaskState[] = ["Completed", "Failed", "Cancelled", "Lost"];

interface FindHarnessAgentTaskOptions {
  readonly conversationId: string;
  readonly harnessAgentId: string;
}

export const findHarnessAgentTask = Effect.fn("harness.activity.findAgentTask")(function* ({
  conversationId,
  harnessAgentId,
}: FindHarnessAgentTaskOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "conversation.id": conversationId });

  const row = yield* db.memberAgentConversationTask.findFirst({
    where: { conversationId, harnessAgentId, kind: "Subagent" },
    orderBy: { startedAt: "desc" },
    select: { id: true, state: true, finishedAt: true },
  });

  return Option.fromNullable(row);
});

export const reviveHarnessTask = Effect.fn("harness.activity.reviveTask")(function* (
  rowId: string,
) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { id: rowId, state: { in: ENDED_TASK_STATES } },
    data: { state: "Running", finishedAt: null },
  });
});

interface LinkHarnessAgentOptions {
  readonly rowId: string;
  readonly harnessAgentId: string;
}

export const linkHarnessAgent = Effect.fn("harness.activity.linkAgent")(function* ({
  rowId,
  harnessAgentId,
}: LinkHarnessAgentOptions) {
  const db = yield* PrismaService;

  yield* db.memberAgentConversationTask.updateMany({
    where: { id: rowId, harnessAgentId: null },
    data: { harnessAgentId },
  });
});
