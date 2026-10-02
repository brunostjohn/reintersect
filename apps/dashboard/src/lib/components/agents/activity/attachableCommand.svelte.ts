import type { ConversationTask } from "./types";
import { queries } from "@reintersect/zero";
import { canAttachCommandTerminal } from "$lib/components/agents/panel/commandTerminal";
import { useZeroQuery } from "$lib/components/zero";

type AttachCandidate = Pick<ConversationTask, "kind" | "state" | "commandId" | "conversationId">;

const commandTarget = (task: AttachCandidate | undefined) =>
  task?.kind === "Command" && task.state === "Running" && task.commandId !== null
    ? { conversationId: task.conversationId, commandId: task.commandId }
    : undefined;

export const useAttachableCommand = (task: () => AttachCandidate | undefined) => {
  const command = useZeroQuery(() => {
    const target = commandTarget(task());

    return target === undefined ? undefined : queries.ai.codingCommand(target);
  });

  return {
    get current() {
      return command.current !== undefined && canAttachCommandTerminal(command.current);
    },
  };
};
