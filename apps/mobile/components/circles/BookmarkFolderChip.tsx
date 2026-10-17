import type { ComponentProps } from "react";
import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import type { BookmarkActions } from "@/components/circles/useCircleBookmarkActions";
import { m } from "@reintersect/copy/messages";
import { useEffect, useId } from "react";
import * as DropdownMenu from "zeego/dropdown-menu";
import { BookmarkChipBody } from "@/components/circles/BookmarkChip";
import { menuIconStyle } from "@/components/menus/menuIconStyle";
import {
  markDropdownClosed,
  markDropdownOpen,
  whenMenusClose,
} from "@/components/menus/menuPressGuard";
import { haptics } from "@/lib/haptics";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";

const TEMPLATE_IMAGE = { style: menuIconStyle(false) };
const DESTRUCTIVE_IMAGE = { style: menuIconStyle(true) };

const childTitle = (row: BookmarkRow) =>
  row.emoji && !row.emoji.startsWith("custom:") ? `${row.emoji}  ${row.name}` : row.name;

export interface BookmarkFolderChipProps {
  folder: BookmarkRow;
  actions: BookmarkActions;
  onEdit: (mode: BookmarkEditorMode) => void;
}

export const BookmarkFolderChip = ({ folder, actions, onEdit }: BookmarkFolderChipProps) => {
  const children = actions.childrenOf(folder);
  const owner = useId();

  useEffect(() => () => markDropdownClosed(owner), [owner]);

  const rootProps = {
    onOpenWillChange: (open: boolean) => {
      if (open) markDropdownOpen(owner);
    },
    onOpenChange: (open: boolean) => {
      if (open) {
        haptics.press();
        return;
      }

      markDropdownClosed(owner);
    },
  } as ComponentProps<typeof DropdownMenu.Root>;

  return (
    <DropdownMenu.Root {...rootProps}>
      <DropdownMenu.Trigger>
        <BookmarkChipBody
          row={folder}
          customEmoji={actions.customEmoji}
          folder
          accessibilityLabel={m.circles_bookmarks_folder_toggle_label({
            count: children.length,
            name: folder.name,
          })}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        <DropdownMenu.Label>
          {children.length === 0 ? m.circles_bookmarks_folder_empty() : folder.name}
        </DropdownMenu.Label>
        <DropdownMenu.Group>
          {children.map((child) => (
            <DropdownMenu.Item
              key={child.id}
              onSelect={whenMenusClose(() => actions.openLink(child))}
            >
              <DropdownMenu.ItemTitle>{childTitle(child)}</DropdownMenu.ItemTitle>
              <DropdownMenu.ItemImage source={NATIVE_ICONS.link} ios={TEMPLATE_IMAGE} />
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Group>
        {actions.canManage ? (
          <DropdownMenu.Group>
            {actions.atLimit ? null : (
              <DropdownMenu.Item
                key="add"
                onSelect={whenMenusClose(() => onEdit({ kind: "addLink", parentId: folder.id }))}
              >
                <DropdownMenu.ItemTitle>{m.circles_bookmarks_add()}</DropdownMenu.ItemTitle>
                <DropdownMenu.ItemImage source={NATIVE_ICONS.plus} ios={TEMPLATE_IMAGE} />
              </DropdownMenu.Item>
            )}
            {children.length > 0 ? (
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger key="edit-children">
                  <DropdownMenu.ItemTitle>
                    {m.circles_bookmarks_edit_title()}
                  </DropdownMenu.ItemTitle>
                  <DropdownMenu.ItemImage source={NATIVE_ICONS.pencil} ios={TEMPLATE_IMAGE} />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  {children.map((child) => (
                    <DropdownMenu.Item
                      key={`edit-${child.id}`}
                      onSelect={whenMenusClose(() => onEdit({ kind: "edit", row: child }))}
                    >
                      <DropdownMenu.ItemTitle>{childTitle(child)}</DropdownMenu.ItemTitle>
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            ) : null}
            {children.length > 0 ? (
              <DropdownMenu.Sub>
                <DropdownMenu.SubTrigger key="remove-children">
                  <DropdownMenu.ItemTitle>{m.circles_bookmarks_remove()}</DropdownMenu.ItemTitle>
                  <DropdownMenu.ItemImage
                    source={NATIVE_ICONS["circle-minus"]}
                    ios={TEMPLATE_IMAGE}
                  />
                </DropdownMenu.SubTrigger>
                <DropdownMenu.SubContent>
                  {children.map((child) => (
                    <DropdownMenu.Item
                      key={`remove-${child.id}`}
                      destructive
                      onSelect={whenMenusClose(() => actions.remove(child))}
                    >
                      <DropdownMenu.ItemTitle>{childTitle(child)}</DropdownMenu.ItemTitle>
                    </DropdownMenu.Item>
                  ))}
                </DropdownMenu.SubContent>
              </DropdownMenu.Sub>
            ) : null}
            <DropdownMenu.Item
              key="edit-folder"
              onSelect={whenMenusClose(() => onEdit({ kind: "edit", row: folder }))}
            >
              <DropdownMenu.ItemTitle>
                {m.circles_bookmarks_edit_folder_title()}
              </DropdownMenu.ItemTitle>
              <DropdownMenu.ItemImage source={NATIVE_ICONS["folder-pen"]} ios={TEMPLATE_IMAGE} />
            </DropdownMenu.Item>
            {actions.canMove(folder, "earlier") ? (
              <DropdownMenu.Item
                key="move-earlier"
                onSelect={whenMenusClose(() => actions.move(folder, "earlier"))}
              >
                <DropdownMenu.ItemTitle>{m.agents_panel_move_left()}</DropdownMenu.ItemTitle>
                <DropdownMenu.ItemImage source={NATIVE_ICONS["arrow-left"]} ios={TEMPLATE_IMAGE} />
              </DropdownMenu.Item>
            ) : null}
            {actions.canMove(folder, "later") ? (
              <DropdownMenu.Item
                key="move-later"
                onSelect={whenMenusClose(() => actions.move(folder, "later"))}
              >
                <DropdownMenu.ItemTitle>{m.agents_panel_move_right()}</DropdownMenu.ItemTitle>
                <DropdownMenu.ItemImage source={NATIVE_ICONS["arrow-right"]} ios={TEMPLATE_IMAGE} />
              </DropdownMenu.Item>
            ) : null}
            <DropdownMenu.Item
              key="delete-folder"
              destructive
              onSelect={whenMenusClose(() => actions.remove(folder))}
            >
              <DropdownMenu.ItemTitle>{m.circles_bookmarks_delete_folder()}</DropdownMenu.ItemTitle>
              <DropdownMenu.ItemImage source={NATIVE_ICONS["trash-2"]} ios={DESTRUCTIVE_IMAGE} />
            </DropdownMenu.Item>
          </DropdownMenu.Group>
        ) : null}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
