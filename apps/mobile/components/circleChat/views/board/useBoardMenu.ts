import type { NativeMenuItem } from "@/components/native/types";
import type { BoardColumn, BoardGroup, BoardItem, BoardTarget } from "./boardColumns";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { Array } from "effect";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { statusNativeIcon } from "@/components/circleChat/corrections/correctionMenuItems";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { boardColumns, boardMove, dropTargets } from "./boardColumns";

interface BoardMenuOptions {
  readonly teamId: string;
  readonly groups: ReadonlyArray<BoardGroup>;
}

interface MoveOptions {
  readonly item: BoardItem;
  readonly from: string;
  readonly to: BoardTarget;
}

interface LayoutMemo {
  key: string | null;
  columns: ReadonlyArray<BoardTarget>;
}

export const columnLabel = ({ label, phase }: Pick<BoardColumn, "label" | "phase">) =>
  label ?? phaseLabel(phase);

const layoutKey = (columns: ReadonlyArray<BoardTarget>) =>
  Array.map(columns, ({ key, label }) => `${key}\u0000${label ?? ""}`).join("\u0001");

export const boardLayoutCache = () => {
  const memo: LayoutMemo = { key: null, columns: [] };

  return (groups: ReadonlyArray<BoardGroup>) => {
    const columns = boardColumns(groups);
    const key = layoutKey(columns);

    if (memo.key === key) return memo.columns;

    memo.key = key;
    memo.columns = Array.map(columns, ({ key: column, phase, statusId, label }) => ({
      key: column,
      phase,
      statusId,
      label,
    }));

    return memo.columns;
  };
};

export const useBoardMenu = ({ teamId, groups }: BoardMenuOptions) => {
  const z = useZero();
  const router = useRouter();
  const writable = useCircleWritable();
  const [layoutOf] = useState(boardLayoutCache);
  const columns = layoutOf(groups);

  const open = useCallback(
    (postId: string) => router.push({ pathname: "/conversation/[id]", params: { id: postId } }),
    [router],
  );

  const move = useCallback(
    (options: MoveOptions) => {
      const next = boardMove(options);

      if (next === null) return;

      runReportedMutation(
        () =>
          z.mutate(
            mutators.circleChat.setStatus({
              teamId,
              postId: next.postId,
              phase: next.phase,
              circleStatusId: next.circleStatusId,
              changeId: createId(),
              correctionId: createId(),
            }),
          ),
        m.circle_chat_views_board_move_failed(),
      );
    },
    [teamId, z],
  );

  const itemsFor = useCallback(
    (item: BoardItem, from: string): ReadonlyArray<NativeMenuItem> => {
      const targets = writable ? dropTargets({ columns, item, from }) : [];
      const openItem: NativeMenuItem = {
        icon: "panel-right-open",
        label: m.circle_chat_stream_action_open_conversation(),
        onPress: () => open(item.card.postId),
      };

      if (targets.length === 0) return [openItem];

      return [
        { inline: true, label: "", submenu: [openItem] },
        {
          inline: true,
          label: m.circle_chat_views_board_move_to(),
          submenu: targets.map((to) => ({
            label: columnLabel(to),
            icon: statusNativeIcon({ phase: to.phase, icon: null }),
            onPress: () => move({ item, from, to }),
          })),
        },
      ];
    },
    [columns, writable, open, move],
  );

  return { open, itemsFor };
};
