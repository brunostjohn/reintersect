import type { BoardColumn, BoardGroup, BoardItem } from "./boardColumns";
import type { CarriedCard } from "./boardDrag";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { tick } from "svelte";
import { useZeroMutation } from "$lib/components/zero";
import { boardColumns, boardMove, findBoardItem } from "./boardColumns";
import { laneDropState, laneEntries, slotLane } from "./boardDrag";
import { cardIn, whenRendered } from "./boardDragDom";
import { useBoardPointerDrag } from "./boardPointerDrag.svelte";

interface BoardInteractionsOptions {
  readonly teamId: () => string;
  readonly groups: () => ReadonlyArray<BoardGroup>;
  readonly draggable: () => boolean;
}

interface MoveOptions {
  readonly item: BoardItem;
  readonly from: string;
  readonly to: BoardColumn;
}

interface Landing {
  readonly postId: string;
  readonly lane: string;
  readonly height: number | null;
}

export const useBoardInteractions = ({ teamId, groups, draggable }: BoardInteractionsOptions) => {
  const setStatus = useZeroMutation(() => ({
    mutator: mutators.circleChat.setStatus,
    errorMessage: m.circle_chat_views_board_move_failed(),
  }));

  const commit = (options: MoveOptions) => {
    const next = boardMove(options);

    if (next === null) return false;

    void setStatus.mutate({
      teamId: teamId(),
      postId: next.postId,
      phase: next.phase,
      circleStatusId: next.circleStatusId,
      changeId: createId(),
      correctionId: createId(),
    });

    return true;
  };

  const pointer = useBoardPointerDrag({ groups, enabled: draggable, ondrop: commit });

  let landing = $state.raw<Landing | null>(null);

  const dragged = $derived.by(() => {
    const { drag } = pointer;

    return drag === null ? null : (findBoardItem(groups(), drag.postId)?.item ?? null);
  });
  const slot = $derived.by(() => {
    const { drag } = pointer;

    if (drag === null || dragged === null) return null;

    return slotLane({ drag, item: dragged, columns: boardColumns(groups()) });
  });

  const carried = $derived.by((): CarriedCard | null => {
    const { drag } = pointer;

    if (drag !== null) return { postId: drag.postId, height: drag.height };
    if (landing === null || landing.height === null) return null;

    return { postId: landing.postId, height: landing.height };
  });

  const move = (options: MoveOptions) => {
    const { postId } = options.item.card;
    const height = cardIn(options.from, postId)?.offsetHeight ?? null;

    if (!commit(options)) return;

    const landed = { postId, lane: options.to.key, height };

    landing = landed;
    void tick().then(() =>
      whenRendered(
        () => cardIn(landed.lane, postId)?.querySelector<HTMLElement>("a[href]") ?? null,
        (link) => {
          link?.focus();
          if (landing === landed) landing = null;
        },
      ),
    );
  };

  return {
    surface: pointer.surface,
    wheel: pointer.wheel,
    move,
    get dragging() {
      return pointer.drag !== null;
    },
    get carried() {
      return carried;
    },
    entries: (column: BoardColumn) =>
      laneEntries({ column, drag: pointer.drag, item: dragged, slotLane: slot }),
    dropState: (column: Pick<BoardColumn, "key" | "phase">) =>
      laneDropState({ drag: pointer.drag, item: dragged, column }),
    reveal: (column: Pick<BoardColumn, "key">) => {
      const { drag } = pointer;

      if (drag !== null)
        return drag.phase === "settling" && slot === column.key ? drag.postId : null;

      return landing?.lane === column.key ? landing.postId : null;
    },
  };
};

export type BoardInteractions = ReturnType<typeof useBoardInteractions>;
