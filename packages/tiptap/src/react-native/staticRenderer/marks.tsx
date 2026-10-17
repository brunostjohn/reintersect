import type { MarkRendererProps } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { hslWithAlpha, THEME } from "@reintersect/ui-react-native/theme";
import { Option, Schema } from "effect";
import { useColorScheme } from "nativewind";
import { Text as InlineText, Linking, View } from "react-native";
import { sanitizeUrl } from "#isomorphic/nodes/utils.ts";
import { ProvenanceAttrsSchema } from "#isomorphic/provenance/attrs.ts";
import { TextReactionMarkAttrsSchema } from "#react-native/textReactions/markTextReactions.ts";
import { LineStrut, useInlineBoxAlignment, WORD_JOINER } from "./chip";
import { usePressGuard, useTiptapContentOptions } from "./context";
import { TextReactionMarker } from "./textReactionMarker";
import { MONO_FONT_CLASS } from "./typography";

const CODE_CHIP_MAX_LENGTH = 32;
const HAIR_SPACE = "\u200A";
const CODE_CHIP_SURFACE_STYLE = { borderCurve: "continuous" } as const;
const CITATION_UNDERLINE_ALPHA = 0.7;

export const BoldMark = ({ children }: MarkRendererProps) => (
  <InlineText className="font-semibold">{children}</InlineText>
);

export const ItalicMark = ({ children }: MarkRendererProps) => (
  <InlineText className="italic">{children}</InlineText>
);

export const StrikeMark = ({ children }: MarkRendererProps) => (
  <InlineText className="line-through">{children}</InlineText>
);

export const UnderlineMark = ({ children }: MarkRendererProps) => (
  <InlineText className="underline">{children}</InlineText>
);

export const CodeMark = ({ node, children }: MarkRendererProps) => {
  const code = node.text ?? "";

  if (code.length > CODE_CHIP_MAX_LENGTH) {
    return (
      <InlineText className="bg-muted">
        {HAIR_SPACE}
        <InlineText className={cn("font-normal", MONO_FONT_CLASS)}>{children}</InlineText>
        {HAIR_SPACE}
      </InlineText>
    );
  }

  return <CodeChip code={code} />;
};

const CodeChip = ({ code }: { code: string }) => {
  const alignment = useInlineBoxAlignment();

  return (
    <View className="flex-row items-center px-1.5" style={alignment.style}>
      <View
        pointerEvents="none"
        className="absolute inset-x-0 top-0.5 bottom-0.5 rounded-md border border-foreground/10 bg-muted/60"
        style={CODE_CHIP_SURFACE_STYLE}
      />
      <LineStrut onTextLayout={alignment.onStrutLayout} />
      <Text
        numberOfLines={1}
        className={cn("font-normal text-[14px] text-primary", MONO_FONT_CLASS)}
      >
        {code}
      </Text>
    </View>
  );
};

export const LinkMark = ({ mark, children }: MarkRendererProps) => {
  const { onOpenLink } = useTiptapContentOptions();
  const guard = usePressGuard();
  const href = sanitizeUrl(mark.attrs?.href);

  const handlePress = () => {
    if (!href) return;
    if (onOpenLink) {
      onOpenLink(href);
      return;
    }
    Linking.openURL(href).catch(() => {});
  };

  return (
    <InlineText
      className="text-blue-600 underline dark:text-blue-400"
      accessibilityRole={href ? "link" : undefined}
      onPress={href ? guard(handlePress) : undefined}
    >
      {children}
    </InlineText>
  );
};

export const ProvenanceMark = ({ mark, children }: MarkRendererProps) => {
  const { onPressProvenance } = useTiptapContentOptions();
  const guard = usePressGuard();
  const { colorScheme } = useColorScheme();
  const attrs = Option.getOrUndefined(
    Schema.decodeUnknownOption(ProvenanceAttrsSchema)(mark.attrs),
  );
  if (!attrs) return <>{children}</>;

  return (
    <InlineText
      accessibilityRole={onPressProvenance ? "button" : undefined}
      onPress={onPressProvenance ? guard(() => onPressProvenance(attrs.sources)) : undefined}
      style={{
        textDecorationLine: "underline",
        textDecorationColor: hslWithAlpha(
          THEME[colorScheme ?? "light"].mutedForeground,
          CITATION_UNDERLINE_ALPHA,
        ),
      }}
    >
      {children}
    </InlineText>
  );
};

export const TextReactionMark = ({ mark, children }: MarkRendererProps) => {
  const { onPressTextReaction } = useTiptapContentOptions();
  const guard = usePressGuard();
  const attrs = Option.getOrUndefined(
    Schema.decodeUnknownOption(TextReactionMarkAttrsSchema)(mark.attrs),
  );
  if (!attrs) return <>{children}</>;

  const press = onPressTextReaction ? () => onPressTextReaction(attrs.key) : undefined;

  return (
    <>
      <InlineText className="bg-brand-500/15 dark:bg-brand-400/20" onPress={press && guard(press)}>
        {children}
      </InlineText>
      {attrs.marker === null ? null : WORD_JOINER}
      {attrs.marker === null ? null : <TextReactionMarker marker={attrs.marker} onPress={press} />}
    </>
  );
};
