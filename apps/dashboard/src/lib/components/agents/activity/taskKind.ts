import type { AgentTaskKind } from "@reintersect/database/browser";
import type { ConversationTask } from "./types";
import BotIcon from "@lucide/svelte/icons/bot";
import GithubIcon from "@lucide/svelte/icons/github";
import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
import { m } from "@reintersect/copy/messages";

export const TASK_KIND_ICONS: Readonly<Record<AgentTaskKind, typeof BotIcon>> = {
  Subagent: BotIcon,
  BackgroundCommand: SquareTerminalIcon,
  Command: SquareTerminalIcon,
  RepositorySetup: GithubIcon,
};

const TASK_KIND_NAMES: Readonly<Record<AgentTaskKind, () => string>> = {
  Subagent: () => m.agents_panel_subagent_label(),
  BackgroundCommand: () => m.agents_panel_activity_kind_background_command(),
  Command: () => m.agents_panel_activity_kind_command(),
  RepositorySetup: () => m.agents_panel_activity_kind_repository_setup(),
};

export const taskName = (task: Pick<ConversationTask, "kind" | "description">) =>
  task.description.trim() || TASK_KIND_NAMES[task.kind]();
