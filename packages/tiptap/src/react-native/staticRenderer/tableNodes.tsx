import type { TableLayoutSegment } from "./tableLayout";
import type { NodeRendererProps } from "./types";
import { cn, TextClassContext } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useContext, useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { blockGapClass } from "./blockSpacing";
import { useBlockFrame } from "./context";
import { tableLayout } from "./tableLayout";

const ALIGN_CLASSES = {
  left: "text-left",
  center: "text-center",
  right: "text-right",
} as const;

interface TableSegmentProps {
  segment: TableLayoutSegment;
  scale: number;
  firstRow: boolean;
  lastSegment: boolean;
  renderElement: NodeRendererProps["renderElement"];
}

const TableSegment = ({
  segment,
  scale,
  firstRow,
  lastSegment,
  renderElement,
}: TableSegmentProps) => {
  const textClass = useContext(TextClassContext);
  const frame = useBlockFrame();
  const content = useMemo(
    () =>
      segment.kind === "cell"
        ? segment.cell.content?.map((child) =>
            renderElement({ content: child, parent: segment.cell }),
          )
        : null,
    [segment, renderElement],
  );
  const separators = cn(
    frame.rule,
    !firstRow && segment.kind !== "covered" && "border-t-hairline",
    !lastSegment && "border-r-hairline",
  );
  const style = { width: segment.width * scale };

  if (segment.kind !== "cell") {
    return <View className={cn(separators, segment.header && "bg-muted")} style={style} />;
  }

  const align = Option.match(segment.align, {
    onNone: () => undefined,
    onSome: (value) => ALIGN_CLASSES[value],
  });

  return (
    <View className={cn("px-3 py-2", separators, segment.header && "bg-muted")} style={style}>
      <TextClassContext.Provider
        value={cn(textClass, "text-subhead", segment.header && "font-semibold", align)}
      >
        {content}
      </TextClassContext.Provider>
    </View>
  );
};

export const TableNode = ({ node, parent, renderElement }: NodeRendererProps) => {
  const layout = useMemo(() => tableLayout(node), [node]);
  const frame = useBlockFrame();
  const [available, setAvailable] = useState(0);
  const scale = layout.width > 0 && available > layout.width ? available / layout.width : 1;

  if (layout.rows.length === 0) return null;

  return (
    <View
      className={cn(
        "overflow-hidden rounded-xl border-hairline",
        frame.edge,
        blockGapClass(parent, node),
      )}
      onLayout={(event) =>
        setAvailable(event.nativeEvent.layout.width - StyleSheet.hairlineWidth * 2)
      }
    >
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
      >
        <View style={{ width: layout.width * scale }}>
          {layout.rows.map((row, rowIndex) => (
            <View key={row.key} className="flex-row">
              {row.segments.map((segment, segmentIndex) => (
                <TableSegment
                  key={segment.key}
                  segment={segment}
                  scale={scale}
                  firstRow={rowIndex === 0}
                  lastSegment={segmentIndex === row.segments.length - 1}
                  renderElement={renderElement}
                />
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

export const TablePartNode = ({ children }: NodeRendererProps) => <>{children}</>;
