import type { ComponentProps } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { Ellipsis } from "lucide-react-native";
import { useEffect, useId } from "react";
import { View } from "react-native";
import * as DropdownMenu from "zeego/dropdown-menu";
import { useRowUpgraded } from "@/components/lists/rowUpgrades";
import { renderMenuItems } from "@/components/menus/menuItems";
import { markDropdownClosed, markDropdownOpen } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

export type RowMenuButtonSize = "row" | "card";

const GLYPH_SIZE: Record<RowMenuButtonSize, number> = { row: 16, card: 14 };

const FRAME_CLASS: Record<RowMenuButtonSize, string> = {
  row: "size-9 rounded-full",
  card: "size-8 rounded-md",
};

export interface RowMenuButtonProps {
  items: ReadonlyArray<NativeMenuItem>;
  size?: RowMenuButtonSize;
  onOpen?: () => void;
  className?: string;
  testID?: string;
}

export const RowMenuButton = ({
  items,
  size = "row",
  onOpen,
  className,
  testID,
}: RowMenuButtonProps) => {
  const { upgradeNow } = useRowUpgraded();
  const owner = useId();

  useEffect(() => () => markDropdownClosed(owner), [owner]);

  const rootProps = {
    onOpenWillChange: (open: boolean) => {
      if (open) markDropdownOpen(owner);
    },
    onOpenChange: (open: boolean) => {
      if (!open) {
        markDropdownClosed(owner);
        return;
      }

      haptics.press();
      onOpen?.();
    },
  } as ComponentProps<typeof DropdownMenu.Root>;

  return (
    <DropdownMenu.Root {...rootProps}>
      <DropdownMenu.Trigger>
        <View
          testID={testID}
          accessible
          accessibilityRole="button"
          accessibilityLabel={m.common_a11y_conversation_actions()}
          onTouchStart={() => {
            upgradeNow();
            onOpen?.();
          }}
          className={cn("shrink-0 items-center justify-center", FRAME_CLASS[size], className)}
        >
          <Icon icon={Ellipsis} size={GLYPH_SIZE[size]} tone="secondary" />
        </View>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content>{renderMenuItems({ Menu: DropdownMenu, items })}</DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
