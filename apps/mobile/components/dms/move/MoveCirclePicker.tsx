import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

export interface MoveCircleOption {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
}

export interface MoveCircleOptionRowProps {
  readonly circle: MoveCircleOption;
  readonly selected: boolean;
  readonly first: boolean;
  readonly last: boolean;
  readonly onSelect: (circleId: string) => void;
}

export const MoveCircleOptionRow = ({
  circle,
  selected,
  first,
  last,
  onSelect,
}: MoveCircleOptionRowProps) => (
  <View
    className={cn(
      "border-border/70 border-x px-1",
      first && "rounded-t-xl border-t pt-1",
      last && "rounded-b-xl border-b pb-1",
    )}
    style={{ borderCurve: "continuous" }}
  >
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={circle.name}
      onPress={() => {
        haptics.select();
        onSelect(circle.id);
      }}
      className={cn(
        "min-h-10 flex-row items-center gap-2.5 rounded-lg px-2.5 active:bg-muted/50",
        selected && "bg-muted/60",
      )}
      testID={`dmMoveCircle-${circle.id}`}
    >
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        className="w-5 text-center text-base leading-5"
      >
        {circle.emoji}
      </Text>
      <Text numberOfLines={1} className="min-w-0 flex-1 text-sm">
        {circle.name}
      </Text>
      <View
        className={cn(
          "size-4 items-center justify-center rounded-full border",
          selected ? "border-foreground" : "border-foreground/30",
        )}
      >
        {selected ? <View className="size-2 rounded-full bg-foreground" /> : null}
      </View>
    </Pressable>
  </View>
);
