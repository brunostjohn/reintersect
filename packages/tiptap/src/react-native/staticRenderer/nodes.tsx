import type { NodeRendererProps } from "./types";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { createContext, useContext, useState } from "react";
import { Text as InlineText, ScrollView, View } from "react-native";
import { emojiNameToNative } from "#isomorphic/emoji.ts";
import { blockGapClass } from "./blockSpacing";
import { textAfterChip } from "./chipTrail";
import { highlightCode } from "./codeHighlight";
import { endsInOrphan, keepParagraphEndTogether, paragraphTextKey } from "./paragraphEnd";
import { MONO_FONT_CLASS } from "./typography";

const TRAILING_LINE_BREAKS = /\n+$/u;

const CODE_BLOCK_STYLE = { borderCurve: "continuous" } as const;

export const DocNode = ({ children }: NodeRendererProps) => <>{children}</>;

const OrphanedParagraphContext = createContext(false);

const LINE_ANCHOR = String.fromCharCode(0x20_0b);

const isCodeMark = (mark: { type: string }) => mark.type === "code";

const opensWithText = ({ content }: NodeRendererProps["node"]) => {
  const first = content?.[0];

  return first === undefined || (first.type === "text" && !first.marks?.some(isCodeMark));
};

export const TextNode = ({ node, parent }: NodeRendererProps) => {
  const orphaned = useContext(OrphanedParagraphContext);
  const text = textAfterChip(node, parent);

  return orphaned ? keepParagraphEndTogether({ node, parent, text }) : text;
};

export const HardBreakNode = () => "\n";

export const ParagraphNode = ({ node, parent, children }: NodeRendererProps) => {
  const textKey = paragraphTextKey(node);
  const [orphanedKey, setOrphanedKey] = useState<string>();

  return (
    <OrphanedParagraphContext.Provider value={orphanedKey === textKey}>
      <Text
        className={blockGapClass(parent, node)}
        onTextLayout={({ nativeEvent }) => {
          if (endsInOrphan(nativeEvent.lines.map((line) => line.text))) setOrphanedKey(textKey);
        }}
      >
        {opensWithText(node) ? null : LINE_ANCHOR}
        {node.content?.length ? children : "​"}
      </Text>
    </OrphanedParagraphContext.Provider>
  );
};

const HEADING_CLASSES: Record<number, string> = {
  1: "text-title2 font-bold",
  2: "text-title3 font-semibold",
  3: "text-headline font-semibold",
};

export const HeadingNode = ({ node, parent, children }: NodeRendererProps) => {
  const level = typeof node.attrs?.level === "number" ? node.attrs.level : 1;

  return (
    <Text
      className={cn(HEADING_CLASSES[level] ?? HEADING_CLASSES[1], blockGapClass(parent, node))}
      role="heading"
      aria-level={level}
    >
      {children}
    </Text>
  );
};

export const EmojiNode = ({ node }: NodeRendererProps) => emojiNameToNative(node.attrs?.name);

export const BlockquoteNode = ({ node, parent, children }: NodeRendererProps) => {
  const textClass = useContext(TextClassContext);

  return (
    <View className={cn("flex-row gap-3", blockGapClass(parent, node))}>
      <View className="w-1 rounded-full bg-muted-foreground/50" />
      <View className="min-w-0 flex-1">
        <TextClassContext.Provider value={cn(textClass, "text-muted-foreground italic")}>
          {children}
        </TextClassContext.Provider>
      </View>
    </View>
  );
};

export const CodeBlockNode = ({ node, parent }: NodeRendererProps) => {
  const language = typeof node.attrs?.language === "string" ? node.attrs.language : null;
  const code = (node.content?.map((child) => child.text ?? "").join("") ?? "").replace(
    TRAILING_LINE_BREAKS,
    "",
  );
  const spans = highlightCode(code, language);

  return (
    <View
      className={cn(
        "overflow-hidden rounded-lg border border-card-foreground/15 bg-muted/70",
        blockGapClass(parent, node),
      )}
      style={CODE_BLOCK_STYLE}
    >
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="p-4"
      >
        <Text className={cn("text-[14px] text-foreground leading-[22px]", MONO_FONT_CLASS)}>
          {spans
            ? spans.map((span, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: highlight spans have no stable identity
                <InlineText key={index} className={span.className}>
                  {span.text}
                </InlineText>
              ))
            : code}
        </Text>
      </ScrollView>
    </View>
  );
};

export const HorizontalRuleNode = ({ node, parent }: NodeRendererProps) => (
  <View className={cn("h-px bg-primary/30", blockGapClass(parent, node))} />
);

interface ListProps extends NodeRendererProps {
  getMarker: (index: number) => string;
}

const ListNode = ({ node, parent, renderElement, getMarker }: ListProps) => (
  <View className={cn("gap-1.5", blockGapClass(parent, node))}>
    {node.content?.map((item, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: list items have no stable identity in JSON content
      <View key={index} className="flex-row gap-1.5">
        <Text className="min-w-5 text-right text-muted-foreground tabular-nums">
          {getMarker(index)}
        </Text>
        <View className="min-w-0 flex-1">{renderElement({ content: item, parent: node })}</View>
      </View>
    ))}
  </View>
);

export const BulletListNode = (props: NodeRendererProps) => (
  <ListNode {...props} getMarker={() => "•"} />
);

export const OrderedListNode = (props: NodeRendererProps) => {
  const start = typeof props.node.attrs?.start === "number" ? props.node.attrs.start : 1;
  return <ListNode {...props} getMarker={(index) => `${start + index}.`} />;
};

export const ListItemNode = ({ children }: NodeRendererProps) => <View>{children}</View>;

export const UnhandledNode = ({ node, children }: NodeRendererProps) => {
  if (node.content?.length) return <>{children}</>;
  return null;
};
