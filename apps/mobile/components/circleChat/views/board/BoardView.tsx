import type { CircleChatBoardRow } from "@reintersect/zero";
import type { StatusChip } from "@/components/chat/model/types";
import type { CircleViewScope } from "@/components/circleChat/views/shared/CircleViewPane";
import type { BoardItem, BoardPhase, PhaseRow } from "./boardColumns";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { memo, useMemo, useState } from "react";
import { View } from "react-native";
import { rowItemCache } from "@/components/circleChat/views/shared/rowItemCache";
import { StatusWhySheet } from "@/components/circleChat/views/shared/StatusWhySheet";
import { useConversationPublicLinks } from "@/components/circleChat/views/shared/useConversationPublicLinks";
import { useViewClock } from "@/components/circleChat/views/shared/useViewClock";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { ViewList } from "@/components/circleChat/views/shared/ViewList";
import {
  CircleViewPlaceholder,
  ViewLoadError,
} from "@/components/circleChat/views/shared/ViewMessage";
import { useMyMemberId } from "@/lib/member";
import { BoardCard } from "./BoardCard";
import { BoardPhasePicker } from "./BoardPhasePicker";
import { boardGroups, boardItem, boardStatuses, openingPhase, phaseRows } from "./boardColumns";
import { columnLabel, useBoardMenu } from "./useBoardMenu";

interface ColumnHeadingProps {
  phase: BoardPhase;
  label: string | null;
  count: number;
}

const ColumnHeadingView = ({ phase, label, count }: ColumnHeadingProps) => (
  <View accessibilityRole="header" className="h-9 flex-row items-center gap-1.5 px-1">
    <StatusGlyph phase={phase} />
    <Text numberOfLines={1} className="min-w-0 shrink font-medium text-[13px] text-foreground">
      {columnLabel({ label, phase })}
    </Text>
    <Text className="shrink-0 text-muted-foreground text-xs tabular-nums">{count}</Text>
  </View>
);

const ColumnHeading = memo(ColumnHeadingView);

const rowGap = (row: PhaseRow) => (row.kind === "card" && row.closesColumn ? "pb-3" : "pb-1.5");

const NO_ROWS: ReadonlyArray<PhaseRow> = [];

const BOARD_CARD_ESTIMATE = 96;
const BOARD_HEADING_ESTIMATE = 42;

const boardRowEstimate = (row: PhaseRow) =>
  row.kind === "heading" ? BOARD_HEADING_ESTIMATE : undefined;

export interface BoardViewProps {
  scope: CircleViewScope;
}

export const BoardView = ({ scope }: BoardViewProps) => {
  const { teamId, teamSlug } = scope;
  const viewerId = useMyMemberId();
  const [rows, rowsDetails] = useQuery(queries.circleChat.board({ teamId }));
  const [statusRows] = useQuery(queries.circleChat.statuses({ teamId }));
  const [picked, setPicked] = useState<BoardPhase>();
  const [why, setWhy] = useState<StatusChip | null>(null);
  const [itemOf] = useState(() => rowItemCache<CircleChatBoardRow, BoardItem>());
  const now = useViewClock(rows);
  const publicLinks = useConversationPublicLinks(teamId);
  const groups = useMemo(() => {
    const key = `${viewerId}:${teamSlug}:${now}`;

    return boardGroups({
      items: Array.map(rows, (row) =>
        itemOf({ row, key, build: (source) => boardItem(source, { viewerId, teamSlug, now }) }),
      ),
      statuses: boardStatuses(rows, statusRows),
    });
  }, [itemOf, rows, statusRows, viewerId, teamSlug, now]);
  const { itemsFor, open } = useBoardMenu({ teamId, groups });
  const cardActions = useMemo(
    () => ({ menuItems: itemsFor, open, status: setWhy }),
    [itemsFor, open],
  );
  const cardData = useMemo(
    () => ({ now, publicLinks, cardActions }),
    [now, publicLinks, cardActions],
  );
  const phase = picked ?? openingPhase(groups);
  const group = Option.getOrUndefined(Array.findFirst(groups, (entry) => entry.phase === phase));
  const items = useMemo(() => (group === undefined ? NO_ROWS : phaseRows(group)), [group]);
  const ready = rows.length > 0;

  const retry = () => {
    if (rowsDetails.type === "error") rowsDetails.retry();
  };

  const emptyBoard = () => {
    if (rowsDetails.type === "error") {
      return <ViewLoadError message={m.circle_chat_views_board_load_failed()} onRetry={retry} />;
    }

    return rowsDetails.type === "complete" ? <CircleViewPlaceholder view="board" /> : null;
  };

  return (
    <>
      <ViewList
        testID="circleBoard"
        label={m.circle_chat_shell_nav_board()}
        items={items}
        keyOf={(row) => row.key}
        typeOf={(row) => row.kind}
        estimatedItemSize={BOARD_CARD_ESTIMATE}
        estimateOf={boardRowEstimate}
        extraData={cardData}
        header={
          ready ? (
            <BoardPhasePicker groups={groups} phase={phase} onSelect={setPicked} />
          ) : undefined
        }
        empty={
          ready ? (
            <Text className="mt-1 px-4 py-6 text-center text-[13px] text-muted-foreground leading-5">
              {m.circle_chat_views_board_phase_empty()}
            </Text>
          ) : (
            emptyBoard()
          )
        }
        renderItem={(row) => (
          <View className={cn("px-3", rowGap(row))}>
            {row.kind === "heading" ? (
              <ColumnHeading
                phase={row.column.phase}
                label={row.column.label}
                count={row.column.items.length}
              />
            ) : (
              <BoardCard
                item={row.item}
                from={row.column.key}
                publicLink={publicLinks(row.item.card.postId)}
                now={now}
                actions={cardActions}
              />
            )}
          </View>
        )}
      />
      <StatusWhySheet status={why} onClose={() => setWhy(null)} />
    </>
  );
};
