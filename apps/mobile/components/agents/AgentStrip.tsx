import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { haptics } from "@/lib/haptics";

const EXPANDED_MAX_HEIGHT = 240;

export interface AgentStripProps {
  testID: string;
  icon: LucideIcon;
  title: string;
  preview?: string;
  children: ReactNode;
}

export const AgentStrip = ({ testID, icon, title, preview, children }: AgentStripProps) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <View testID={testID} className="px-3 pb-1.5">
      <GlassSurface radius={20}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => {
            haptics.select();
            setExpanded((current) => !current);
          }}
          className="min-h-11 flex-row items-center gap-2 px-3.5 active:opacity-70"
        >
          <Icon icon={icon} size={16} tone="secondary" />
          <Text className="font-semibold text-footnote tabular-nums">{title}</Text>
          <Text numberOfLines={1} className="min-w-0 flex-1 text-footnote text-muted-foreground">
            {expanded ? "" : preview}
          </Text>
          <Icon icon={expanded ? ChevronDown : ChevronUp} size={14} tone="tertiary" />
        </Pressable>
        {expanded ? (
          <ScrollView
            style={{ maxHeight: EXPANDED_MAX_HEIGHT }}
            contentContainerClassName="gap-1.5 px-3.5 pb-3"
          >
            {children}
          </ScrollView>
        ) : null}
      </GlassSurface>
    </View>
  );
};
