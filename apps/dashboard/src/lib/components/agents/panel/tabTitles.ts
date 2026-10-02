import { m } from "@reintersect/copy/messages";
import { PANEL_TAB_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";

const WHITESPACE_RUN = /\s+/gu;

export interface ClampTabTitleOptions {
  readonly text: string;
  readonly fallback: string;
}

export const clampTabTitle = ({ text, fallback }: ClampTabTitleOptions) => {
  const line = text.replace(WHITESPACE_RUN, " ").trim();

  if (line.length === 0) return fallback;
  if (line.length <= PANEL_TAB_TITLE_MAX_LENGTH) return line;

  return m.agents_panel_truncated_title({
    title: line.slice(0, PANEL_TAB_TITLE_MAX_LENGTH - 1).trimEnd(),
  });
};

export const subagentTabTitle = (description: string) =>
  clampTabTitle({ text: description, fallback: m.agents_panel_subagent_label() });
