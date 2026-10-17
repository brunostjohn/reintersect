import type { ChatPromise } from "@/components/chat/model/promises";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import {
  PROMISE_CHIP_CLASS,
  PROMISE_GLYPH_SIZE,
  PROMISE_GLYPHS,
  PROMISE_HIT_SLOP,
  PROMISE_TEXT_CLASS,
} from "./promiseChipParts";

export interface PromiseMachineChipProps {
  readonly promise: ChatPromise;
  readonly label: string;
  readonly onWhy: () => void;
  readonly onReopen?: () => void;
}

export const PromiseMachineChip = ({
  promise,
  label,
  onWhy,
  onReopen,
}: PromiseMachineChipProps) => (
  <View
    className={cn(PROMISE_CHIP_CLASS, onReopen !== undefined && "pr-1")}
    testID={`chatPromise-${promise.id}`}
  >
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={m.dm_extras_promise_menu_label()}
      accessibilityValue={{ text: label }}
      accessibilityHint={m.dm_extras_promise_why_label()}
      hitSlop={PROMISE_HIT_SLOP}
      onPress={guardMenuPress(onWhy)}
      className="min-w-0 shrink flex-row items-center gap-1 active:opacity-70"
    >
      <Icon icon={PROMISE_GLYPHS[promise.state]} size={PROMISE_GLYPH_SIZE} tone="secondary" />
      <Text numberOfLines={1} className={cn(PROMISE_TEXT_CLASS, "text-muted-foreground")}>
        {label}
      </Text>
    </Pressable>
    {onReopen === undefined ? null : (
      <>
        <View className="h-3 w-px shrink-0 bg-border" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.dm_extras_promise_reopen_label()}
          hitSlop={PROMISE_HIT_SLOP}
          onPress={guardMenuPress(onReopen)}
          className="shrink-0 rounded-full px-1 active:opacity-70"
          testID="chatPromiseUndo"
        >
          <Text className="font-medium font-sans text-foreground/80 text-xs leading-4">
            {m.common_actions_undo()}
          </Text>
        </Pressable>
      </>
    )}
  </View>
);
