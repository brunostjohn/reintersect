import type { TableCellView } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";

export type RowLinkTarget<Key> =
  | { readonly kind: "cell"; readonly key: Key }
  | { readonly kind: "icon" }
  | { readonly kind: "none" };

const LINKABLE_KINDS: ReadonlyArray<TableCellView["kind"]> = [
  "text",
  "number",
  "time",
  "status",
  "badge",
];

export const isLinkableCell = (view: TableCellView) => Array.contains(LINKABLE_KINDS, view.kind);

export interface RowLinkTargetOptions<Key> {
  readonly href: string | undefined;
  readonly cells: ReadonlyArray<{ readonly key: Key; readonly view: TableCellView }>;
}

export const rowLinkTarget = <Key>({
  href,
  cells,
}: RowLinkTargetOptions<Key>): RowLinkTarget<Key> => {
  if (href === undefined) return { kind: "none" };

  return Option.match(
    Array.findFirst(cells, ({ view }) => isLinkableCell(view)),
    {
      onNone: (): RowLinkTarget<Key> => ({ kind: "icon" }),
      onSome: ({ key }): RowLinkTarget<Key> => ({ kind: "cell", key }),
    },
  );
};
