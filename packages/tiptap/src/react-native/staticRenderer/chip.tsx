import type { ReactNode } from "react";
import type { AccessibilityRole, TextLayoutEvent } from "react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ChipLabel } from "./chipLabel";
import { useChipTrail } from "./chipTrail";
import { usePressGuard } from "./context";

export const WORD_JOINER = String.fromCharCode(0x20_60);

const ZERO_WIDTH_SPACE = String.fromCharCode(0x20_0b);
const ATTACHMENT_DROP = 4;
const DEFAULT_SHIFT = 2.5;

const CHIP_SURFACE_STYLE = { borderCurve: "continuous" } as const;

export const useInlineBoxAlignment = () => {
  const [shift, setShift] = useState(DEFAULT_SHIFT);

  const onStrutLayout = ({ nativeEvent }: TextLayoutEvent) => {
    const [line] = nativeEvent.lines;
    if (!line) return;
    const next = Math.round((line.height - line.ascender - ATTACHMENT_DROP) * 2) / 2;
    if (next !== shift) setShift(next);
  };

  return { style: { transform: [{ translateY: shift }] }, onStrutLayout };
};

export interface LineStrutProps {
  onTextLayout?: (event: TextLayoutEvent) => void;
}

export const LineStrut = ({ onTextLayout }: LineStrutProps) => (
  <Text className="w-0" onTextLayout={onTextLayout}>
    {ZERO_WIDTH_SPACE}
  </Text>
);

export interface InlineChipProps {
  label: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  highlighted?: boolean;
  labelClassName?: string;
  onPress?: () => void;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
}

export const InlineChip = ({
  label,
  leading,
  trailing,
  highlighted = false,
  labelClassName,
  onPress,
  accessibilityRole = "link",
  accessibilityLabel,
}: InlineChipProps) => {
  const alignment = useInlineBoxAlignment();
  const trail = useChipTrail();
  const guard = usePressGuard();

  const chip = (
    <Pressable
      accessibilityRole={onPress ? accessibilityRole : "text"}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress && guard(onPress)}
      disabled={!onPress}
      hitSlop={4}
      className="shrink flex-row items-center gap-1 pr-1.5 pl-0.5 active:opacity-70"
      style={trail ? undefined : alignment.style}
    >
      <View
        pointerEvents="none"
        className={cn(
          "absolute inset-0 rounded-md border",
          highlighted
            ? "border-brand-500/35 bg-brand-500/15 dark:border-brand-400/40 dark:bg-brand-400/20"
            : "border-border/80 bg-muted/80",
        )}
        style={CHIP_SURFACE_STYLE}
      />
      <LineStrut onTextLayout={alignment.onStrutLayout} />
      {leading}
      <ChipLabel
        label={label}
        className={cn(
          "font-normal",
          highlighted ? "text-brand-800 dark:text-brand-200" : "text-foreground/85",
          labelClassName,
        )}
      />
      {trailing}
    </Pressable>
  );

  if (!trail) return chip;

  return (
    <View className="flex-row items-center" style={alignment.style}>
      {chip}
      <Text>{trail}</Text>
    </View>
  );
};

export interface ChipGlyphProps {
  children: ReactNode;
  className?: string;
}

export const ChipGlyph = ({ children, className }: ChipGlyphProps) => (
  <View className={cn("size-3.5 shrink-0 items-center justify-center", className)}>{children}</View>
);

export const ChipEmoji = ({ emoji }: { emoji: string }) => (
  <Text className="text-[13px]">{emoji}</Text>
);
