import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { isFailed, isKnown } from "./queryState";

interface CircleAgentNotesOptions {
  readonly teamId: string | undefined;
  readonly connected: boolean;
}

export const useCircleAgentNotes = (options: () => CircleAgentNotesOptions) => {
  const query = useZeroQuery(() => {
    const { teamId } = options();

    return teamId === undefined ? undefined : queries.circleAgentNotepad.circleNotes({ teamId });
  });

  const rows = $derived(query.stale ? [] : (query.current ?? []));
  const notes = $derived(
    options().connected ? Array.filter(rows, ({ audience }) => audience === "circle") : rows,
  );
  const settled = $derived(isKnown(query));
  const failed = $derived(isFailed(query) && rows.length === 0);

  return {
    get settled() {
      return settled;
    },
    get failed() {
      return failed;
    },
    get notes() {
      return notes;
    },
  };
};

export type CircleAgentNotesState = ReturnType<typeof useCircleAgentNotes>;
