import type { ContextSectionName } from "./contextItems";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";

export interface ContextSectionHeaderProps {
  readonly name: ContextSectionName;
  readonly label: string;
  readonly count: number | null;
}

export const ContextSectionHeader = ({ name, label, count }: ContextSectionHeaderProps) => (
  <View className="h-6 flex-row items-center gap-2" testID={`dmContextSection-${name}`}>
    <Text
      accessibilityRole="header"
      className="font-semibold text-muted-foreground text-xs uppercase"
    >
      {label}
    </Text>
    {count === null ? null : (
      <Text className="text-muted-foreground text-xs tabular-nums">{count}</Text>
    )}
  </View>
);

export interface ContextSectionMoreProps {
  readonly name: ContextSectionName;
  readonly overflow: number;
  readonly expanded: boolean;
  readonly onToggle: (name: ContextSectionName) => void;
}

export const ContextSectionMore = ({
  name,
  overflow,
  expanded,
  onToggle,
}: ContextSectionMoreProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ expanded }}
    onPress={() => onToggle(name)}
    className="-ml-2 h-8 flex-row items-center self-start rounded-md px-2 active:bg-muted/50"
    testID={`dmContextMore-${name}`}
  >
    <Text className="text-[13px] text-muted-foreground">
      {expanded ? m.dm_context_show_less() : m.dm_context_show_more({ count: overflow })}
    </Text>
  </Pressable>
);

export const ContextSectionNote = ({ text }: { readonly text: string }) => (
  <Text className="pt-1 text-muted-foreground text-xs leading-4">{text}</Text>
);
