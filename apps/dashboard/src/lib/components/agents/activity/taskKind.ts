import type { AgentTaskKind } from "@reintersect/database/browser";
import type { ConversationTask } from "./types";
import BotIcon from "@lucide/svelte/icons/bot";
import EyeIcon from "@lucide/svelte/icons/eye";
import GithubIcon from "@lucide/svelte/icons/github";
import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
import { m } from "@reintersect/copy/messages";
import { sentenceCase } from "$lib/components/agents/harness/harnessStepActivity";

export const TASK_KIND_ICONS: Readonly<Record<AgentTaskKind, typeof BotIcon>> = {
  Subagent: BotIcon,
  BackgroundCommand: SquareTerminalIcon,
  Command: SquareTerminalIcon,
  RepositorySetup: GithubIcon,
  Monitor: EyeIcon,
};

const TASK_KIND_NAMES: Readonly<Record<AgentTaskKind, () => string>> = {
  Subagent: () => m.agents_panel_subagent_label(),
  BackgroundCommand: () => m.agents_panel_activity_kind_background_command(),
  Command: () => m.agents_panel_activity_kind_command(),
  RepositorySetup: () => m.agents_panel_activity_kind_repository_setup(),
  Monitor: () => m.agents_panel_activity_kind_monitor(),
};

export const taskName = (task: Pick<ConversationTask, "kind" | "description">) => {
  const description = task.description.trim();

  if (description === "") return TASK_KIND_NAMES[task.kind]();

  return task.kind === "Monitor"
    ? m.agents_panel_activity_watching({ description: sentenceCase(description) })
    : description;
};
