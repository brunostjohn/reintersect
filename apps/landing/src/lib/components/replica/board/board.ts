import type { BoardCardDisplay, BoardColumnPhase } from "$lib/components/replica/types";

export interface BoardColumn {
  readonly phase: BoardColumnPhase;
  readonly cards: readonly BoardCardDisplay[];
  readonly count: number;
}

export const BOARD_PHASES: readonly BoardColumnPhase[] = [
  "discussing",
  "waiting",
  "agreed",
  "decided",
  "doing",
  "done",
];

export const boardColumns = (cards: readonly BoardCardDisplay[]) =>
  BOARD_PHASES.map((phase): BoardColumn => {
    const shown = cards.filter(({ card, progress }) => card.phase === phase && progress > 0);

    return { phase, cards: shown, count: shown.length };
  });

export const openingColumn = (columns: readonly BoardColumn[]) =>
  columns.find(({ count }) => count > 0) ?? columns[0];
