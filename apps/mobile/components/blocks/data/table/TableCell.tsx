import type { TableCellView, TableColumn } from "@reintersect/tiptap/isomorphic/blockUiView";
import { numberCellText, timeLabel } from "@reintersect/tiptap/isomorphic/blockUiView";
import { cn, Text } from "@reintersect/ui-react-native";
import { Match, Option } from "effect";
import { Pressable } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { useInert } from "@/components/blocks/core/inert";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { Badge, PersonChip, Status } from "@/components/blocks/data/inline";

export interface TableCellProps {
  readonly view: TableCellView;
  readonly column: TableColumn;
  readonly className?: string;
}

export const TableCell = ({ view, column, className }: TableCellProps) => {
  const openLink = useBlockOpenLink();
  const inert = useInert();
  const textClass = cn(BLOCK_UI_TYPE.body, className);

  return Match.value(view).pipe(
    Match.discriminatorsExhaustive("kind")({
      empty: () => null,
      text: ({ text }) => <BlockLabel labelRole="cell" text={text} className={textClass} />,
      number: ({ value }) => {
        const shown = numberCellText({ value, column, hydrated: true });

        return (
          <Text accessibilityLabel={shown.exact} className={cn(textClass, "tabular-nums")}>
            {shown.text}
          </Text>
        );
      },
      status: (status) => (
        <Text>
          <Status attrs={status} />
        </Text>
      ),
      person: ({ person }) => (
        <Text>
          <PersonChip attrs={person} />
        </Text>
      ),
      time: ({ datetime, dateOnly }) =>
        Option.match(
          timeLabel({
            datetime,
            format: dateOnly ? "date" : "datetime",
            now: Date.now(),
            hydrated: true,
          }),
          {
            onNone: () => null,
            onSome: ({ label }) => <Text className={cn(textClass, "tabular-nums")}>{label}</Text>,
          },
        ),
      badge: (badge) => (
        <Text>
          <Badge attrs={badge} />
        </Text>
      ),
      link: ({ label, href }) =>
        inert ? (
          <Text className={cn(textClass, "text-tone-info underline")}>{label}</Text>
        ) : (
          <Pressable
            accessibilityRole="link"
            hitSlop={4}
            onPress={() => openLink(href)}
            className="min-h-5 max-w-full self-start active:opacity-70"
          >
            <Text className={cn(textClass, "text-tone-info underline")}>{label}</Text>
          </Pressable>
        ),
    }),
  );
};
