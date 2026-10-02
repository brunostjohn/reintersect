import type { AgentActivitySource } from "$lib/analytics/types";
import type { ActivityNavigation } from "$lib/components/agents/activity/types";
import type { ActivityNavigatorOptions } from "./types.ts";
import { getContext, setContext } from "svelte";
import { provideActivityNavigation } from "$lib/components/agents/activity/activityNavigation";

const ACTIVITY_NAVIGATOR_KEY = Symbol("agent-activity-navigator");

export class ActivityNavigator {
  readonly #options: ActivityNavigatorOptions;

  constructor(options: ActivityNavigatorOptions) {
    this.#options = options;
  }

  get enabled() {
    return this.#options.enabled();
  }

  openSubagent(taskId: string, source: AgentActivitySource) {
    const task = this.#options.task(taskId);

    this.#options.panel.openSubagent({ taskId, description: task?.description ?? "", source });
  }

  showOutput(taskId: string, source: AgentActivitySource) {
    this.#options.panel.openActivity({ source, taskId });
  }

  attachTerminal(taskId: string) {
    const task = this.#options.task(taskId);

    if (task?.commandId) {
      this.#options.panel.openCommandTerminal({
        commandId: task.commandId,
        command: task.description,
      });
    }
  }

  stepNavigation(source: AgentActivitySource): ActivityNavigation {
    const enabled = () => this.enabled;
    const openSubagent = (taskId: string) => this.openSubagent(taskId, source);
    const showOutput = (taskId: string) => this.showOutput(taskId, source);
    const attachTerminal = (taskId: string) => this.attachTerminal(taskId);

    return {
      get openSubagent() {
        return enabled() ? openSubagent : undefined;
      },
      get showOutput() {
        return enabled() ? showOutput : undefined;
      },
      get attachTerminal() {
        return enabled() ? attachTerminal : undefined;
      },
    };
  }
}

export const provideActivityNavigator = (activityNavigator: ActivityNavigator) => {
  setContext(ACTIVITY_NAVIGATOR_KEY, activityNavigator);
  provideActivityNavigation(activityNavigator.stepNavigation("transcript"));

  return activityNavigator;
};

export const useActivityNavigator = () =>
  getContext<ActivityNavigator | undefined>(ACTIVITY_NAVIGATOR_KEY);

export const provideActivitySource = (source: AgentActivitySource) => {
  const activityNavigator = useActivityNavigator();

  if (activityNavigator !== undefined) {
    provideActivityNavigation(activityNavigator.stepNavigation(source));
  }
};
