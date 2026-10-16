import type { TableColumn } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import { columnAlign } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn } from "@reintersect/ui-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";

const CELL_PADDING = 12;

const MIN_WRAP_WIDTH = 96;

export const MENU_WIDTH = 40;

const wraps = ({ kind }: TableColumn) => kind === "text" || kind === "link";

const cellStyle = (column: TableColumn, width: number | undefined) => ({
  flexBasis: width ?? 0,
  flexGrow: width ?? 1,
  flexShrink: 1,
  minWidth: wraps(column) ? Math.min(width ?? 0, MIN_WRAP_WIDTH) : 0,
});

const ALIGN_SELF = { start: "self-start", end: "self-end" } as const;

export const useColumnWidths = () => {
  const [widths, setWidths] = useState<ReadonlyMap<string, number>>(() => new Map());
  const measure = useCallback((key: string, width: number) => {
    const next = Math.ceil(width);

    setWidths((current) =>
      (current.get(key) ?? 0) >= next ? current : new Map(current).set(key, next),
    );
  }, []);

  return { widths, measure };
};

interface CellFrameProps {
  readonly column: TableColumn;
  readonly edges: { readonly first: boolean; readonly last: boolean };
  readonly width: number | undefined;
  readonly onMeasure: (key: string, width: number) => void;
  readonly className?: string;
  readonly children: ReactNode;
}

export const CellFrame = ({
  column,
  edges,
  width,
  onMeasure,
  className,
  children,
}: CellFrameProps) => {
  const padding = (edges.first ? 0 : CELL_PADDING) + (edges.last ? 0 : CELL_PADDING);

  return (
    <View
      className={cn(
        "min-w-0 justify-center",
        !edges.first && "pl-3",
        !edges.last && "pr-3",
        className,
      )}
      style={cellStyle(column, width)}
    >
      <View
        className={cn("max-w-full", ALIGN_SELF[columnAlign(column)])}
        onLayout={({ nativeEvent }) => onMeasure(column.key, nativeEvent.layout.width + padding)}
      >
        {children}
      </View>
    </View>
  );
};

interface EdgeOptions {
  readonly index: number;
  readonly count: number;
  readonly menus: boolean;
}

export const edgesOf = ({ index, count, menus }: EdgeOptions) => ({
  first: index === 0,
  last: index === count - 1 && !menus,
});
