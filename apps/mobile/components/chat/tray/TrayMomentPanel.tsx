import type { MomentPeriod } from "./momentPanel";
import type { MomentReaction } from "./useTrayMomentReactions";
import { cn, Text } from "@reintersect/ui-react-native";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { GlassSheet } from "@/components/native/GlassSheet";
import { MomentEmoji } from "./MomentEmoji";
import { panelRows, periodItems, periodLabel } from "./momentPanel";

const ROW_EMOJI_SIZE = 14;
const AVATAR_OVERLAP = -6;
const CHIP_HIT_SLOP = 8;

export interface TrayMomentPanelProps {
  period: MomentPeriod | null;
  markers: ReadonlyArray<MomentReaction>;
  disabled: boolean;
  onToggle: (emoji: string, timeMs: number) => void;
  onClose: () => void;
}

export const TrayMomentPanel = ({
  period,
  markers,
  disabled,
  onToggle,
  onClose,
}: TrayMomentPanelProps) => {
  const items = period === null ? [] : periodItems(markers, period);
  const rows = period === null ? [] : panelRows(items, period);

  return (
    <GlassSheet
      open={period !== null && items.length > 0}
      onClose={onClose}
      testID="trayMomentPanel"
    >
      {period === null ? null : (
        <View className="gap-1.5 px-4 pt-2 pb-6">
          <Text className="px-1 font-medium text-muted-foreground text-xs tabular-nums">
            {periodLabel(items, period)}
          </Text>
          {rows.map((row) => (
            <View key={row.emoji} className="min-h-11 flex-row items-center gap-2.5">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={row.label}
                accessibilityState={{ selected: row.own !== null, disabled }}
                disabled={disabled}
                hitSlop={CHIP_HIT_SLOP}
                onPress={guardMenuPress(() => onToggle(row.emoji, row.timeMs))}
                className={cn(
                  "h-7 flex-row items-center gap-1.5 rounded-full border px-2.5 active:opacity-70",
                  row.own ? "border-primary/40 bg-primary/10" : "border-border/70 bg-muted/40",
                )}
              >
                <MomentEmoji emoji={row.emoji} size={ROW_EMOJI_SIZE} />
                <Text className="font-medium text-foreground text-xs tabular-nums">
                  {row.items.length}
                </Text>
              </Pressable>
              <View className="w-14 flex-row items-center" accessibilityElementsHidden>
                {row.avatars.map((item, index) => (
                  <View
                    key={item.id}
                    className="size-[18px] overflow-hidden rounded-full border border-background"
                    style={{ marginLeft: index > 0 ? AVATAR_OVERLAP : 0 }}
                  >
                    <AvatarWrapper
                      memberId={item.memberId}
                      user={item.user ?? undefined}
                      className="size-full"
                    />
                  </View>
                ))}
              </View>
              <Text numberOfLines={1} className="min-w-0 flex-1 text-[13px] text-muted-foreground">
                {row.summary}
              </Text>
            </View>
          ))}
        </View>
      )}
    </GlassSheet>
  );
};
