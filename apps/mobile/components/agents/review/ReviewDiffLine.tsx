import type { DiffLine } from "@/lib/agents/review/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";

const ROW_TONE = {
  addition: "bg-emerald-500/10 active:bg-emerald-500/25",
  deletion: "bg-red-500/10 active:bg-red-500/25",
  context: "active:bg-foreground/[0.06]",
} as const satisfies Record<DiffLine["kind"], string>;

const BAR_TONE = {
  addition: "bg-emerald-500",
  deletion: "bg-red-500",
  context: "bg-transparent",
} as const satisfies Record<DiffLine["kind"], string>;

const NUMBER_TONE = {
  addition: "text-emerald-700/80 dark:text-emerald-400/80",
  deletion: "text-red-700/80 dark:text-red-400/80",
  context: "text-muted-foreground/70",
} as const satisfies Record<DiffLine["kind"], string>;

interface ReviewDiffLineProps {
  readonly line: DiffLine;
  readonly label: string | undefined;
  readonly onPress: (() => void) | undefined;
}

const LineNumber = ({
  value,
  kind,
}: {
  readonly value: number | undefined;
  readonly kind: DiffLine["kind"];
}) => (
  <Text
    className={cn(
      "w-9 pr-1.5 text-right font-[Menlo] text-[11px] leading-[18px] tabular-nums",
      NUMBER_TONE[kind],
    )}
  >
    {value ?? ""}
  </Text>
);

export const ReviewDiffLine = ({ line, label, onPress }: ReviewDiffLineProps) => (
  <Pressable
    accessibilityRole={onPress === undefined ? "text" : "button"}
    accessibilityLabel={label}
    accessibilityHint={onPress === undefined ? undefined : m.agents_review_comment_placeholder()}
    disabled={onPress === undefined}
    onPress={onPress}
    className={cn("flex-row", ROW_TONE[line.kind])}
  >
    <View className={cn("w-[3px]", BAR_TONE[line.kind])} />
    <LineNumber value={line.oldLine} kind={line.kind} />
    <LineNumber value={line.newLine} kind={line.kind} />
    <Text
      selectable={false}
      className="min-w-0 flex-1 py-px pr-3 pl-1 font-[Menlo] text-[12px] text-foreground leading-[18px]"
    >
      {line.text.length === 0 ? " " : line.text}
    </Text>
  </Pressable>
);

export const ReviewDiffGap = ({ count }: { readonly count: number }) => (
  <View className="h-8 flex-row items-center bg-foreground/[0.04] pl-[21px]">
    <Text className="text-caption1 text-muted-foreground">
      {m.mobile_review_unmodified_lines({ count })}
    </Text>
  </View>
);
