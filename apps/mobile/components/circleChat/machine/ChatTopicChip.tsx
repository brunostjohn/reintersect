import type { ChatMessageRow } from "@/components/chat/model/types";
import type { ChatRowChip } from "@/components/chat/rows/types";
import type { ArrivalLedger } from "./machineArrivals";
import type { ChatFocus, MachineActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { MATERIALISE_MS } from "@/components/chat/model/chatArrival";
import { showsStatus, statusChipLabel } from "@/components/chat/rows/statusChipLabel";
import { phaseToneColor, statusIconOf } from "@/components/chat/rows/statusVisuals";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { CHIP_FROM_SCALE } from "./machineMotion";
import { useArrivalProgress } from "./useArrivalProgress";
import { useConversationFocused } from "./useChatFocus";

const STATUS_GLYPH_SIZE = 12;
const TOPIC_ORIGIN = { transformOrigin: "left" };
const LINE_ORIGIN = { transformOrigin: "right" };

export interface ChatTopicChipProps {
  row: ChatMessageRow;
  chip: ChatRowChip;
  focus: ChatFocus;
  arrivals: ArrivalLedger;
  onPressStatus: MachineActions["onPressStatus"];
  onPreloadConversation: (conversationId: string) => void;
}

export const ChatTopicChip = ({
  row,
  chip: { label, placement },
  focus,
  arrivals,
  onPressStatus,
  onPreloadConversation,
}: ChatTopicChipProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const pressed = useConversationFocused(focus, label.conversationId);
  const { progress, reduceMotion } = useArrivalProgress({
    ledger: arrivals,
    arrivalKey: row.messageId,
    durationMs: MATERIALISE_MS,
  });
  const topic = placement === "header";

  const arrivalStyle = useAnimatedStyle(() => {
    const shown = progress.get();

    return {
      opacity: shown,
      transform: [{ scale: reduceMotion ? 1 : CHIP_FROM_SCALE + (1 - CHIP_FROM_SCALE) * shown }],
    };
  });

  return (
    <Animated.View
      className={cn(
        "min-w-0 flex-row items-center gap-1.5",
        topic ? "flex-1" : "max-w-[40%] shrink",
      )}
      style={[topic ? TOPIC_ORIGIN : LINE_ORIGIN, arrivalStyle]}
      testID={`chatTopicChip-${placement}`}
    >
      {topic ? (
        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          className="shrink-0 font-sans text-muted-foreground/60 text-xs leading-4"
        >
          ·
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.circle_chat_switch_tag_focus({ title: label.title })}
        accessibilityState={{ selected: pressed }}
        hitSlop={{ top: 8, bottom: 8 }}
        onPress={guardMenuPress(() => {
          haptics.select();
          focus.toggle(label.conversationId, "tag");
        })}
        className="h-5 min-w-0 shrink flex-row items-center active:opacity-70"
        testID="chatTopicChipTitle"
      >
        <Text
          numberOfLines={1}
          className={cn(
            "min-w-0 shrink font-medium font-sans text-xs leading-4",
            pressed ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {label.title}
        </Text>
      </Pressable>
      {showsStatus(label.status) ? (
        <Pressable
          accessibilityRole={onPressStatus === undefined ? undefined : "button"}
          accessibilityLabel={statusChipLabel(label.status)}
          accessibilityHint={
            onPressStatus === undefined ? undefined : m.circle_chat_status_why_label()
          }
          disabled={onPressStatus === undefined}
          hitSlop={8}
          onPress={guardMenuPress(() => onPressStatus?.(label.status, label.conversationId))}
          onPressIn={() => onPreloadConversation(label.conversationId)}
          className="shrink-0 active:opacity-70"
          testID="chatTopicChipStatus"
        >
          <Icon
            icon={statusIconOf(label.status)}
            size={STATUS_GLYPH_SIZE}
            color={phaseToneColor({
              phase: label.status.phase,
              scheme,
              mutedForeground: theme.mutedForeground,
            })}
          />
        </Pressable>
      ) : null}
    </Animated.View>
  );
};
