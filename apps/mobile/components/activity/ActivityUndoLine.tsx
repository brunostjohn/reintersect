import type { ActivityLastAction, ActivityLastActionKind } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Button, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Check } from "lucide-react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { presenceRiseIn, presenceSinkOut } from "@/components/native/presenceMotion";

export const ACTIVITY_UNDO_LINE_HEIGHT = 44;

export const ACTIVITY_UNDO_LINE_GAP = 8;

const UNDO_HIT_SLOP = { top: 6, bottom: 6, left: 4, right: 6 } as const;

const LAST_ACTION_LABELS: Readonly<Record<ActivityLastActionKind, () => string>> = {
  deleted: m.activity_deleted,
  markedAllRead: m.activity_marked_all_read,
  deletedAllRead: m.activity_deleted_all_read,
  done: m.common_actions_done,
  snoozed: m.activity_snoozed,
  dropped: m.dm_extras_promise_dropped,
};

const SURFACE_STYLE = {
  borderCurve: "continuous",
  boxShadow: "0 6px 20px rgba(0, 0, 0, 0.12)",
} as const;

export interface ActivityUndoLineProps {
  last: ActivityLastAction;
  bottom: number;
  onUndo: () => void;
}

const useUndoTitle = ({ title, bulkId }: ActivityLastAction) => {
  const [bulk] = useQuery(bulkId !== null && queries.activity.bulkAction({ id: bulkId }));

  if (bulkId === null) return title;
  if (bulk === undefined || bulk.id !== bulkId) return "";

  return bulk.skipped > 0
    ? m.activity_bulk_count_kept({ count: bulk.affected, kept: bulk.skipped })
    : m.activity_bulk_count({ count: bulk.affected });
};

export const ActivityUndoLine = ({ last, bottom, onUndo }: ActivityUndoLineProps) => {
  const reduceMotion = useReducedMotion();
  const title = useUndoTitle(last);

  return (
    <Animated.View
      entering={presenceRiseIn(reduceMotion)}
      exiting={presenceSinkOut(reduceMotion)}
      pointerEvents="box-none"
      className="absolute inset-x-0 items-center px-4"
      style={{ bottom: bottom + ACTIVITY_UNDO_LINE_GAP }}
    >
      <Animated.View
        testID="activityUndoLine"
        accessibilityRole="alert"
        className="max-w-full flex-row items-center gap-2 rounded-[22px] border border-border bg-popover pr-1.5 pl-4"
        style={[SURFACE_STYLE, { minHeight: ACTIVITY_UNDO_LINE_HEIGHT }]}
      >
        <Icon icon={Check} size={14} tone="secondary" />
        <Text numberOfLines={1} className="min-w-0 shrink text-muted-foreground text-xs">
          {LAST_ACTION_LABELS[last.kind]()}
          {title === "" ? null : (
            <Text className="text-foreground/80 text-xs">{` · ${title}`}</Text>
          )}
        </Text>
        <Button
          testID="activityUndo"
          variant="ghost"
          size="sm"
          className="min-h-8 px-2.5"
          hitSlop={UNDO_HIT_SLOP}
          onPress={onUndo}
        >
          <Text className="text-[13px]">{m.common_actions_undo()}</Text>
        </Button>
      </Animated.View>
    </Animated.View>
  );
};
