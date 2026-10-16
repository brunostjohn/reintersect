import type { ChartAttrs, NumberDisplay } from "@reintersect/tiptap/isomorphic/blockUi";
import { m } from "@reintersect/copy/messages";
import { graphemeLength } from "@reintersect/tiptap/isomorphic/blockUi";
import { chartLabels } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array, Option } from "effect";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { BLOCK_UI_GLYPH_PX, BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useTheme } from "@/hooks/useTheme";
import { hslWithAlpha } from "@/lib/theme";
import { chartNumber } from "./plotModel";

const HEADER_CLASS = cn(BLOCK_UI_TYPE.caption, "text-tone-neutral");

export interface ChartDataToggleProps {
  readonly shown: boolean;
  readonly onToggle: () => void;
}

export const ChartDataToggle = ({ shown, onToggle }: ChartDataToggleProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ expanded: shown }}
    hitSlop={8}
    onPress={onToggle}
    className="min-h-6 justify-center self-start active:opacity-70"
  >
    <Text className="font-medium text-[13px] text-foreground/80 leading-[18px]">
      {shown
        ? m.integration_blocks_data_chart_hide_data()
        : m.integration_blocks_data_chart_show_data()}
    </Text>
  </Pressable>
);

export interface ChartDataProps {
  readonly attrs: Pick<ChartAttrs, "series">;
  readonly display: NumberDisplay;
}

const EDGE_FADE_PX = 32;

const END_TOLERANCE_PX = 2;

const CELL_GAP_PX = 12;

const COLUMN_MIN_PX = 72;

const columnWidthOf = (texts: ReadonlyArray<string>) =>
  Math.max(
    COLUMN_MIN_PX,
    Math.ceil(
      Math.max(0, ...Array.map(texts, (text) => graphemeLength(text))) * BLOCK_UI_GLYPH_PX.body,
    ),
  );

interface ScrollFrame {
  readonly content: number;
  readonly viewport: number;
  readonly offset: number;
}

const NO_FRAME: ScrollFrame = { content: 0, viewport: 0, offset: 0 };

export const ChartData = ({ attrs, display }: ChartDataProps) => {
  const theme = useTheme();
  const [frame, setFrame] = useState(NO_FRAME);
  const labels = chartLabels(attrs.series);
  const cells = Array.map(attrs.series, ({ points }) =>
    Array.map(labels, (_, row) =>
      Option.match(Array.get(points, row), {
        onNone: () => "",
        onSome: ({ value }) => chartNumber({ value, display }).exact,
      }),
    ),
  );
  const labelWidth = columnWidthOf([m.integration_blocks_data_chart_label_column(), ...labels]);
  const valueWidths = Array.map(attrs.series, ({ name }, column) =>
    columnWidthOf([name, ...(cells[column] ?? [])]),
  );
  const clipped = frame.content - frame.viewport - frame.offset > END_TOLERANCE_PX;

  return (
    <View className="min-w-0">
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onLayout={({ nativeEvent }) =>
          setFrame((current) => ({ ...current, viewport: nativeEvent.layout.width }))
        }
        onContentSizeChange={(content) => setFrame((current) => ({ ...current, content }))}
        onScroll={({ nativeEvent }) =>
          setFrame((current) => ({ ...current, offset: nativeEvent.contentOffset.x }))
        }
      >
        <View style={{ minWidth: frame.viewport }}>
          <View
            className="flex-row border-border/70 border-b py-1.5"
            style={{ columnGap: CELL_GAP_PX }}
          >
            <Text className={HEADER_CLASS} style={{ width: labelWidth }}>
              {m.integration_blocks_data_chart_label_column()}
            </Text>
            {attrs.series.map(({ name }, index) => (
              <Text
                // biome-ignore lint/suspicious/noArrayIndexKey: series columns are positional
                key={index}
                className={cn("text-right", HEADER_CLASS)}
                style={{ width: valueWidths[index] }}
              >
                {name}
              </Text>
            ))}
          </View>
          {labels.map((label, row) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: chart points are positional
            <View key={row} className="flex-row py-1.5" style={{ columnGap: CELL_GAP_PX }}>
              <Text className={BLOCK_UI_TYPE.body} style={{ width: labelWidth }}>
                {label}
              </Text>
              {cells.map((column, index) => (
                <Text
                  // biome-ignore lint/suspicious/noArrayIndexKey: series columns are positional
                  key={index}
                  className={cn("text-right tabular-nums", BLOCK_UI_TYPE.body)}
                  style={{ width: valueWidths[index] }}
                >
                  {column[row]}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {clipped ? (
        <LinearGradient
          colors={[hslWithAlpha(theme.background, 0), hslWithAlpha(theme.background, 1)]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          pointerEvents="none"
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: EDGE_FADE_PX }}
        />
      ) : null}
    </View>
  );
};
