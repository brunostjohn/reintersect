import type { IconAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { IconAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Option } from "effect";
import { AppMark } from "@/components/blocks/core/AppMark";
import { BLOCK_ICONS } from "@/components/blocks/core/blockIcons";
import { useBlockFrame } from "@/components/blocks/core/context";
import { InlineBox } from "@/components/blocks/core/InlineBox";
import { useToneInk } from "@/components/blocks/core/tones";
import { Icon } from "@/components/native/Icon";
import { useInkColor } from "./ink";

const INLINE_ICON_SIZE = 15;

const Glyph = ({ name, label, tone }: IconAttrs) => {
  const frame = useBlockFrame();
  const ink = useInkColor();
  const toned = useToneInk(tone ?? "neutral");

  return name === "app" ? (
    <AppMark
      src={frame.attribution?.iconUrl}
      imageTransformedAt={frame.attribution?.iconTransformedAt}
      size="inline"
      label={label}
    />
  ) : (
    <Icon icon={BLOCK_ICONS[name]} size={INLINE_ICON_SIZE} color={tone ? toned : ink} />
  );
};

const InlineGlyph = (attrs: IconAttrs) => (
  <InlineBox
    accessible={attrs.label !== undefined}
    accessibilityRole={attrs.label === undefined ? undefined : "image"}
    accessibilityLabel={attrs.label}
  >
    <Glyph {...attrs} />
  </InlineBox>
);

export const IconNode = ({ node }: NodeRendererProps) =>
  Option.match(decodeAttrs(IconAttrsSchema, node.attrs), {
    onNone: () => null,
    onSome: (attrs) => <InlineGlyph {...attrs} />,
  });
