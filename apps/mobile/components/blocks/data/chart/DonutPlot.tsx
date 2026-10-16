import type { PlotProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { donutSlices } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";
import Svg, { Circle, Path } from "react-native-svg";
import { useTheme } from "@/hooks/useTheme";
import { arcPath, donutArcs } from "./plotModel";

export const DONUT_MAX_SIZE = 220;

const DONUT_INNER_RATIO = 0.62;

const SEPARATOR_WIDTH = 2;

export const DonutPlot = ({ attrs, width, colorOf }: PlotProps) => {
  const theme = useTheme();
  const size = Math.min(width, DONUT_MAX_SIZE);
  const center = size / 2;
  const inner = center * DONUT_INNER_RATIO;
  const slices = donutSlices({
    series: attrs.series,
    otherLabel: m.integration_blocks_data_chart_other(),
    colorOf,
  });
  const arcs = donutArcs(Array.map(slices, ({ value }) => value));

  return (
    <Svg width={size} height={size}>
      {Array.map(slices, (slice, index) =>
        Option.match(arcs[index], {
          onNone: () => null,
          onSome: (arc) =>
            arc.full ? (
              <Circle
                // biome-ignore lint/suspicious/noArrayIndexKey: donut slices are positional and labels may repeat
                key={index}
                cx={center}
                cy={center}
                r={(center + inner) / 2}
                stroke={slice.color}
                strokeWidth={center - inner}
                fill="none"
              />
            ) : (
              <Path
                // biome-ignore lint/suspicious/noArrayIndexKey: donut slices are positional and labels may repeat
                key={index}
                d={arcPath({ center, outer: center, inner, arc })}
                fill={slice.color}
                stroke={theme.background}
                strokeWidth={SEPARATOR_WIDTH}
                strokeLinejoin="round"
              />
            ),
        }),
      )}
    </Svg>
  );
};
