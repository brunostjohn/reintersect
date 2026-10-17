import type { LucideIcon } from "lucide-react-native";
import type { DealtStarter, StarterCategory } from "@/components/agents/starters/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ListChecks, MessagesSquare, Shapes, SquareTerminal, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { useResolvedScheme } from "@/hooks/useTheme";
import { keepLastWordsTogether } from "@/lib/noOrphan";

interface CategoryStyle {
  icon: LucideIcon;
  background: string;
  light: string;
  dark: string;
}

const CATEGORY_STYLES: Record<StarterCategory, CategoryStyle> = {
  discuss: {
    icon: MessagesSquare,
    background: "rgba(59, 130, 246, 0.5)",
    light: "#172554",
    dark: "#dbeafe",
  },
  decide: {
    icon: ListChecks,
    background: "rgba(245, 158, 11, 0.5)",
    light: "#451a03",
    dark: "#fef3c7",
  },
  do: {
    icon: SquareTerminal,
    background: "rgba(16, 185, 129, 0.5)",
    light: "#022c22",
    dark: "#d1fae5",
  },
  generic: {
    icon: Shapes,
    background: "rgba(236, 72, 153, 0.5)",
    light: "#500724",
    dark: "#fce7f3",
  },
};

const StarterDisc = ({ category }: { category: StarterCategory }) => {
  const scheme = useResolvedScheme();
  const style = CATEGORY_STYLES[category];

  return (
    <View
      className="size-8 items-center justify-center rounded-full"
      style={{ backgroundColor: style.background }}
    >
      <Icon icon={style.icon} size={16} color={scheme === "dark" ? style.dark : style.light} />
    </View>
  );
};

export interface AgentStarterCardProps {
  starter: DealtStarter;
  onPick: (starter: DealtStarter) => void;
  onDismiss: (starter: DealtStarter) => void;
}

export const AgentStarterCard = ({ starter, onPick, onDismiss }: AgentStarterCardProps) => (
  <NativeContextMenu
    title={starter.title}
    items={[
      { label: m.agents_starter_dismiss(), icon: "eye-off", onPress: () => onDismiss(starter) },
    ]}
  >
    <View>
      <Pressable
        testID="agentStarterCard"
        accessibilityRole="button"
        accessibilityLabel={`${starter.title}, ${starter.text}`}
        onPress={guardMenuPress(() => onPick(starter))}
        className="flex-row items-start gap-3 rounded-xl border border-border/70 bg-background py-4 pr-11 pl-4 active:bg-accent"
        style={{ borderCurve: "continuous" }}
      >
        <StarterDisc category={starter.category} />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-medium text-[16px] leading-[21px]">{starter.title}</Text>
          <Text
            testID="agentStarterPrompt"
            numberOfLines={3}
            className="text-[15px] text-muted-foreground leading-[21px]"
          >
            {keepLastWordsTogether(starter.text)}
          </Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={m.agents_starter_dismiss()}
        hitSlop={8}
        onPress={guardMenuPress(() => onDismiss(starter))}
        className="absolute top-3 right-3 size-7 items-center justify-center rounded-full active:bg-accent"
      >
        <Icon icon={X} size={15} tone="secondary" />
      </Pressable>
    </View>
  </NativeContextMenu>
);
