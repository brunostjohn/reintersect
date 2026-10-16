import type { ChartAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ChartSlot } from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import { chartDataState } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useTheme } from "@/hooks/useTheme";
import { ChartData, ChartDataToggle } from "./ChartData";
import { ChartLegend } from "./ChartLegend";
import { ChartPlot } from "./ChartPlot";
import { chartSummary, displayOf } from "./plotModel";

export interface ChartProps {
  readonly attrs: Pick<ChartAttrs, "kind" | "title" | "series" | "format" | "unit" | "currency">;
}

export const Chart = ({ attrs }: ChartProps) => {
  const theme = useTheme();
  const [shown, setShown] = useState(false);
  const colorOf = (slot: ChartSlot) => theme[`blockChart${slot}` as const];
  const display = displayOf(attrs);

  return (
    <View className="min-w-0 gap-2">
      <BlockLabel labelRole="title" text={attrs.title} className={BLOCK_UI_TYPE.label} />
      {chartDataState(attrs.series) === "empty" ? (
        <Text className={BLOCK_UI_TYPE.meta}>{m.integration_blocks_data_chart_empty()}</Text>
      ) : (
        <>
          <ChartLegend attrs={attrs} display={display} colorOf={colorOf} />
          <View accessible accessibilityRole="image" accessibilityLabel={chartSummary(attrs)}>
            <ChartPlot attrs={attrs} display={display} colorOf={colorOf} />
          </View>
          <ChartDataToggle shown={shown} onToggle={() => setShown(!shown)} />
          {shown ? <ChartData attrs={attrs} display={display} /> : null}
        </>
      )}
    </View>
  );
};
