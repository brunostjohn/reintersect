import type { PaneDecision } from "./paneRows";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight, Gavel } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme } from "@/hooks/useTheme";

const GLYPH_SIZE = 14;
const DECIDED_LIGHT = "#059669";
const DECIDED_DARK = "#34d399";

export interface PaneDecisionJumpProps {
  decision: PaneDecision;
  label: string;
  onJump: (() => void) | null;
  className?: string;
}

export const PaneDecisionJump = ({ decision, label, onJump, className }: PaneDecisionJumpProps) => {
  const scheme = useResolvedScheme();

  return (
    <Pressable
      accessibilityRole={onJump === null ? undefined : "button"}
      accessibilityLabel={`${label}, ${decision.title}`}
      disabled={onJump === null}
      hitSlop={6}
      onPress={onJump ?? undefined}
      className={cn(
        "-ms-1.5 h-7 min-w-0 shrink flex-row items-center gap-1.5 rounded-md px-1.5 active:bg-muted",
        className,
      )}
      testID="paneDecisionJump"
    >
      <Icon
        icon={Gavel}
        size={GLYPH_SIZE}
        color={scheme === "dark" ? DECIDED_DARK : DECIDED_LIGHT}
      />
      <Text
        numberOfLines={1}
        className="max-w-48 shrink-0 text-[13px] text-foreground/80 leading-5"
      >
        {label}
      </Text>
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        className="shrink-0 text-[13px] text-muted-foreground/60 leading-5"
      >
        ·
      </Text>
      <View className="min-w-0 shrink">
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-5">
          {decision.title}
        </Text>
      </View>
      {onJump === null ? null : <Icon icon={ChevronRight} size={GLYPH_SIZE} tone="secondary" />}
    </Pressable>
  );
};
