import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import type { BookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ChevronRight, Ellipsis } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { aboutBookmarkMenuItems } from "./aboutBookmarkMenu";
import { flattenBookmarkTree } from "./aboutModel";
import { BookmarkTreeGlyph } from "./BookmarkTreeGlyph";
import { useAboutBookmarkMoves } from "./useAboutBookmarkMoves";
import { useBookmarkFavicons } from "./useBookmarkFavicons";

interface TreeRowProps {
  row: BookmarkRow;
  depth: number;
  expanded: boolean;
  label: string;
  favicon: string | null;
  actions: BookmarkActions;
  items: ReadonlyArray<NativeMenuItem>;
  onPress: () => void;
}

const TreeRow = ({
  row,
  depth,
  expanded,
  label,
  favicon,
  actions,
  items,
  onPress,
}: TreeRowProps) => {
  const folder = row.kind === "folder";

  return (
    <View className={cn("min-h-9 flex-row items-center gap-1", depth === 1 && "pl-7")}>
      <Pressable
        accessibilityRole={folder ? "button" : "link"}
        accessibilityLabel={label}
        accessibilityState={folder ? { expanded } : undefined}
        onPress={onPress}
        className="min-h-9 min-w-0 flex-1 flex-row items-center gap-2.5 rounded-md px-1 py-1 active:bg-muted/50"
      >
        <BookmarkTreeGlyph
          row={row}
          customEmoji={actions.customEmoji}
          favicon={favicon}
          expanded={expanded}
        />
        <Text className="min-w-0 shrink text-foreground text-sm" numberOfLines={1}>
          {row.name}
        </Text>
        {folder ? (
          <View style={{ transform: [{ rotate: expanded ? "90deg" : "0deg" }] }}>
            <Icon icon={ChevronRight} size={14} tone="secondary" />
          </View>
        ) : null}
      </Pressable>
      {items.length > 0 ? (
        <NativeDropdown items={items} label={row.name}>
          <View
            accessible
            accessibilityRole="button"
            accessibilityLabel={m.common_a11y_actions_for({ name: row.name })}
            className="size-8 shrink-0 items-center justify-center"
          >
            <Icon icon={Ellipsis} size={14} tone="secondary" />
          </View>
        </NativeDropdown>
      ) : null}
    </View>
  );
};

export interface AboutBookmarkTreeOptions {
  readonly actions: BookmarkActions;
  readonly onEdit: (mode: BookmarkEditorMode) => void;
}

export const useAboutBookmarkTree = ({ actions, onEdit }: AboutBookmarkTreeOptions) => {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const faviconFor = useBookmarkFavicons(actions.rows);
  const moves = useAboutBookmarkMoves(actions.rows);

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const menuFor = (row: BookmarkRow) =>
    aboutBookmarkMenuItems({
      row,
      canManage: actions.canManage,
      canCopy: moves.canCopy,
      folders: actions.folders,
      canMoveUp: actions.canMove(row, "earlier"),
      canMoveDown: actions.canMove(row, "later"),
      onCopy: moves.copyLink,
      onEdit: (target) => onEdit({ kind: "edit", row: target }),
      onMove: actions.move,
      onMoveToFolder: moves.moveToFolder,
      onRemove: actions.remove,
    });

  return {
    flat: flattenBookmarkTree({ rows: actions.rows, expanded }),
    expanded,
    faviconFor,
    menuFor,
    toggle,
  };
};

export type AboutBookmarkTree = ReturnType<typeof useAboutBookmarkTree>;

export interface AboutBookmarkItemProps {
  row: BookmarkRow;
  depth: number;
  tree: AboutBookmarkTree;
  actions: BookmarkActions;
  onOpen: (row: BookmarkRow) => void;
}

export const AboutBookmarkItem = ({ row, depth, tree, actions, onOpen }: AboutBookmarkItemProps) =>
  row.kind === "folder" ? (
    <TreeRow
      row={row}
      depth={depth}
      expanded={tree.expanded.has(row.id)}
      label={m.circles_bookmarks_folder_toggle_label({
        name: row.name,
        count: actions.childrenOf(row).length,
      })}
      favicon={null}
      actions={actions}
      items={tree.menuFor(row)}
      onPress={() => tree.toggle(row.id)}
    />
  ) : (
    <TreeRow
      row={row}
      depth={depth}
      expanded={false}
      label={row.name}
      favicon={tree.faviconFor(row.href)}
      actions={actions}
      items={tree.menuFor(row)}
      onPress={() => onOpen(row)}
    />
  );
