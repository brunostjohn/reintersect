import type { Tokens } from "marked";
import type { RenderBlocks } from "./types";
import { LineStrut } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { Check } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { listItemGroup } from "./blockPath";

const TaskBox = ({ checked }: { checked: boolean }) => (
  <View
    className={
      checked
        ? "size-[18px] items-center justify-center rounded-[5px] bg-foreground"
        : "size-[18px] rounded-[5px] border-[1.5px] border-muted-foreground/60"
    }
  >
    {checked ? <Icon icon={Check} size={13} tone="onTint" strokeWidth={3} /> : null}
  </View>
);

interface ListMarkerProps {
  item: Tokens.ListItem;
  ordered: boolean;
  number: number;
}

const ListMarker = ({ item, ordered, number }: ListMarkerProps) => {
  if (item.task)
    return (
      <View className="flex-row items-center" accessibilityElementsHidden>
        <LineStrut />
        <TaskBox checked={item.checked === true} />
      </View>
    );

  return (
    <Text className="min-w-[22px] text-right text-muted-foreground tabular-nums">
      {ordered ? `${number}.` : "•"}
    </Text>
  );
};

interface MarkdownListProps {
  token: Tokens.List;
  renderBlocks: RenderBlocks;
}

export const MarkdownList = ({ token, renderBlocks }: MarkdownListProps) => {
  const start = typeof token.start === "number" ? token.start : 1;

  return (
    <View className="gap-2">
      {token.items.map((item, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed list items have no stable identity
          key={index}
          className="flex-row items-baseline gap-2.5"
          accessibilityState={item.task ? { checked: item.checked === true } : undefined}
        >
          <ListMarker item={item} ordered={token.ordered} number={start + index} />
          <View className="min-w-0 flex-1">
            {renderBlocks(item.tokens, "gap-1.5", listItemGroup(index))}
          </View>
        </View>
      ))}
    </View>
  );
};
