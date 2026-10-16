import type { ProgressAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import { m } from "@reintersect/copy/messages";
import { progressView } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { TONE_CLASSES } from "@/components/blocks/core/tones";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";

const PERCENT_SCALE = 100;

export interface ProgressProps {
  readonly attrs: Pick<ProgressAttrs, "label" | "value" | "max" | "unit">;
}

export const Progress = ({ attrs }: ProgressProps) => {
  const view = progressView({
    value: attrs.value,
    max: attrs.max,
    unit: attrs.unit,
    hydrated: true,
  });

  return (
    <View className="min-w-0 gap-1.5">
      <View className="min-w-0 flex-row items-start justify-between gap-3">
        {attrs.label === undefined ? null : (
          <BlockLabel labelRole="meta" text={attrs.label} className={BLOCK_UI_TYPE.label} />
        )}
        <Text className={cn("ml-auto shrink-0 tabular-nums", BLOCK_UI_TYPE.meta)}>{view.text}</Text>
      </View>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={attrs.label ?? m.integration_blocks_data_progress_label()}
        accessibilityValue={{
          min: 0,
          max: PERCENT_SCALE,
          now: Math.round(view.fraction * PERCENT_SCALE),
          text: view.spoken,
        }}
        className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/[0.08]"
      >
        <View
          className={cn("h-full rounded-full", TONE_CLASSES.neutral.fill)}
          style={{ width: `${view.fraction * PERCENT_SCALE}%` }}
        />
      </View>
    </View>
  );
};
