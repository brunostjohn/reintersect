import type { JSONContent } from "@tiptap/core";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, withTiming } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const SUMMARY_HIT_SLOP = { bottom: 10, left: 8, right: 24, top: 10 };
const CHEVRON_MS = 150;
const REVEAL_MS = 200;

const asDoc = (node: JSONContent): JSONContent => ({ type: "doc", content: [node] });

const childOfType = (node: JSONContent, type: string) =>
  node.content?.find((child) => child.type === type);

const isSectionHeading = (node: JSONContent | undefined) =>
  node?.type === "heading" && node.attrs?.level === 2;

interface BlockProps {
  node: JSONContent;
  className?: string;
  textClassName: string;
}

const Block = ({ node, className, textClassName }: BlockProps) => (
  <TiptapContent content={asDoc(node)} className={className} textClassName={textClassName} />
);

const DetailsBody = ({ nodes }: { nodes: readonly JSONContent[] }) => (
  <View className="mt-3 gap-2.5">
    {nodes.map((node, index) => {
      const key = `${node.type}-${index}`;
      const afterHeading = nodes[index - 1]?.type === "heading";
      const list = node.type === "bulletList" || node.type === "orderedList";

      if (node.type === "heading") {
        return (
          <Text
            key={key}
            accessibilityRole="header"
            className={cn(
              "font-semibold text-[13.5px] text-foreground/90 leading-4 tracking-[-0.14px]",
              index > 0 && "mt-1.5",
            )}
          >
            {plainTextFromContent(node)}
          </Text>
        );
      }
      return (
        <Block
          key={key}
          node={node}
          className={afterHeading ? "-mt-1.5" : undefined}
          textClassName={cn(
            "text-[14.5px] leading-6",
            afterHeading && !list && "text-muted-foreground leading-[23px]",
          )}
        />
      );
    })}
  </View>
);

const DecisionDetails = ({ node }: { node: JSONContent }) => {
  const [open, setOpen] = useState(false);
  const summary = plainTextFromContent(childOfType(node, "detailsSummary"));
  const body = childOfType(node, "detailsContent")?.content ?? [];
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: withTiming(open ? "180deg" : "0deg", { duration: CHEVRON_MS }) }],
  }));

  return (
    <View className="mt-5">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          haptics.select();
          setOpen(!open);
        }}
        hitSlop={SUMMARY_HIT_SLOP}
        className="flex-row items-center gap-1.5 self-start py-1 active:opacity-60"
      >
        <Text className="font-medium text-muted-foreground text-xs leading-4">{summary}</Text>
        <Animated.View style={chevronStyle}>
          <Icon icon={ChevronDown} size={14} tone="secondary" />
        </Animated.View>
      </Pressable>
      {open ? (
        <Animated.View entering={FadeIn.duration(REVEAL_MS)}>
          <DetailsBody nodes={body} />
        </Animated.View>
      ) : null}
    </View>
  );
};

export interface DecisionDocumentProps {
  content: JSONContent;
  superseded: boolean;
}

export const DecisionDocument = ({ content, superseded }: DecisionDocumentProps) => {
  const nodes = content.content ?? [];

  return (
    <View className="mt-2">
      {nodes.map((node, index) => {
        const key = `${node.type}-${index}`;
        const previous = nodes[index - 1];

        if (node.type === "details") return <DecisionDetails key={key} node={node} />;
        if (isSectionHeading(node)) {
          return (
            <Text
              key={key}
              accessibilityRole="header"
              className="mt-5 font-medium text-[11px] text-muted-foreground uppercase leading-[11px] tracking-[0.66px]"
            >
              {plainTextFromContent(node)}
            </Text>
          );
        }

        const statement = index === 0 && node.type === "paragraph";
        const sectionBody = nodes.slice(0, index).some(isSectionHeading);

        return (
          <Block
            key={key}
            node={node}
            className={cn(index > 0 && "mt-2.5", isSectionHeading(previous) && "mt-3")}
            textClassName={cn(
              "text-[14.5px] leading-[22px]",
              (statement || sectionBody || superseded) && "text-muted-foreground",
              statement && "leading-6",
            )}
          />
        );
      })}
    </View>
  );
};
