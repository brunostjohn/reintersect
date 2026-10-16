import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { createContext, useState } from "react";
import { Pressable } from "react-native";

const RESERVED = { opacity: 0 } as const;

export interface ShowMoreProps {
  readonly expanded: boolean;
  readonly reserved: boolean;
  readonly onToggle: () => void;
}

export const ShowMore = ({ expanded, reserved, onToggle }: ShowMoreProps) => (
  <Pressable
    testID={reserved ? "blockShowMore-reserved" : "blockShowMore"}
    accessibilityRole="button"
    accessibilityState={{ expanded }}
    accessibilityElementsHidden={reserved}
    importantForAccessibility={reserved ? "no-hide-descendants" : "auto"}
    focusable={!reserved}
    disabled={reserved}
    pointerEvents={reserved ? "none" : "auto"}
    hitSlop={8}
    onPress={onToggle}
    style={reserved ? RESERVED : undefined}
    className="mt-1 min-h-6 justify-center self-start active:opacity-70"
  >
    <Text className="font-medium text-[13px] text-foreground/80 leading-[18px]">
      {expanded ? m.integration_blocks_frame_show_less() : m.integration_blocks_frame_show_more()}
    </Text>
  </Pressable>
);

export const ShowMoreHostContext = createContext<((toggle: ReactNode) => void) | undefined>(
  undefined,
);

export const useShowMoreHost = () => {
  const [toggle, setToggle] = useState<ReactNode>(null);

  return { host: setToggle, toggle };
};
