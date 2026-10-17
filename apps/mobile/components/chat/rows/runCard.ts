import type { ChatMessageRow, RunCard, RunCardState } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { findAgentBlocks } from "@reintersect/tiptap/isomorphic";
import { Array } from "effect";

const RUN_STATE_LABELS: Record<RunCardState, () => string> = {
  queued: m.circles_run_starting,
  running: m.common_status_running,
  needsInput: m.circles_run_needs_answer,
  succeeded: m.mobile_conversation_agent_run_finished,
  failed: m.common_status_failed,
  stopped: m.agents_activity_command_status_stopped,
};

export const runStateLabel = (state: RunCardState) => RUN_STATE_LABELS[state]();

export const runCardNeeded = ({
  run,
  sourceContent,
}: Pick<ChatMessageRow, "run" | "sourceContent">) =>
  run !== null &&
  !Array.some(
    findAgentBlocks(sourceContent),
    (block) => block.kind === "run" && block.id === run.runId,
  );

export const chatRunRoute = ({ runId }: Pick<RunCard, "runId">) => `/agent/${runId}` as const;
