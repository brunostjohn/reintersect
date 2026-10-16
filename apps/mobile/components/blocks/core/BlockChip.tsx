import type { ChipGlyph, ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import { cn } from "@reintersect/ui-react-native";
import { Match } from "effect";
import { Pressable, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { BlockGlyph } from "./BlockGlyph";
import { BlockIcon } from "./BlockIcon";
import { BlockLabel, LabelRevealContext, useLabelReveal } from "./BlockLabel";
import { InlineBox } from "./InlineBox";
import { useInert } from "./inert";
import { TONE_CLASSES, useToneInk } from "./tones";
import { BLOCK_UI_TYPE } from "./type";
import { useBlockOpenLink } from "./useBlockOpenLink";

const CHIP_GLYPH_SIZE = 12;

interface ChipMarkProps {
  readonly glyph: ChipGlyph;
  readonly tone: ToneRole;
}

const ChipMark = ({ glyph, tone }: ChipMarkProps) => {
  const theme = useTheme();
  const ink = useToneInk(tone);

  return Match.value(glyph).pipe(
    Match.discriminatorsExhaustive("kind")({
      none: () => null,
      tone: ({ glyph: name }) => <BlockGlyph name={name} size={CHIP_GLYPH_SIZE} color={ink} />,
      icon: ({ name }) => (
        <View className="opacity-80">
          <BlockIcon name={name} size={CHIP_GLYPH_SIZE} color={theme.foreground} />
        </View>
      ),
      swatch: ({ color }) => (
        <View
          className="size-2 rounded-full border border-foreground/15"
          style={{ backgroundColor: color }}
        />
      ),
    }),
  );
};

export interface BlockChipProps {
  readonly tone: ToneRole;
  readonly label: string;
  readonly glyph: ChipGlyph;
  readonly spoken?: string;
  readonly leading?: ReactNode;
  readonly href?: string;
  readonly onPress?: () => void;
  readonly dataType: string;
}

export const BlockChip = ({
  tone,
  label,
  glyph,
  spoken,
  leading,
  href,
  onPress,
  dataType,
}: BlockChipProps) => {
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const inert = useInert();
  const linked = onPress ?? (href === undefined ? undefined : () => openLink(href));
  const press = inert ? undefined : linked;
  const face = (
    <View
      className={cn(
        "min-h-5 max-w-full flex-row items-center gap-1 rounded-full px-2",
        leading !== undefined && "pl-0.5",
        glyph.kind === "swatch" && "pl-1.5",
        TONE_CLASSES[tone].soft,
      )}
    >
      {leading}
      <ChipMark glyph={glyph} tone={tone} />
      <BlockLabel
        labelRole="chip"
        text={label}
        className={cn(BLOCK_UI_TYPE.caption, TONE_CLASSES[tone].chipText)}
      />
    </View>
  );

  return (
    <InlineBox className="max-w-full" testID={dataType}>
      {press === undefined ? (
        <LabelRevealContext value={undefined}>
          <View accessible accessibilityLabel={spoken ?? label} className="max-w-full">
            {face}
          </View>
        </LabelRevealContext>
      ) : (
        <LabelRevealContext value={reveal}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={spoken ?? label}
            hitSlop={4}
            onPress={press}
            onLongPress={onLongPress}
            className="max-w-full active:opacity-70"
          >
            {face}
          </Pressable>
        </LabelRevealContext>
      )}
    </InlineBox>
  );
};
