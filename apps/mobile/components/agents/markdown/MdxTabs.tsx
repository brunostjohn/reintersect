import type { MdxBlockProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, ScrollView, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { mdxChildren, stringAttr } from "./attrs";
import { tabGroup } from "./blockPath";

export const MdxTabs = ({ token, renderBlocks }: MdxBlockProps) => {
  const [active, setActive] = useRowOwnedState(0);
  const tabs = mdxChildren(token, "Tab");
  const panel = tabs[Math.min(active, tabs.length - 1)];
  if (panel === undefined) return null;

  return (
    <View className="gap-3">
      <ScrollView
        horizontal
        accessibilityRole="tablist"
        showsHorizontalScrollIndicator={false}
        alwaysBounceHorizontal={false}
        className="border-border border-b"
      >
        {tabs.map((tab, index) => {
          const selected = index === active;
          return (
            <Pressable
              // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
              key={index}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={guardMenuPress(() => setActive(index))}
              className={cn(
                "-mb-px min-h-10 justify-center border-b-2 px-3",
                selected ? "border-foreground" : "border-transparent",
              )}
            >
              <Text
                className={cn(
                  "font-medium text-subhead",
                  selected ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {stringAttr(tab.attributes.label) ??
                  m.agents_mdx_tab_default_label({ position: index + 1 })}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {renderBlocks(panel.tokens, undefined, tabGroup(active))}
    </View>
  );
};
