import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

interface MenuRow {
  readonly id: string;
  readonly kind: "link" | "folder";
  readonly name: string;
  readonly href: string | null;
  readonly parentId: string | null;
}

export interface AboutBookmarkMenuOptions<Row extends MenuRow> {
  readonly row: Row;
  readonly canManage: boolean;
  readonly canCopy: boolean;
  readonly folders: ReadonlyArray<Row>;
  readonly canMoveUp: boolean;
  readonly canMoveDown: boolean;
  readonly onCopy: (href: string) => void;
  readonly onEdit: (row: Row) => void;
  readonly onMove: (row: Row, direction: "earlier" | "later") => void;
  readonly onMoveToFolder: (row: Row, folderId: string | null) => void;
  readonly onRemove: (row: Row) => void;
}

const folderTargets = <Row extends MenuRow>({
  row,
  folders,
  onMoveToFolder,
}: AboutBookmarkMenuOptions<Row>): NativeMenuItem => ({
  label: m.circles_bookmarks_move_to_folder(),
  icon: "folder-input",
  submenu: [
    {
      label: m.circles_bookmarks_no_folder(),
      checked: row.parentId === null,
      disabled: row.parentId === null,
      onPress: () => onMoveToFolder(row, null),
    },
    ...Array.map(folders, (folder) => ({
      label: folder.name,
      checked: row.parentId === folder.id,
      disabled: row.parentId === folder.id,
      onPress: () => onMoveToFolder(row, folder.id),
    })),
  ],
});

export const aboutBookmarkMenuItems = <Row extends MenuRow>(
  options: AboutBookmarkMenuOptions<Row>,
) => {
  const { row, canManage, canCopy, folders, onCopy, onEdit, onMove, onRemove } = options;
  const { href } = row;
  const copy: ReadonlyArray<NativeMenuItem> =
    href !== null && canCopy
      ? [{ label: m.common_actions_copy_link(), icon: "copy", onPress: () => onCopy(href) }]
      : [];

  if (!canManage) return copy;

  const arrange: ReadonlyArray<NativeMenuItem> = [
    { label: m.common_actions_edit(), icon: "pencil", onPress: () => onEdit(row) },
    {
      label: m.circles_bookmarks_move_up(),
      icon: "arrow-up",
      disabled: !options.canMoveUp,
      onPress: () => onMove(row, "earlier"),
    },
    {
      label: m.circles_bookmarks_move_down(),
      icon: "arrow-down",
      disabled: !options.canMoveDown,
      onPress: () => onMove(row, "later"),
    },
    ...(row.kind === "link" && folders.length > 0 ? [folderTargets(options)] : []),
  ];
  const remove: NativeMenuItem = {
    label: row.kind === "link" ? m.circles_bookmarks_remove() : m.circles_bookmarks_delete_folder(),
    icon: "trash-2",
    destructive: true,
    onPress: () => onRemove(row),
  };

  return [...copy, ...arrange, { inline: true, label: "", submenu: [remove] }];
};
