import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

export const customMuteItem = (onPress: () => void): NativeMenuItem => ({
  label: m.mobile_circles_mute_custom(),
  onPress,
});

export const withCustomMute = (
  items: ReadonlyArray<NativeMenuItem>,
  onCustomMute: (() => void) | undefined,
) =>
  onCustomMute === undefined
    ? items
    : Array.map(items, (item) =>
        item.label === m.notification_mute_mute() && item.submenu !== undefined
          ? {
              ...item,
              submenu: [
                { inline: true, label: "", submenu: [customMuteItem(onCustomMute)] },
                ...item.submenu,
              ],
            }
          : item,
      );
