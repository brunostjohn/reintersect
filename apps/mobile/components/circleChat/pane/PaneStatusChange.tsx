import type { StatusHistoryItem } from "@/components/chat/model/cardTypes";
import type { PaneAgreement } from "./paneRows";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { clockTime } from "@/lib/calendarTime";
import { usePaneActions } from "./paneContext";
import { agreedStatementFor, renewsAgreement } from "./paneRows";

const LINE_CLASS = "text-[13px] text-muted-foreground leading-5";

export interface PaneStatusChangeProps {
  item: StatusHistoryItem;
  agreement: PaneAgreement | null;
}

export const PaneStatusChange = ({ item, agreement }: PaneStatusChangeProps) => {
  const { onWhy } = usePaneActions();
  const renewed = renewsAgreement(item);
  const label = renewed
    ? m.circle_chat_pane_status_new_agreement()
    : m.circle_chat_pane_status_moved({ status: statusChipLabel(item.status) });
  const statement = renewed ? agreedStatementFor(item, agreement) : null;

  return (
    <View className="min-w-0 px-4 py-1.5" testID={`paneStatusChange-${item.status.phase}`}>
      <View className="min-w-0 flex-row items-center gap-3">
        <View className="w-8 shrink-0 items-center">
          <StatusGlyph phase={item.status.phase} />
        </View>
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Pressable
            accessibilityRole="button"
            accessibilityHint={m.circle_chat_pane_status_change_why()}
            hitSlop={6}
            onPress={() =>
              onWhy({
                label: m.circle_chat_pane_status_change_why(),
                status: item.status,
                cited: item.status.why,
              })
            }
            className="min-w-0 shrink active:opacity-70"
          >
            <Text numberOfLines={1} className={LINE_CLASS}>
              {label}
            </Text>
          </Pressable>
          <Text importantForAccessibility="no" accessibilityElementsHidden className={LINE_CLASS}>
            ·
          </Text>
          <Text className={`${LINE_CLASS} shrink-0 tabular-nums`}>
            {clockTime(item.status.changedAt)}
          </Text>
        </View>
      </View>
      {statement === null ? null : (
        <Text numberOfLines={2} className="ms-11 text-[13px] text-foreground/80 leading-5">
          {statement}
        </Text>
      )}
    </View>
  );
};
