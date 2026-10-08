import type { Tokens } from "marked";
import { TABLE_CELL_MIN_WIDTH } from "@reintersect/tiptap/isomorphic";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { MarkdownInline } from "./MarkdownInline";

const COLUMN_MAX_WIDTH = 320;
const CHARACTER_WIDTH = 9.2;
const CELL_PADDING = 32;

const ALIGN_CLASSES = { left: "text-left", center: "text-center", right: "text-right" } as const;

const textWidth = (characters: number) => characters * CHARACTER_WIDTH + CELL_PADDING;

const columnWidth = (cells: readonly Tokens.TableCell[]) =>
  Math.min(
    COLUMN_MAX_WIDTH,
    Math.max(TABLE_CELL_MIN_WIDTH, ...cells.map((cell) => textWidth(cell.text.length))),
  );

interface TableRowProps {
  cells: readonly Tokens.TableCell[];
  widths: readonly number[];
  header: boolean;
}

const TableRow = ({ cells, widths, header }: TableRowProps) => (
  <View className={cn("flex-row", header ? "bg-muted" : "border-border border-t")}>
    {cells.map((cell, index) => (
      <View
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed table cells have no stable identity
        key={index}
        className="justify-center px-3 py-2"
        style={{ width: widths[index] }}
      >
        <Text
          className={cn(
            "text-subhead",
            header && "font-semibold",
            cell.align ? ALIGN_CLASSES[cell.align] : undefined,
          )}
        >
          <MarkdownInline tokens={cell.tokens} />
        </Text>
      </View>
    ))}
  </View>
);

export const MarkdownTable = ({ token }: { token: Tokens.Table }) => {
  const [available, setAvailable] = useState(0);
  const natural = token.header.map((cell, column) =>
    columnWidth([cell, ...token.rows.flatMap((row) => row[column] ?? [])]),
  );
  const total = natural.reduce((sum, width) => sum + width, 0);
  const scale = total > 0 && available > total ? available / total : 1;
  const widths = natural.map((width) => width * scale);

  return (
    <View
      className="overflow-hidden rounded-xl border border-border"
      onLayout={(event) => setAvailable(event.nativeEvent.layout.width - 2)}
    >
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
      >
        <View>
          <TableRow cells={token.header} widths={widths} header />
          {token.rows.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: parsed table rows have no stable identity
            <TableRow key={index} cells={row} widths={widths} header={false} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
};
