import type { LoopStripKind } from "@/components/chat/model/cardTypes";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { PHASE_ICONS, phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { LOOP_STRIP_PHASES } from "./loopStripState";

const GLYPH_SIZE = 14;

export interface LoopStripChipProps {
  kind: LoopStripKind;
  count: number;
  pressed: boolean;
  onPress: () => void;
}

export const LoopStripChip = ({ kind, count, pressed, onPress }: LoopStripChipProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();
  const phase = LOOP_STRIP_PHASES[kind];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: pressed }}
      onPress={onPress}
      className={cn(
        "h-7 shrink-0 flex-row items-center gap-1.5 rounded-full px-2",
        pressed ? "bg-muted" : "active:bg-muted/50",
      )}
      testID={`loopStripChip-${kind}`}
    >
      <Icon
        icon={PHASE_ICONS[phase]}
        size={GLYPH_SIZE}
        color={phaseToneColor({ phase, scheme, mutedForeground: theme.mutedForeground })}
      />
      <Text
        numberOfLines={1}
        className={cn(
          "font-medium font-sans text-xs tabular-nums leading-4",
          pressed ? "text-foreground" : "text-foreground/80",
        )}
      >
        {m.circle_chat_loop_chip({ kind, count })}
      </Text>
    </Pressable>
  );
};
