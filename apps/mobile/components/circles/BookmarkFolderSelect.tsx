import type { ComponentProps } from "react";
import type { BookmarkRow } from "@/components/circles/bookmarkTypes";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ChevronsUpDown } from "lucide-react-native";
import { View } from "react-native";
import * as DropdownMenu from "zeego/dropdown-menu";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export interface BookmarkFolderSelectProps {
  folders: ReadonlyArray<BookmarkRow>;
  value: string | null;
  disabled: boolean;
  onChange: (folderId: string | null) => void;
}

export const BookmarkFolderSelect = ({
  folders,
  value,
  disabled,
  onChange,
}: BookmarkFolderSelectProps) => {
  const options = [
    { id: null, label: m.circles_bookmarks_no_folder() },
    ...folders.map((folder) => ({ id: folder.id, label: folder.name })),
  ];
  const selectedLabel =
    options.find((option) => option.id === value)?.label ?? m.circles_bookmarks_no_folder();
  const rootProps = {
    onOpenChange: (open: boolean) => {
      if (open) haptics.press();
    },
  } as ComponentProps<typeof DropdownMenu.Root>;

  return (
    <DropdownMenu.Root {...rootProps}>
      <DropdownMenu.Trigger disabled={disabled}>
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${m.circles_bookmarks_folder_field_label()}, ${selectedLabel}`}
          className="h-11 flex-row items-center gap-2 rounded-md border border-input px-3"
          style={{ opacity: disabled ? 0.5 : 1 }}
        >
          <Text className="flex-1 text-[16px] text-foreground" numberOfLines={1}>
            {selectedLabel}
          </Text>
          <Icon icon={ChevronsUpDown} size={16} tone="secondary" />
        </View>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>
        {options.map((option) => (
          <DropdownMenu.CheckboxItem
            key={option.id ?? "none"}
            value={option.id === value}
            onValueChange={() => onChange(option.id)}
          >
            <DropdownMenu.ItemIndicator />
            <DropdownMenu.ItemTitle>{option.label}</DropdownMenu.ItemTitle>
          </DropdownMenu.CheckboxItem>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
