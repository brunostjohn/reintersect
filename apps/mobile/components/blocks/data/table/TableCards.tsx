import type {
  StackedTableRow,
  TableColumn,
  TableRow,
  TableSort,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { DispatchFeedback } from "@/components/blocks/core/types";
import { cellText, stackedTableRows } from "@reintersect/tiptap/isomorphic/blockUiView";
import { useId } from "react";
import { Pressable, View } from "react-native";
import { BlockGlyph } from "@/components/blocks/core/BlockGlyph";
import { LabelRevealContext, useLabelReveal } from "@/components/blocks/core/BlockLabel";
import { InertContext } from "@/components/blocks/core/inert";
import { ShowMoreHostContext, useShowMoreHost } from "@/components/blocks/core/ShowMore";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { BlockListGrid, BlockListRow } from "@/components/blocks/data/BlockListGrid";
import { useTheme } from "@/hooks/useTheme";
import { ColumnHeading } from "./SortHeader";
import { TableCell } from "./TableCell";
import { TableRowMenu } from "./TableRowMenu";

interface CardTitleProps {
  readonly card: StackedTableRow;
}

const CardTitle = ({ card }: CardTitleProps) => {
  const theme = useTheme();
  const openLink = useBlockOpenLink();
  const { reveal, onLongPress } = useLabelReveal();
  const { host, toggle } = useShowMoreHost();
  const title = <TableCell view={card.title} column={card.titleColumn} className="font-medium" />;
  const { href } = card;

  if (href === undefined) return <View className="min-w-0 flex-1">{title}</View>;

  return (
    <View className="min-w-0 flex-1">
      <ShowMoreHostContext value={host}>
        <LabelRevealContext value={reveal}>
          <Pressable
            accessibilityRole="link"
            hitSlop={4}
            onPress={() => openLink(href)}
            onLongPress={onLongPress}
            className="min-w-0 flex-row items-start gap-1 active:opacity-70"
          >
            <InertContext value={true}>
              <View className="min-w-0 shrink">{title}</View>
            </InertContext>
            <View className="h-5 justify-center">
              <BlockGlyph name="arrow-up-right" size={14} color={theme.mutedForeground} />
            </View>
          </Pressable>
        </LabelRevealContext>
      </ShowMoreHostContext>
      {toggle}
    </View>
  );
};

interface TableCardProps {
  readonly card: StackedTableRow;
  readonly menus: boolean;
  readonly feedback: DispatchFeedback;
}

const TableCard = ({ card, menus, feedback }: TableCardProps) => {
  const fieldId = useId();
  const { menu } = card;

  return (
    <View
      testID="tableCard"
      role="listitem"
      className="min-w-0 gap-1.5 rounded-lg bg-foreground/[0.04] px-3 py-2.5"
    >
      <View className="min-w-0 flex-row items-start gap-2">
        <CardTitle card={card} />
        {menus && menu !== undefined && menu.length > 0 ? (
          <TableRowMenu items={menu} row={cellText(card.title)} feedback={feedback} />
        ) : null}
      </View>
      {card.fields.length > 0 ? (
        <BlockListGrid kind="facts" inline>
          {card.fields.map(({ column, view }) => (
            <BlockListRow
              key={column.key}
              titleId={`${fieldId}-${column.key}`}
              title={<ColumnHeading column={column} />}
              description={<TableCell view={view} column={column} />}
            />
          ))}
        </BlockListGrid>
      ) : null}
    </View>
  );
};

export interface TableCardsProps {
  readonly columns: ReadonlyArray<TableColumn>;
  readonly rows: ReadonlyArray<TableRow>;
  readonly sort: TableSort | undefined;
  readonly onSort: (key: string) => void;
  readonly menus: boolean;
  readonly feedback: DispatchFeedback;
}

export const TableCards = ({ columns, rows, menus, feedback }: TableCardsProps) => (
  <View role="list" className="min-w-0 gap-2">
    {stackedTableRows({ columns, rows }).map((card) => (
      <TableCard key={card.key} card={card} menus={menus} feedback={feedback} />
    ))}
  </View>
);
