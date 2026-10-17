import type { Tokens } from "marked";
import { TABLE_CELL_MIN_WIDTH } from "@reintersect/tiptap/isomorphic";
import { cn, Text } from "@reintersect/ui-react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import { MarkdownInline } from "./MarkdownInline";

const COLUMN_MAX_WIDTH = 320;
const CHARACTER_WIDTH = 9.2;
const CELL_PADDING = 32;

const ALIGN_CLASSES = { left: "text-left", center: "text-center", right: "text-right" } as const;

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
});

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
        style={{ flexBasis: widths[index], flexGrow: widths[index], flexShrink: 0 }}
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
  const widths = token.header.map((cell, column) =>
    columnWidth([cell, ...token.rows.flatMap((row) => row[column] ?? [])]),
  );

  return (
    <View className="overflow-hidden rounded-xl border border-border">
      <ScrollView
        horizontal
        nestedScrollEnabled
        alwaysBounceHorizontal={false}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fill}
      >
        <View style={styles.fill}>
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
