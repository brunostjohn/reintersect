import type { LucideIcon } from "lucide-react-native";
import type { HeaderItem } from "@/hooks/useEmojiSections";
import { cn } from "@reintersect/ui-react-native";
import {
  Activity,
  Box,
  Clock,
  Component,
  Flag,
  Leaf,
  MapPin,
  UserRound,
  Utensils,
} from "lucide-react-native";
import { Pressable, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  recent: Clock,
  people: UserRound,
  nature: Leaf,
  foods: Utensils,
  activity: Activity,
  places: MapPin,
  objects: Box,
  symbols: Component,
  flags: Flag,
};

const BAR_GAP = 8;

export interface EmojiCategoryBarProps {
  sections: ReadonlyArray<HeaderItem>;
  activeCategory: string | null;
  bottomInset: number;
  onSelect: (categoryId: string) => void;
}

export const EmojiCategoryBar = ({
  sections,
  activeCategory,
  bottomInset,
  onSelect,
}: EmojiCategoryBarProps) => (
  <View pointerEvents="box-none" className="absolute inset-x-0 bottom-0">
    <ScrollEdgeEffect
      edge="bottom"
      floating
      pointerEvents="box-none"
      style={{ alignItems: "center", paddingBottom: BAR_GAP + bottomInset }}
    >
      <GlassSurface radius={24} className="flex-row items-center bg-background/70 p-1">
        {sections.map((section) => {
          const isActive = activeCategory === section.categoryId;

          return (
            <Pressable
              key={section.categoryId}
              testID={`emojiCategory-${section.categoryId}`}
              accessibilityRole="tab"
              accessibilityLabel={section.title}
              accessibilityState={{ selected: isActive }}
              onPress={() => onSelect(section.categoryId)}
              className={cn(
                "size-10 items-center justify-center rounded-full active:opacity-60",
                isActive && "bg-foreground/[0.12]",
              )}
            >
              <Icon
                icon={CATEGORY_ICONS[section.categoryId] ?? Component}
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
