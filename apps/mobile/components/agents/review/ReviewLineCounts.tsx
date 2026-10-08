import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";

interface ReviewLineCountsProps {
  readonly additions: number;
  readonly deletions: number;
  readonly compact?: boolean;
}

export const ReviewLineCounts = ({
  additions,
  deletions,
  compact = false,
}: ReviewLineCountsProps) => (
  <View
    accessible
    accessibilityLabel={m.agents_review_line_counts({ additions, deletions })}
    className="shrink-0 flex-row items-baseline gap-1.5"
  >
    <Text
      className={cn(
        "font-[Menlo] text-emerald-700 tabular-nums dark:text-emerald-400",
        compact ? "text-caption1" : "text-footnote",
      )}
    >
      +{additions}
    </Text>
    <Text
      className={cn(
        "font-[Menlo] text-red-700 tabular-nums dark:text-red-400",
        compact ? "text-caption1" : "text-footnote",
      )}
    >
      −{deletions}
    </Text>
  </View>
);
