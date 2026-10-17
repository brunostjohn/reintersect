import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { usePresence } from "@/lib/presence/context";
import { DEFAULT_STATUS_EMOJI, describeStatusUntil } from "@/lib/presence/memberStatus";
import { StatusGlyph } from "./StatusGlyph";

const TAIL_SIZE = 8;
const TAIL_OFFSET = -4.5;
const TAIL_INSET = 20;
const TAIL_ROTATION = [{ rotate: "45deg" }];

export type StatusBubbleTail = "left" | "top";

export interface StatusBubbleProps {
  memberId: string;
  tail: StatusBubbleTail;
  className?: string;
}

interface BubbleTailProps {
  tail: StatusBubbleTail;
}

const BubbleTail = ({ tail }: BubbleTailProps) => (
  <View
    pointerEvents="none"
    className={cn(
      "absolute border-card-foreground/15 bg-primary-foreground",
      tail === "left" ? "border-b border-l" : "border-t border-l",
    )}
    style={
      tail === "left"
        ? {
            height: TAIL_SIZE,
            left: TAIL_OFFSET,
            marginTop: -TAIL_SIZE / 2,
            top: "50%",
            transform: TAIL_ROTATION,
            width: TAIL_SIZE,
          }
        : {
            height: TAIL_SIZE,
            left: TAIL_INSET,
            top: TAIL_OFFSET,
            transform: TAIL_ROTATION,
            width: TAIL_SIZE,
          }
    }
  />
);

export const StatusBubble = ({ memberId, tail, className }: StatusBubbleProps) => {
  const { status } = usePresence(memberId);

  if (!status) return null;

  const until = describeStatusUntil(status.until);
  const label = [m.member_profile_status_label(), status.text, until].filter(Boolean).join(", ");

  return (
    <View
      accessible
      accessibilityLabel={label}
      className={cn(
        "min-h-7 min-w-0 max-w-full flex-row items-center gap-1.5 rounded-[14px] border border-card-foreground/15 bg-primary-foreground px-2.5 py-1",
        className,
      )}
    >
      <BubbleTail tail={tail} />
      <View className="h-[18px] w-4 shrink-0 items-center justify-center self-start">
        <StatusGlyph emoji={status.emoji || DEFAULT_STATUS_EMOJI} size={15} />
      </View>
      {status.text || until ? (
        <View className="min-w-0 shrink">
          {status.text ? (
            <Text className="text-[13px] text-primary leading-[18px]" numberOfLines={2}>
              {status.text}
            </Text>
          ) : null}
          {until ? (
            <Text className="text-[11px] text-muted-foreground leading-4">{until}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};
