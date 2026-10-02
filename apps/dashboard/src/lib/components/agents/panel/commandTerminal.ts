import type { AttachableCommand } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { clampTabTitle } from "./tabTitles.ts";

export const canAttachCommandTerminal = ({ interactive, state }: AttachableCommand) =>
  interactive && state === "Running";

export const commandTerminalTitle = (command: string) =>
  clampTabTitle({ text: command, fallback: m.agents_panel_terminal_label() });
