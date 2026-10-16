import type { TableColumn, TableRow, TableSort } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type { DispatchFeedback } from "@/components/blocks/core/types";
import { cellText, rowCell } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Pressable, View } from "react-native";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";
import { InertContext } from "@/components/blocks/core/inert";
import { ShowMoreHostContext, useShowMoreHost } from "@/components/blocks/core/ShowMore";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { CellFrame, edgesOf, MENU_WIDTH, useColumnWidths } from "./columns";
import { ColumnHeading, SortHeader } from "./SortHeader";
import { TableCell } from "./TableCell";
import { TableRowMenu } from "./TableRowMenu";

interface ColumnLayout {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly widths: ReadonlyMap<string, number>;
  readonly onMeasure: (key: string, width: number) => void;
  readonly menus: boolean;
}

interface GridRowProps {
  readonly row: TableRow;
  readonly layout: ColumnLayout;
  readonly feedback: DispatchFeedback;
}

interface TitleLinkProps {
  readonly href: string;
  readonly children: ReactNode;
}

const TitleLink = ({ href, children }: TitleLinkProps) => {
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const { host, toggle } = useShowMoreHost();

  return (
    <View className="min-w-0">
      <ShowMoreHostContext value={host}>
        <LabelRevealContext value={reveal}>
          <Pressable
            accessibilityRole="link"
            hitSlop={4}
            onPress={() => openLink(href)}
            onLongPress={onLongPress}
            className="min-w-0 active:opacity-70"
          >
            <InertContext value={true}>{children}</InertContext>
          </Pressable>
        </LabelRevealContext>
      </ShowMoreHostContext>
      {toggle}
    </View>
  );
};

const GridRow = ({ row, layout, feedback }: GridRowProps) => {
  const { href, menu } = row;
  const { columns, widths, onMeasure, menus } = layout;

  return (
    <View className="flex-row">
      {columns.map((column, index) => {
        const cell = (
          <TableCell
            view={rowCell(row, column)}
            column={column}
            className={index === 0 ? "font-medium" : undefined}
          />
        );

        return (
          <CellFrame
            key={column.key}
            column={column}
            edges={edgesOf({ index, count: columns.length, menus })}
            width={widths.get(column.key)}
            onMeasure={onMeasure}
            className="py-2"
          >
            {index === 0 && href !== undefined ? <TitleLink href={href}>{cell}</TitleLink> : cell}
          </CellFrame>
        );
      })}
      {menus ? (
        <View className="items-end justify-center py-1 pl-1" style={{ width: MENU_WIDTH }}>
          {menu !== undefined && menu.length > 0 ? (
            <TableRowMenu
              items={menu}
              row={cellText(rowCell(row, columns[0]))}
              feedback={feedback}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export interface TableGridProps {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly rows: ReadonlyArray<TableRow>;
  readonly sort: TableSort | undefined;
  readonly onSort: (key: string) => void;
  readonly menus: boolean;
  readonly feedback: DispatchFeedback;
}

export const TableGrid = ({ columns, rows, sort, onSort, menus, feedback }: TableGridProps) => {
  const { widths, measure } = useColumnWidths();
  const layout: ColumnLayout = { columns, widths, onMeasure: measure, menus };

  return (
    <View className="min-w-0">
      <View className="min-h-9 flex-row border-border/70 border-b">
        {columns.map((column, index) => (
          <CellFrame
            key={column.key}
            column={column}
            edges={edgesOf({ index, count: columns.length, menus })}
            width={widths.get(column.key)}
            onMeasure={measure}
            className="py-2"
          >
            {column.sortable ? (
              <SortHeader column={column} sort={sort} onSort={onSort} />
            ) : (
              <ColumnHeading column={column} />
            )}
          </CellFrame>
        ))}
        {menus ? <View style={{ width: MENU_WIDTH }} /> : null}
      </View>
      {rows.map((row) => (
        <GridRow key={row.key} row={row} layout={layout} feedback={feedback} />
      ))}
    </View>
  );
};
