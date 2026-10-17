import type { CardEdge } from "@/components/lists/types";
import { cardRows } from "@/components/lists/cardSectionItems";

export type CustomEmojiItem<E> =
  | { readonly kind: "label"; readonly key: string }
  | {
      readonly kind: "emoji" | "editingEmoji";
      readonly key: string;
      readonly emoji: E;
      readonly edge: CardEdge;
    };

export interface CustomEmojiItemsOptions<E> {
  readonly emoji: ReadonlyArray<E>;
  readonly editingId: string | null;
}

const rowKind = (id: string, editingId: string | null) =>
  id === editingId ? ("editingEmoji" as const) : ("emoji" as const);

export const customEmojiItems = <E extends { readonly id: string }>({
  emoji,
  editingId,
}: CustomEmojiItemsOptions<E>): ReadonlyArray<CustomEmojiItem<E>> => {
  if (emoji.length === 0) return [];

  return [
    { kind: "label", key: "label" },
    ...cardRows(emoji).map(({ row, edge }) => ({
      kind: rowKind(row.id, editingId),
      key: row.id,
      emoji: row,
      edge,
    })),
  ];
};
