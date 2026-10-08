import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import type { BookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { Plus } from "lucide-react-native";
import { Pressable, ScrollView } from "react-native";
import { BOOKMARK_CHIP_HEIGHT, BookmarkChipBody } from "@/components/circles/BookmarkChip";
import { BookmarkFolderChip } from "@/components/circles/BookmarkFolderChip";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

interface LinkChipProps {
  row: BookmarkRow;
  actions: BookmarkActions;
  onEdit: (mode: BookmarkEditorMode) => void;
}

const linkMenuItems = ({ row, actions, onEdit }: LinkChipProps): NativeContextMenuItem[] => {
  if (!actions.canManage) return [];
  const edit: NativeContextMenuItem = {
    label: m.common_actions_edit(),
    onPress: () => onEdit({ kind: "edit", row }),
    icon: "pencil",
  };
  const earlier: NativeContextMenuItem = {
    label: m.agents_panel_move_left(),
    onPress: () => actions.move(row, "earlier"),
    icon: "arrow-left",
  };
  const later: NativeContextMenuItem = {
    label: m.agents_panel_move_right(),
    onPress: () => actions.move(row, "later"),
    icon: "arrow-right",
  };
  const remove: NativeContextMenuItem = {
    destructive: true,
    label: m.circles_bookmarks_remove(),
    onPress: () => actions.remove(row),
    icon: "trash-2",
  };

  return [
    edit,
    ...(actions.canMove(row, "earlier") ? [earlier] : []),
    ...(actions.canMove(row, "later") ? [later] : []),
    remove,
  ];
};

const LinkChip = (props: LinkChipProps) => (
  <NativeContextMenu items={linkMenuItems(props)} title={props.row.name}>
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={props.row.name}
      onPress={() => props.actions.openLink(props.row)}
      className="active:opacity-60"
    >
      <BookmarkChipBody row={props.row} customEmoji={props.actions.customEmoji} />
    </Pressable>
  </NativeContextMenu>
);

export interface BookmarkRowsProps {
  actions: BookmarkActions;
  onEdit: (mode: BookmarkEditorMode) => void;
}

export const BookmarkRows = ({ actions, onEdit }: BookmarkRowsProps) => (
  <ScrollView
    horizontal
    testID="circleBookmarksStrip"
    accessibilityLabel={m.circles_bookmarks_list_label()}
    showsHorizontalScrollIndicator={false}
    contentContainerClassName="items-center gap-2 px-4 py-1"
  >
    {actions.rows
      .filter((row) => row.parentId === null)
      .map((row) =>
        row.kind === "folder" ? (
          <BookmarkFolderChip key={row.id} folder={row} actions={actions} onEdit={onEdit} />
        ) : (
          <LinkChip key={row.id} row={row} actions={actions} onEdit={onEdit} />
        ),
      )}
    {actions.canManage && !actions.atLimit ? (
      <Pressable
        testID="circleBookmarkAddChip"
        accessibilityRole="button"
        accessibilityLabel={m.circles_bookmarks_add()}
        onPress={() => onEdit({ kind: "addLink", parentId: null })}
        className="items-center justify-center rounded-full border border-border active:bg-muted"
        style={{ height: BOOKMARK_CHIP_HEIGHT, width: BOOKMARK_CHIP_HEIGHT }}
      >
        <Icon icon={Plus} size={16} tone="secondary" />
      </Pressable>
    ) : null}
  </ScrollView>
);
