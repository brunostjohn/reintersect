import type { AgentTaskKind } from "@reintersect/database/browser";
import type { ActivityNavigation, ConversationTask, TaskAction, TaskActionKey } from "./types";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";

interface TaskActionsOptions {
  readonly navigation: ActivityNavigation | undefined;
  readonly task: Pick<ConversationTask, "id" | "kind">;
  readonly attachable?: boolean;
}

const ACTIVITY_NAVIGATION_KEY = Symbol("agent-activity-navigation");

const ACTIONS_BY_KIND: Readonly<Record<AgentTaskKind, ReadonlyArray<TaskActionKey>>> = {
  Subagent: ["openSubagent"],
  BackgroundCommand: ["showOutput"],
  Command: ["showOutput", "attachTerminal"],
  RepositorySetup: [],
  Monitor: ["showOutput"],
};

export const provideActivityNavigation = (navigation: ActivityNavigation) =>
  setContext(ACTIVITY_NAVIGATION_KEY, navigation);

export const useActivityNavigation = () =>
  getContext<ActivityNavigation | undefined>(ACTIVITY_NAVIGATION_KEY);

export const taskActions = ({ navigation, task, attachable = false }: TaskActionsOptions) =>
  Array.filterMap(
    Array.filter(ACTIONS_BY_KIND[task.kind], (key) => key !== "attachTerminal" || attachable),
    (key) =>
      Option.map(
        Option.fromNullable(navigation?.[key]),
        (navigate): TaskAction => ({ key, run: () => navigate(task.id) }),
      ),
  );
