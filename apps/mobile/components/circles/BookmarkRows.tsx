import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import type { BookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Plus } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable } from "react-native";
import { BOOKMARK_CHIP_HEIGHT, BookmarkChipBody } from "@/components/circles/BookmarkChip";
import { BookmarkFolderChip } from "@/components/circles/BookmarkFolderChip";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { withListRowKey } from "@/lib/lists/listRowKey";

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

type BookmarkStripItem =
  | { readonly kind: "link" | "folder"; readonly key: string; readonly row: BookmarkRow }
  | { readonly kind: "add"; readonly key: string };

const stripItemKey = (item: BookmarkStripItem) => item.key;

const STRIP_PADDING_VERTICAL = 4;

const STRIP_PADDING = { paddingHorizontal: 16, paddingVertical: STRIP_PADDING_VERTICAL };

const STRIP_STYLE = { height: BOOKMARK_CHIP_HEIGHT + STRIP_PADDING_VERTICAL * 2 };

const CHIP_SPACING = { gap: 8 } as const;

const CHIP_WIDTH_ESTIMATE = 120;

export interface BookmarkRowsProps {
  actions: BookmarkActions;
  onEdit: (mode: BookmarkEditorMode) => void;
}

export const BookmarkRows = ({ actions, onEdit }: BookmarkRowsProps) => {
  const chipInputs = useMemo(() => ({ actions, onEdit }), [actions, onEdit]);
  const items: ReadonlyArray<BookmarkStripItem> = [
    ...actions.rows
      .filter((row) => row.parentId === null)
      .map((row) => ({
        kind: row.kind === "folder" ? ("folder" as const) : ("link" as const),
        key: row.id,
        row,
      })),
    ...(actions.canManage && !actions.atLimit ? [{ kind: "add" as const, key: "add" }] : []),
  ];

  return (
    <LegendList
      horizontal
      testID="circleBookmarksStrip"
      accessibilityLabel={m.circles_bookmarks_list_label()}
      data={items}
      extraData={chipInputs}
      keyExtractor={stripItemKey}
      getItemType={(item) => item.kind}
      estimatedItemSize={CHIP_WIDTH_ESTIMATE}
      recycleItems
      showsHorizontalScrollIndicator={false}
      style={STRIP_STYLE}
      contentContainerStyle={STRIP_PADDING}
      columnWrapperStyle={CHIP_SPACING}
      renderItem={withListRowKey(stripItemKey, ({ item }) => {
        if (item.kind === "add") {
          return (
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
          );
        }
        if (item.kind === "folder") {
          return <BookmarkFolderChip folder={item.row} actions={actions} onEdit={onEdit} />;
        }

        return <LinkChip row={item.row} actions={actions} onEdit={onEdit} />;
      })}
    />
  );
};
