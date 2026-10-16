import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import {
  DurationAttrsSchema,
  QuoteAttrsSchema,
  TextAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  formatBlockDuration,
  lenientAttrs,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text, TextClassContext } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useContext } from "react";
import { Text as InlineText, Pressable, View } from "react-native";
import {
  BlockClamp,
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";
import { lineBreaksOf, plainTextOf } from "@/components/blocks/core/text";
import { TONE_CLASSES } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { InkContext } from "./ink";
import { BlockTime } from "./Time";

const QUOTE_LINE_HEIGHT = 22;

const QUOTE_TEXT_CLASS = cn("text-sm leading-[22px] italic", TONE_CLASSES.neutral.ink);

export const TextBlockNode = ({ node, children }: NodeRendererProps) => {
  const ink = useContext(InkContext);
  const textClass = useContext(TextClassContext);
  const { muted, maxLines } = lenientAttrs(TextAttrsSchema, node.attrs);

  return (
    <InkContext value={muted ? "muted" : ink}>
      <TextClassContext value={cn(textClass, muted && TONE_CLASSES.neutral.ink)}>
        {maxLines === undefined ? (
          <Text className="min-w-0">{children}</Text>
        ) : (
          <BlockLabel labelRole="body" maxLines={maxLines} text={plainTextOf(node)}>
            {children}
          </BlockLabel>
        )}
      </TextClassContext>
    </InkContext>
  );
};

export const DurationNode = ({ node }: NodeRendererProps) =>
  Option.match(decodeAttrs(DurationAttrsSchema, node.attrs), {
    onNone: () => null,
    onSome: ({ ms }) => (
      <InlineText className="tabular-nums">
        {formatBlockDuration({ ms, hydrated: true }).text}
      </InlineText>
    ),
  });

interface QuoteCreditProps {
  readonly by?: string;
  readonly at?: string;
}

const QuoteCredit = ({ by, at }: QuoteCreditProps) => (
  <>
    {by ? (
      <BlockLabel labelRole="meta" text={by} className="font-medium text-foreground/85" />
    ) : null}
    {by && at ? <Text accessibilityElementsHidden>·</Text> : null}
    {at ? (
      <Text>
        <BlockTime datetime={at} format="datetime" />
      </Text>
    ) : null}
    {by || at ? null : <Text>{m.integration_blocks_frame_quote_source()}</Text>}
  </>
);

const CAPTION_CLASS = "min-w-0 flex-row flex-wrap items-center gap-x-1.5 pl-3.5";

interface QuoteCaptionProps extends QuoteCreditProps {
  readonly href?: string;
}

const QuoteCaption = ({ by, at, href }: QuoteCaptionProps) => {
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const credit = <QuoteCredit by={by} at={at} />;

  if (href === undefined) return <View className={CAPTION_CLASS}>{credit}</View>;

  return (
    <LabelRevealContext value={reveal}>
      <Pressable
        accessibilityRole="link"
        onPress={() => openLink(href)}
        onLongPress={onLongPress}
        className={cn(CAPTION_CLASS, "self-start active:opacity-70")}
      >
        {credit}
      </Pressable>
    </LabelRevealContext>
  );
};

export const QuoteNode = ({ node, children }: NodeRendererProps) => {
  const { by, at, href } = lenientAttrs(QuoteAttrsSchema, node.attrs);

  return (
    <View className="min-w-0 gap-1.5">
      <View className="min-w-0 pl-3.5">
        <View className="absolute top-0.5 bottom-0.5 left-0 w-[3px] rounded-full bg-muted-foreground/40" />
        <TextClassContext value={QUOTE_TEXT_CLASS}>
          <InkContext value="muted">
            <BlockClamp
              labelRole="quote"
              lineHeight={QUOTE_LINE_HEIGHT}
              text={plainTextOf(node)}
              breaks={lineBreaksOf(node)}
            >
              <View className="min-w-0 gap-2">{children}</View>
            </BlockClamp>
          </InkContext>
        </TextClassContext>
      </View>
      {by || at || href ? (
        <TextClassContext value={BLOCK_UI_TYPE.meta}>
          <QuoteCaption by={by} at={at} href={href} />
        </TextClassContext>
      ) : null}
    </View>
  );
};
