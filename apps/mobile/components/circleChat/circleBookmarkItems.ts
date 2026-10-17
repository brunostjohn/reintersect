import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export interface BookmarkMenuRow {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly emoji: string | null;
  readonly parentId: string | null;
}

export const bookmarkLinkCount = (rows: ReadonlyArray<Pick<BookmarkMenuRow, "kind">>) =>
  Array.filter(rows, ({ kind }) => kind === "link").length;

const bookmarkLabel = ({ emoji, name }: BookmarkMenuRow) =>
  emoji && !emoji.startsWith("custom:") ? `${emoji}  ${name}` : name;

interface BookmarkMenuOptions<TRow extends BookmarkMenuRow> {
  readonly rows: ReadonlyArray<TRow>;
  readonly canManage: boolean;
  readonly atLimit: boolean;
  readonly onOpen: (row: TRow) => void;
  readonly onAdd: () => void;
  readonly onNewFolder?: () => void;
}

export const bookmarkMenuItems = <TRow extends BookmarkMenuRow>({
  rows,
  canManage,
  atLimit,
  onOpen,
  onAdd,
  onNewFolder,
}: BookmarkMenuOptions<TRow>): ReadonlyArray<NativeMenuItem> => {
  const linkItem = (row: TRow) => ({
    label: bookmarkLabel(row),
    onPress: () => onOpen(row),
  });

  const folderItem = (folder: TRow) => {
    const links = Array.filter(rows, ({ parentId }) => parentId === folder.id);

    return links.length === 0
      ? { label: bookmarkLabel(folder), disabled: true }
      : { label: bookmarkLabel(folder), submenu: Array.map(links, linkItem) };
  };

  const topLevel = Array.filter(rows, ({ parentId }) => parentId === null);
  const listed =
    topLevel.length === 0
      ? [{ label: m.circle_about_bookmarks_empty(), disabled: true }]
      : Array.map(topLevel, (row) => (row.kind === "folder" ? folderItem(row) : linkItem(row)));

  if (!canManage) return listed;

  return [
    ...listed,
    {
      inline: true,
      label: "",
      submenu: [
        { label: m.circles_bookmarks_add(), icon: "plus", disabled: atLimit, onPress: onAdd },
        ...(onNewFolder === undefined
          ? []
          : [
              {
                label: m.circles_bookmarks_new_folder(),
                icon: "folder-plus" as const,
                onPress: onNewFolder,
              },
            ]),
      ],
    },
  ];
};
