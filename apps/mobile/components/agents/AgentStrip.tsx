import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { AccessibilityState } from "react-native";
import { Text } from "@reintersect/ui-react-native";
import { ChevronDown, ChevronUp } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { haptics } from "@/lib/haptics";

const EXPANDED_MAX_HEIGHT = 240;

export interface AgentStripBarProps {
  testID: string;
  icon: LucideIcon;
  title: string;
  preview?: string;
  chevron: LucideIcon;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  onPress: () => void;
  children?: ReactNode;
}

export interface AgentStripProps {
  testID: string;
  icon: LucideIcon;
  title: string;
  preview?: string;
  children: ReactNode;
}

export const AgentStripBar = ({
  testID,
  icon,
  title,
  preview,
  chevron,
  accessibilityLabel,
  accessibilityState,
  onPress,
  children,
}: AgentStripBarProps) => (
  <View testID={testID} className="px-3 pb-1.5">
    <GlassSurface radius={20}>
      {children}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        onPress={onPress}
        className="min-h-11 flex-row items-center gap-2 px-3.5 active:opacity-70"
      >
        <Icon icon={icon} size={16} tone="secondary" />
        <Text className="font-semibold text-footnote tabular-nums">{title}</Text>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-footnote text-muted-foreground">
          {preview}
        </Text>
        <Icon icon={chevron} size={14} tone="tertiary" />
      </Pressable>
    </GlassSurface>
  </View>
);

export const AgentStrip = ({ testID, icon, title, preview, children }: AgentStripProps) => {
  const [expanded, setExpanded] = useState(false);
  const [openings, setOpenings] = useState(0);

  return (
    <AgentStripBar
      testID={testID}
      icon={icon}
      title={title}
      preview={expanded ? "" : preview}
      chevron={expanded ? ChevronDown : ChevronUp}
      accessibilityState={{ expanded }}
      onPress={() => {
        haptics.select();
        if (!expanded) setOpenings((count) => count + 1);
        setExpanded(!expanded);
      }}
    >
      <Presence key={openings} value={expanded ? children : null}>
        {(body) => (
          <ScrollView
            style={{ maxHeight: EXPANDED_MAX_HEIGHT }}
            contentContainerClassName="gap-1.5 px-3.5 pt-3"
          >
            {body}
          </ScrollView>
        )}
      </Presence>
    </AgentStripBar>
  );
};
