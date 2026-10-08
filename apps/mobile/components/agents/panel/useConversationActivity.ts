import type { ConversationActivity, ConversationTask } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { getAgentConversationOpenQueries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useMemo } from "react";
import {
  mergeConversationTasks,
  tasksByHarnessAgentId,
  tasksById,
  tasksByToolCallId,
} from "./conversationTasks";

const TASKS_TTL = "5m";

const NO_TASKS: ReadonlyArray<ConversationTask> = [];

export interface ConversationActivityOptions {
  readonly conversationId: string;
  readonly turnLive: boolean;
  readonly enabled: boolean;
}

export const useConversationActivity = ({
  conversationId,
  turnLive,
  enabled,
}: ConversationActivityOptions): ConversationActivity => {
  const open =
    enabled && conversationId !== ""
      ? getAgentConversationOpenQueries({ conversationId, activity: true })
      : undefined;
  const [recent, recentDetails] = useQuery(open?.tasks, { ttl: TASKS_TTL });
  const [running, runningDetails] = useQuery(open?.runningTasks, { ttl: TASKS_TTL });
  const lookups = useMemo(() => {
    const tasks = mergeConversationTasks(recent ?? NO_TASKS, running ?? NO_TASKS);

    return {
      tasks,
      byId: tasksById(tasks),
      byToolCallId: tasksByToolCallId(tasks),
      byHarnessAgentId: tasksByHarnessAgentId(tasks),
    };
  }, [recent, running]);

  return {
    tasks: lookups.tasks,
    loading: recentDetails.type === "unknown" || runningDetails.type === "unknown",
    failed: recentDetails.type === "error" || runningDetails.type === "error",
    turnLive,
    retry: () => {
      if (recentDetails.type === "error") recentDetails.retry();
      if (runningDetails.type === "error") runningDetails.retry();
    },
    byId: (taskId) => lookups.byId.get(taskId),
    byToolCallId: (toolCallId) => lookups.byToolCallId.get(toolCallId),
    agentTask: (agentIds) =>
      Option.getOrUndefined(
        Array.findFirst(agentIds, (agentId) =>
          Option.fromNullable(lookups.byHarnessAgentId.get(agentId)),
        ),
      ),
  };
};
