import type { ConversationTask, TaskPhase } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { useEffect } from "react";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { formatElapsed } from "./activityRows";
import { taskElapsedMs } from "./conversationTasks";

const SECOND_MS = 1000;

interface TaskElapsedProps {
  task: Pick<ConversationTask, "startedAt" | "finishedAt" | "updatedAt">;
  phase: TaskPhase;
}

export const TaskElapsed = ({ task, phase }: TaskElapsedProps) => {
  const [nowMs, setNowMs] = useRowOwnedState(Date.now());
  const ticking = phase === "running";
  const elapsedMs = taskElapsedMs({ task, phase, nowMs });

  useEffect(() => {
    if (!ticking) return;

    const timer = setTimeout(
      () => setNowMs(Date.now()),
      SECOND_MS - ((nowMs - task.startedAt) % SECOND_MS),
    );

    return () => clearTimeout(timer);
  }, [ticking, nowMs, task.startedAt, setNowMs]);

  if (elapsedMs < SECOND_MS) return null;

  return (
    <Text className="text-[12px] text-muted-foreground/70 tabular-nums leading-4">
      {formatElapsed(elapsedMs)}
    </Text>
  );
};
