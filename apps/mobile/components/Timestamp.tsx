import { cn, Text } from "@reintersect/ui-react-native";
import { useTimestamp } from "@/hooks/useTimestamp";

export interface TimestampProps {
  timestamp: number | Date;
  size?: "sm" | "xs";
  variant?: "default" | "compact";
  className?: string;
}

export const Timestamp = ({
  timestamp,
  size = "sm",
  variant = "default",
  className,
}: TimestampProps) => {
  const formatted = useTimestamp(timestamp);
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  const old = Date.now() - date.getTime() >= 48 * 60 * 60 * 1000;
  const compact =
    variant === "compact" && old
      ? date.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
        })
      : formatted;

  return (
    <Text
      accessibilityLabel={formatted}
      numberOfLines={variant === "compact" ? 1 : undefined}
      className={cn(
        "text-muted-foreground tabular-nums",
        size === "xs" ? "text-caption1" : "text-footnote",
        className,
      )}
    >
      {compact}
    </Text>
  );
};
