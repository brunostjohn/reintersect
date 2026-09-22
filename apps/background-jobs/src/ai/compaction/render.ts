import type { AgentTaskSnapshot } from "#ai/tools/coding/schemas";
import { Array, pipe } from "effect";
import { AGENT_TASK_SNAPSHOT_KIND_LABELS } from "#exports/services/agentTasks";

const BLOCK_SEPARATOR = "\n\n";

const COMPACTED_CONTEXT_PREAMBLE = `The conversation before this point outgrew the context window and was compacted. Everything earlier was replaced by the summary below, which you wrote from the full transcript, followed by the user's earlier messages kept verbatim. Treat this block as your own memory of the conversation: continue the work from this state, do not restart or redo completed work, and do not mention the compaction to the user.`;

const RETAINED_MESSAGES_HEADING = "## Earlier user messages, verbatim, oldest first";

const RUNNING_TASKS_HEADING = "## Running tasks";

const RUNNING_TASKS_GUIDANCE =
  "These background tasks were still running when this summary was written. Their results are not in the summary: call AwaitTasks with these ids (or CheckTasks once) before relying on them.";

export interface RenderCompactionBodyOptions {
  readonly summary: string;
  readonly retainedUserMessages: readonly string[];
  readonly runningTasks: readonly AgentTaskSnapshot[];
}

const retainedMessageBlock = (text: string, index: number) =>
  `<user_message index="${index + 1}">\n${text}\n</user_message>`;

const runningTaskLine = ({ taskId, kind, description, startedAt }: AgentTaskSnapshot) =>
  `- ${taskId} · ${AGENT_TASK_SNAPSHOT_KIND_LABELS[kind]} · ${description} · started ${startedAt}`;

export const renderCompactionBody = ({
  summary,
  retainedUserMessages,
  runningTasks,
}: RenderCompactionBodyOptions) =>
  pipe(
    [
      COMPACTED_CONTEXT_PREAMBLE,
      `## Summary\n${summary.trim()}`,
      ...(Array.isEmptyReadonlyArray(retainedUserMessages)
        ? []
        : [
            [
              RETAINED_MESSAGES_HEADING,
              ...Array.map(retainedUserMessages, retainedMessageBlock),
            ].join(BLOCK_SEPARATOR),
          ]),
      ...(Array.isEmptyReadonlyArray(runningTasks)
        ? []
        : [
            [
              RUNNING_TASKS_HEADING,
              RUNNING_TASKS_GUIDANCE,
              ...Array.map(runningTasks, runningTaskLine),
            ].join("\n"),
          ]),
    ],
    Array.join(BLOCK_SEPARATOR),
  );
