import type { ShellDisplay } from "$lib/components/replica/types";
import type { PersonId } from "$lib/story/types";
import { BOARD, PEOPLE } from "$lib/story/fixtures";

export const DEFAULT_VIEWER: PersonId = "maya";

export const SIDEBAR_WIDTH_PX = 288;

export const PANE_WIDTH_PX = 446;

export const CIRCLE_MEMBERS = Object.values(PEOPLE);

export const viewerOf = (shell: ShellDisplay) => shell.viewer ?? DEFAULT_VIEWER;

export const waitingOnYouCount = (shell: ShellDisplay) => {
  if (shell.waitingOnYou !== undefined) return shell.waitingOnYou;
  if (shell.circle !== "product") return 0;

  return BOARD.filter((card) => card.waitingOn === viewerOf(shell)).length;
};

const WEEK_MINUTES = 7 * 24 * 60;

export const thingsThisWeek = (shell: ShellDisplay) =>
  shell.circle === "product" ? BOARD.filter((card) => card.minutesAgo < WEEK_MINUTES).length : 0;

export const lensOpacity = (shell: ShellDisplay) => {
  const toward = Math.min(1, Math.max(0, shell.lensProgress));

  return shell.lens === "board"
    ? { chat: 1 - toward, board: toward }
    : { chat: toward, board: 1 - toward };
};
