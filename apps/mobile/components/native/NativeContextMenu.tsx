import type { ComponentProps, ReactElement } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { hslToRgb } from "@reintersect/ui-react-native";
import { createContext, useContext, useState } from "react";
import { View } from "react-native";
import * as ContextMenu from "zeego/context-menu";
import { renderMenuItems } from "@/components/menus/menuItems";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";

const PREVIEW_RADIUS = 16;

const ContextMenuLiftedContext = createContext(false);

export const useContextMenuLifted = () => useContext(ContextMenuLiftedContext);

export type NativeContextMenuItem = NativeMenuItem;

export interface NativeContextMenuProps {
  items: ReadonlyArray<NativeContextMenuItem>;
  title?: string;
  children: ReactElement;
  style?: ComponentProps<typeof ContextMenu.Trigger>["style"];
  previewRadius?: number;
  previewColor?: string;
}

export const NativeContextMenu = ({
  items,
  title,
  children,
  style,
  previewRadius = PREVIEW_RADIUS,
  previewColor,
}: NativeContextMenuProps) => {
  const theme = useTheme();
  const [lifted, setLifted] = useState(false);
  const liftedColor = previewColor ?? theme.elevated;

  if (items.length === 0) return children;

  const rootProps = {
    onOpenWillChange: setLifted,
    onOpenChange: (open: boolean) => {
      if (open) haptics.press();
    },
    __unsafeIosProps: {
      previewConfig: {
        previewType: "DEFAULT",
        backgroundColor: hslToRgb(liftedColor),
        borderRadius: previewRadius,
      },
    },
  } as ComponentProps<typeof ContextMenu.Root>;

  return (
    <ContextMenu.Root {...rootProps}>
      <ContextMenu.Trigger style={style}>
        <View
          collapsable={false}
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
          <ContextMenuLiftedContext.Provider value={lifted}>
            {children}
          </ContextMenuLiftedContext.Provider>
        </View>
      </ContextMenu.Trigger>
      <ContextMenu.Content>
        {title === undefined ? null : <ContextMenu.Label>{title}</ContextMenu.Label>}
        {renderMenuItems({ Menu: ContextMenu, items })}
      </ContextMenu.Content>
    </ContextMenu.Root>
  );
};
