import type { BlockUiAttribution } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { AppMark } from "@/components/blocks/core/AppMark";
import {
  BlockLabel,
  LabelRevealContext,
  useLabelReveal,
} from "@/components/blocks/core/BlockLabel";
import { TONE_CLASSES } from "@/components/blocks/core/tones";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";

const attributionLabel = (attribution: BlockUiAttribution | undefined) => {
  if (!attribution) return m.integration_blocks_frame_attribution_unknown();
  if (attribution.workspace) {
    return m.integration_blocks_frame_attribution_workspace({
      app: attribution.name,
      workspace: attribution.workspace,
    });
  }

  return m.integration_blocks_frame_attribution({ app: attribution.name });
};

const DevChip = () => (
  <View
    accessible
    accessibilityLabel={m.integration_blocks_frame_dev_install()}
    className="shrink-0 rounded-full bg-foreground/[0.07] px-1.5"
  >
    <Text className={cn("font-medium text-[11px] leading-[18px]", TONE_CLASSES.neutral.ink)}>
      {m.integration_blocks_frame_dev_chip()}
    </Text>
  </View>
);

export interface BlockAttributionProps {
  readonly attribution?: BlockUiAttribution;
  readonly fromDevInstall?: boolean;
}

export const BlockAttribution = ({
  attribution,
  fromDevInstall = false,
}: BlockAttributionProps) => {
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();

  if (attribution?.system === true) return null;

  const href = attribution?.href;
  const mark = (
    <>
      <AppMark
        src={attribution?.iconUrl}
        imageTransformedAt={attribution?.iconTransformedAt}
        size="label"
      />
      <BlockLabel
        labelRole="meta"
        text={attributionLabel(attribution)}
        className={cn("text-[12.5px] leading-5", TONE_CLASSES.neutral.ink)}
      />
      {fromDevInstall ? <DevChip /> : null}
    </>
  );

  if (href === undefined) {
    return <View className="min-w-0 flex-row items-center gap-1.5">{mark}</View>;
  }

  return (
    <LabelRevealContext value={reveal}>
      <Pressable
        accessibilityRole="link"
        onPress={() => openLink(href)}
        onLongPress={onLongPress}
        className="min-w-0 max-w-full flex-row items-center gap-1.5 self-start active:opacity-70"
      >
        {mark}
      </Pressable>
    </LabelRevealContext>
  );
};
