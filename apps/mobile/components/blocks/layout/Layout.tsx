import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { columnTrackCount, isSingleChildRow } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { createContext, useContext } from "react";
import { View } from "react-native";
import { FlowChildren, useFlowEntries } from "@/components/blocks/core/FlowChildren";
import { BlockWidthContext, useBlockWidth, useMeasuredWidth } from "@/components/blocks/core/width";

const ACCESSORY_TYPES: ReadonlyArray<string> = ["uiButton", "uiMenu"];

interface Track {
  readonly sideBySide: boolean;
  readonly width: number | undefined;
}

const TrackContext = createContext<Track>({ sideBySide: false, width: undefined });

export const StackNode = ({ node, children }: NodeRendererProps) => {
  const entries = useFlowEntries(node);

  return (
    <View className="min-w-0">
      <FlowChildren entries={entries}>{children}</FlowChildren>
    </View>
  );
};

export const RowNode = ({ node, children }: NodeRendererProps) => {
  const items = Array.ensure(children);
  const [leading, trailing] = Array.partition(
    Array.map(items, (_, index) => index),
    (index) => Array.contains(ACCESSORY_TYPES, node.content?.[index]?.type ?? ""),
  );

  if (isSingleChildRow(node)) return items[0];

  return (
    <View className="min-w-0 flex-row items-center gap-2">
      <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-x-2 gap-y-1">
        {leading.map((index) => (
          <View key={index} className="min-w-0 max-w-full shrink">
            {items[index]}
          </View>
        ))}
      </View>
      {trailing.length > 0 ? (
        <View className="max-w-[65%] shrink-0 flex-row flex-wrap items-center justify-end gap-1">
          {trailing.map((index) => (
            <View key={index} className="min-w-0 max-w-full">
              {items[index]}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
};

const SIDE_BY_SIDE_GAP_PX = 24;

export const ColumnsNode = ({ node, children }: NodeRendererProps) => {
  const { width, onLayout } = useMeasuredWidth();
  const count = node.content?.length === 3 ? 3 : 2;
  const tracks = columnTrackCount({ count, width });
  const track = tracks > 1 ? (width - SIDE_BY_SIDE_GAP_PX * (tracks - 1)) / tracks : width;

  return (
    <View
      testID={`blockColumns-${tracks}`}
      onLayout={onLayout}
      className={cn("min-w-0", tracks > 1 ? "flex-row gap-6" : "gap-3")}
    >
      <TrackContext value={{ sideBySide: tracks > 1, width: track }}>{children}</TrackContext>
    </View>
  );
};

export const ColumnNode = ({ node, children }: NodeRendererProps) => {
  const { sideBySide, width } = useContext(TrackContext);
  const outer = useBlockWidth();
  const entries = useFlowEntries(node);

  return (
    <View className={cn("min-w-0", sideBySide && "flex-1 basis-0")}>
      <BlockWidthContext value={width ?? outer}>
        <FlowChildren entries={entries}>{children}</FlowChildren>
      </BlockWidthContext>
    </View>
  );
};
