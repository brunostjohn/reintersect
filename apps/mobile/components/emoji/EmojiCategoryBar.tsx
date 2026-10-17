import type { LucideIcon } from "lucide-react-native";
import type { CategoryEntry, PickerCategoryId } from "./types";
import { cn } from "@reintersect/ui-react-native";
import {
  Activity,
  Box,
  Clock,
  Component,
  Flag,
  Leaf,
  MapPin,
  Sticker,
  UserRound,
  Utensils,
} from "lucide-react-native";
import { Pressable, useWindowDimensions, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const CATEGORY_ICONS: Record<PickerCategoryId, LucideIcon> = {
  recent: Clock,
  custom: Sticker,
  people: UserRound,
  nature: Leaf,
  foods: Utensils,
  activity: Activity,
  places: MapPin,
  objects: Box,
  symbols: Component,
  flags: Flag,
  search: Component,
};

const BAR_GAP = 8;
const BAR_MARGIN = 16;
const BAR_PADDING = 4;
const MAX_ENTRY_SIZE = 40;

export interface EmojiCategoryBarProps {
  entries: ReadonlyArray<CategoryEntry>;
  activeCategory: PickerCategoryId | null;
  bottomInset: number;
  onSelect: (categoryId: PickerCategoryId) => void;
}

export const EmojiCategoryBar = ({
  entries,
  activeCategory,
  bottomInset,
  onSelect,
}: EmojiCategoryBarProps) => {
  const { width } = useWindowDimensions();
  const entrySize = Math.min(
    MAX_ENTRY_SIZE,
    Math.floor((width - BAR_MARGIN * 2 - BAR_PADDING * 2) / Math.max(1, entries.length)),
  );

  return (
    <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
      <ScrollEdgeEffect
        edge="bottom"
        floating
        pointerEvents="box-none"
        style={{ alignItems: "center", paddingBottom: BAR_GAP + bottomInset }}
      >
        <GlassSurface radius={24} className="flex-row items-center bg-background/70 p-1">
          {entries.map((entry) => {
            const isActive = activeCategory === entry.categoryId;

            return (
              <Pressable
                key={entry.categoryId}
                testID={`emojiCategory-${entry.categoryId}`}
                accessibilityRole="tab"
                accessibilityLabel={entry.label}
                accessibilityState={{ selected: isActive }}
                onPress={() => onSelect(entry.categoryId)}
                className={cn(
                  "items-center justify-center rounded-full active:opacity-60",
                  isActive && "bg-foreground/[0.12]",
                )}
                style={{ height: entrySize, width: entrySize }}
              >
                <Icon
                  icon={CATEGORY_ICONS[entry.categoryId]}
                  size={18}
                  tone={isActive ? "label" : "secondary"}
                  strokeWidth={isActive ? 2.25 : 2}
                />
              </Pressable>
            );
          })}
        </GlassSurface>
      </ScrollEdgeEffect>
    </View>
  );
};
