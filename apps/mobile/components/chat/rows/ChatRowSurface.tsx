import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import type { ChatRowFlash } from "./types";
import { cn } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { ChatRowFlashOverlay } from "./ChatRowFlashOverlay";

export const REPLY_TARGET_CLASS = "bg-brand-600/[0.07] dark:bg-brand-400/[0.1]";

const REPLY_TARGET_FILL = cn("absolute inset-0", REPLY_TARGET_CLASS);

export interface ChatRowSurfaceProps {
  flash: ChatRowFlash | null;
  highlighted?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: ReactNode;
}

export const ChatRowSurface = ({
  flash,
  highlighted = false,
  className,
  style,
  testID,
  children,
}: ChatRowSurfaceProps) => {
  const [latched, setLatched] = useRowOwnedState(false);
  const flashed = flash !== null || latched;

  if (flash !== null && !latched) setLatched(true);

  return (
    <View cssInterop={false} testID={testID}>
      {flashed ? <ChatRowFlashOverlay flash={flash} /> : null}
      {highlighted ? <View pointerEvents="none" className={REPLY_TARGET_FILL} /> : null}
      <View
        cssInterop={className === undefined ? false : undefined}
        className={className}
        style={style}
      >
        {children}
      </View>
    </View>
  );
};
