import type { StatusChip as StatusChipModel } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";
import { showsStatus, statusChipLabel } from "./statusChipLabel";
import { phaseToneColor, statusIconOf } from "./statusVisuals";

export type StatusChipSize = "line" | "row";

const SIZE_CLASS: Record<StatusChipSize, string> = {
  line: "gap-1",
  row: "gap-1.5",
};

const TEXT_CLASS: Record<StatusChipSize, string> = {
  line: "text-xs leading-4",
  row: "text-[13px] leading-5",
};

const GLYPH_SIZE: Record<StatusChipSize, number> = {
  line: 12,
  row: 14,
};

export interface StatusChipProps {
  status: StatusChipModel;
  size?: StatusChipSize;
  onPress?: (status: StatusChipModel) => void;
  className?: string;
}

export const StatusChip = ({ status, size = "row", onPress, className }: StatusChipProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  if (!showsStatus(status)) return null;

  const label = statusChipLabel(status);
  const personSet = status.setBy.kind === "person";

  return (
    <Pressable
      accessibilityRole={onPress === undefined ? undefined : "button"}
      accessibilityLabel={label}
      accessibilityHint={onPress === undefined ? undefined : m.circle_chat_status_why_label()}
      disabled={onPress === undefined}
      hitSlop={8}
      onPress={() => onPress?.(status)}
      className={cn(
        "min-w-0 shrink flex-row items-center active:opacity-70",
        SIZE_CLASS[size],
        className,
      )}
      testID="statusChip"
    >
      <Icon
        icon={statusIconOf(status)}
        size={GLYPH_SIZE[size]}
        color={phaseToneColor({
          phase: status.phase,
          scheme,
          mutedForeground: theme.mutedForeground,
        })}
      />
      <Text
        numberOfLines={1}
        className={cn(
          "min-w-0 shrink font-sans",
          TEXT_CLASS[size],
          personSet ? "text-foreground/80" : "text-muted-foreground",
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
};
