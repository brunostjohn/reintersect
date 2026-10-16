import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { HeaderAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { lenientAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { Array, Option, pipe, String } from "effect";
import { Pressable, View } from "react-native";
import {
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";
import { useHeadingLevels } from "@/components/blocks/core/context";
import { InertContext } from "@/components/blocks/core/inert";
import { plainTextOf } from "@/components/blocks/core/text";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { LeadingGlyph } from "@/components/blocks/data/inline";
import { InkContext } from "@/components/blocks/text/ink";

const HEADER_CLASS = "min-w-0 flex-row flex-wrap items-start gap-x-2.5 gap-y-1";

const headerTitleOf = (header: BlockUiNode) =>
  pipe(
    Array.findFirst(header.content ?? [], (child) => child.type === "uiHeaderTitle"),
    Option.map((title) => plainTextOf(title).trim()),
    Option.filter(String.isNonEmpty),
    Option.getOrUndefined,
  );

export const HeaderNode = ({ node, children }: NodeRendererProps) => {
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const { href } = lenientAttrs(HeaderAttrsSchema, node.attrs);
  const title = headerTitleOf(node);

  if (href === undefined || title === undefined) {
    return <View className={HEADER_CLASS}>{children}</View>;
  }

  return (
    <LabelRevealContext value={reveal}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={title}
        onPress={() => openLink(href)}
        onLongPress={onLongPress}
        className={cn(HEADER_CLASS, "active:opacity-70")}
      >
        <InertContext value={true}>{children}</InertContext>
      </Pressable>
    </LabelRevealContext>
  );
};

export const HeaderLeadingNode = ({ node }: NodeRendererProps) => (
  <View className="size-5 shrink-0 items-center justify-center">
    <LeadingGlyph atom={node.content?.[0]} />
  </View>
);

export const HeaderTitleNode = ({ node, children }: NodeRendererProps) => {
  const levels = useHeadingLevels();

  return (
    <TextClassContext value={BLOCK_UI_TYPE.blockTitle}>
      <InkContext value="neutral">
        <BlockLabel
          labelRole="title"
          text={plainTextOf(node)}
          heading={levels.header}
          boxClassName="min-h-5 min-w-0 flex-1 basis-40 justify-center"
        >
          {children}
        </BlockLabel>
      </InkContext>
    </TextClassContext>
  );
};

export const HeaderTrailingNode = ({ children }: NodeRendererProps) => (
  <TextClassContext value={BLOCK_UI_TYPE.meta}>
    <InkContext value="muted">
      <View className="ml-auto min-h-5 max-w-full shrink-0 flex-row items-center justify-end">
        <Text className="shrink text-right tabular-nums">{children}</Text>
      </View>
    </InkContext>
  </TextClassContext>
);
