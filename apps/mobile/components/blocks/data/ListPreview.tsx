import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { isListPreviewed, listPreviewOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import { Icon } from "@/components/native/Icon";

const NO_ITEMS: ReadonlyArray<BlockUiNode> = [];

const OPEN_CHEVRON = { transform: [{ rotate: "180deg" }] };

export interface ListPreviewProps {
  readonly node: BlockUiNode;
  readonly children: ReactNode;
  readonly list: (content: ReactNode, count: number) => ReactNode;
}

export const ListPreview = ({ node, children, list }: ListPreviewProps) => {
  const [expanded, setExpanded] = useState(false);
  const items = node.content ?? NO_ITEMS;
  const shown = useMemo(
    () => ({ ...node, content: listPreviewOf({ items, expanded }) }),
    [node, items, expanded],
  );

  if (!isListPreviewed(items.length)) return list(children, items.length);

  return (
    <View className="min-w-0 gap-2">
      {list(<BlockUiContent nodes={shown.content} parent={shown} />, shown.content.length)}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        hitSlop={10}
        onPress={() => setExpanded(!expanded)}
        className="max-w-full flex-row items-center gap-1 self-start active:opacity-70"
      >
        <Text className="shrink font-medium text-[13px] text-foreground/80 leading-[18px]">
          {expanded
            ? m.common_actions_show_fewer()
            : m.integration_blocks_data_list_show_all({ count: items.length })}
        </Text>
        <View style={expanded ? OPEN_CHEVRON : undefined}>
          <Icon icon={ChevronDown} size={14} tone="secondary" />
        </View>
      </Pressable>
    </View>
  );
};
