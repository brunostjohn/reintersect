import type { NodeRendererProps, RenderableJSONContent } from "@reintersect/tiptap/react-native";
import { highlightCode, MONO_FONT_CLASS } from "@reintersect/tiptap/react-native";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { Array, Match, Predicate } from "effect";
import { Children, useContext } from "react";
import { Text as InlineText, View } from "react-native";
import { BlockClamp } from "@/components/blocks/core/BlockLabel";
import { useHeadingLevels } from "@/components/blocks/core/context";
import { lineBreaksOf, plainTextOf } from "@/components/blocks/core/text";
import { TONE_CLASSES } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { InkContext } from "./ink";

const PROSE_LINE_HEIGHT = 22;

const PROSE_TEXT_CLASS = "text-sm leading-[22px] text-foreground";

const proseLevelOf = (level: number) =>
  Match.value(level).pipe(
    Match.when(2, () => 2 as const),
    Match.when(3, () => 3 as const),
    Match.orElse(() => 1 as const),
  );

const TRAILING_LINE_BREAKS = /\n+$/u;

const ZERO_WIDTH_SPACE = String.fromCharCode(0x20_0b);

const numberAttr = (node: RenderableJSONContent, key: string) => {
  const value: unknown = node.attrs?.[key];

  return Predicate.isNumber(value) ? value : 1;
};

const headingLevel = (node: RenderableJSONContent) => numberAttr(node, "level");

const flowGap = (node: RenderableJSONContent, parent: RenderableJSONContent | undefined) => {
  if ((parent?.content?.indexOf(node) ?? 0) <= 0) return undefined;
  if (parent?.type === "listItem") return node.type.endsWith("List") ? "mt-1" : undefined;
  if (parent?.type !== "uiProse") return undefined;
  if (node.type !== "heading") return "mt-2.5";

  return headingLevel(node) === 3 ? "mt-3.5" : "mt-4";
};

export const ProseNode = ({ node, children }: NodeRendererProps) => (
  <TextClassContext value={PROSE_TEXT_CLASS}>
    <InkContext value="neutral">
      <BlockClamp
        labelRole="prose"
        lineHeight={PROSE_LINE_HEIGHT}
        text={plainTextOf(node)}
        breaks={lineBreaksOf(node)}
      >
        {children}
      </BlockClamp>
    </InkContext>
  </TextClassContext>
);

export const ProseParagraphNode = ({ node, parent, children }: NodeRendererProps) => (
  <Text className={flowGap(node, parent)}>
    {node.content?.length ? children : ZERO_WIDTH_SPACE}
  </Text>
);

export const ProseHeadingNode = ({ node, parent, children }: NodeRendererProps) => {
  const levels = useHeadingLevels();
  const level = proseLevelOf(headingLevel(node));

  return (
    <Text
      role="heading"
      aria-level={levels.prose(level)}
      className={cn(
        level === 1 ? BLOCK_UI_TYPE.sectionTitle : BLOCK_UI_TYPE.label,
        flowGap(node, parent),
      )}
    >
      {children}
    </Text>
  );
};

interface ProseListProps extends NodeRendererProps {
  readonly marker: (index: number) => string;
}

const ProseList = ({ node, parent, children, marker }: ProseListProps) => (
  <View className={cn("min-w-0 gap-1", flowGap(node, parent))}>
    {Children.map(children, (item, index) => (
      <View className="min-w-0 flex-row">
        <Text className={cn("min-w-5 pr-1.5 text-right tabular-nums", TONE_CLASSES.neutral.ink)}>
          {marker(index)}
        </Text>
        <View className="min-w-0 flex-1">{item}</View>
      </View>
    ))}
  </View>
);

export const ProseBulletListNode = (props: NodeRendererProps) => (
  <ProseList {...props} marker={() => "•"} />
);

export const ProseOrderedListNode = (props: NodeRendererProps) => {
  const start = numberAttr(props.node, "start");

  return <ProseList {...props} marker={(index) => `${start + index}.`} />;
};

export const ProseListItemNode = ({ children }: NodeRendererProps) => (
  <View className="min-w-0">{children}</View>
);

export const ProseBlockquoteNode = ({ node, parent, children }: NodeRendererProps) => {
  const textClass = useContext(TextClassContext);

  return (
    <View className={cn("min-w-0 pl-3.5", flowGap(node, parent))}>
      <View className="absolute top-0.5 bottom-0.5 left-0 w-[3px] rounded-full bg-muted-foreground/40" />
      <TextClassContext value={cn(textClass, "italic", TONE_CLASSES.neutral.ink)}>
        <InkContext value="muted">{children}</InkContext>
      </TextClassContext>
    </View>
  );
};

export const ProseCodeBlockNode = ({ node, parent }: NodeRendererProps) => {
  const language: unknown = node.attrs?.language;
  const code = Array.join(
    Array.map(node.content ?? [], (child) => child.text ?? ""),
    "",
  ).replace(TRAILING_LINE_BREAKS, "");
  const spans = highlightCode(code, Predicate.isString(language) ? language : null);

  return (
    <View
      className={cn(
        "overflow-hidden rounded-lg border border-card-foreground/15 bg-muted/70",
        flowGap(node, parent),
      )}
    >
      <Text className={cn("p-4 text-[13px] text-foreground leading-[21px]", MONO_FONT_CLASS)}>
        {spans
          ? spans.map((span, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: highlight spans have no stable identity
              <InlineText key={index} className={span.className}>
                {span.text}
              </InlineText>
            ))
          : code}
      </Text>
    </View>
  );
};
