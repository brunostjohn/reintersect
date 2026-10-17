import type { ComponentProps, ReactElement } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { hslToRgb } from "@reintersect/ui-react-native";
import { cloneElement, useEffect, useId, useMemo } from "react";
import { View } from "react-native";
import * as ContextMenu from "zeego/context-menu";
import { useRowUpgraded } from "@/components/lists/rowUpgrades";
import { renderMenuItems } from "@/components/menus/menuItems";
import {
  guardMenuPress,
  markMenuClosed,
  markMenuOpen,
  menuTouchCancelled,
  menuTouchEnded,
  menuTouchStarted,
} from "@/components/menus/menuPressGuard";
import { MenuTouchClaimContext, useMenuTriggerClaims } from "@/components/menus/menuTouchClaim";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { useListRowKey, useRowOwnedState } from "@/lib/lists/listRowKey";

const PREVIEW_RADIUS = 16;

const NO_ITEMS: ReadonlyArray<NativeMenuItem> = [];

export type NativeContextMenuItem = NativeMenuItem;

interface PressableChildProps {
  onPress?: (...args: never[]) => void;
}

const withGuardedPress = (child: ReactElement<PressableChildProps>) =>
  child.props.onPress === undefined
    ? child
    : cloneElement(child, { onPress: guardMenuPress(child.props.onPress) });

export interface NativeContextMenuProps {
  items: ReadonlyArray<NativeContextMenuItem>;
  title?: string;
  children: ReactElement<PressableChildProps>;
  style?: ComponentProps<typeof ContextMenu.Trigger>["style"];
  previewRadius?: number;
  previewColor?: string;
  disabled?: boolean;
}

export const NativeContextMenu = ({
  items,
  title,
  children,
  style,
  previewRadius = PREVIEW_RADIUS,
  previewColor,
  disabled = false,
}: NativeContextMenuProps) => {
  const theme = useTheme();
  const owner = useId();
  const rowKey = useListRowKey();
  const [lifted, setLifted] = useRowOwnedState(false);
  const { claimed, claims } = useMenuTriggerClaims(rowKey ?? owner);
  const { upgraded, upgradeNow } = useRowUpgraded();
  const liftedColor = previewColor ?? theme.elevated;
  const hasMenu = items.length > 0;
  const guarded = useMemo(() => withGuardedPress(children), [children]);
  const rootProps = useMemo(
    () =>
      ({
        onOpenWillChange: (open: boolean) => {
          if (open) markMenuOpen(owner);
          setLifted(open);
        },
        onOpenChange: (open: boolean) => {
          if (open) {
            haptics.press();

            return;
          }

          markMenuClosed(owner);
        },
        __unsafeIosProps: {
          isContextMenuEnabled: !(claimed || disabled),
          previewConfig: {
            previewType: "DEFAULT",
            backgroundColor: hslToRgb(liftedColor),
            borderRadius: previewRadius,
          },
        },
      }) as ComponentProps<typeof ContextMenu.Root>,
    [owner, setLifted, claimed, disabled, liftedColor, previewRadius],
  );

  useEffect(() => {
    if (!hasMenu) return;

    return () => markMenuClosed(owner);
  }, [owner, hasMenu]);

  if (!hasMenu) return children;

  return (
    <ContextMenu.Root {...rootProps}>
      <ContextMenu.Trigger style={style}>
        <View
          collapsable={false}
          onTouchStart={({ nativeEvent }) => {
            upgradeNow();
            menuTouchStarted(nativeEvent.timestamp);
          }}
          onTouchEnd={({ nativeEvent }) => menuTouchEnded(nativeEvent.timestamp)}
          onTouchCancel={menuTouchCancelled}
          style={
            lifted
              ? {
                  backgroundColor: liftedColor,
                  borderCurve: "continuous",
                  borderRadius: previewRadius,
                }
              : undefined
          }
        >
          <MenuTouchClaimContext.Provider value={claims}>{guarded}</MenuTouchClaimContext.Provider>
        </View>
      </ContextMenu.Trigger>
      <ContextMenu.Content>
        {title === undefined ? null : <ContextMenu.Label>{title}</ContextMenu.Label>}
        {renderMenuItems({ Menu: ContextMenu, items: upgraded ? items : NO_ITEMS })}
      </ContextMenu.Content>
    </ContextMenu.Root>
  );
};
