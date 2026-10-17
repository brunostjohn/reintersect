import type { HomeBriefSection } from "@reintersect/effect/schema";
import type { LucideIcon } from "lucide-react-native";
import type { HomeBriefGroup } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Skeleton, Text } from "@reintersect/ui-react-native";
import { ThumbsDown, ThumbsUp, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Icon } from "@/components/native/Icon";
import { useChangedSinceMount } from "@/hooks/useChangedSinceMount";
import { useListChangeAnimation } from "@/lib/animateListChange";
import { haptics } from "@/lib/haptics";
import { HomeLineItem } from "./HomeLineItem";
import { homeSettle } from "./homeSettle";

const SKELETON_WIDTHS = ["w-11/12", "w-3/4", "w-5/6", "w-2/3"];

const sectionTitle = (section: HomeBriefSection) => {
  if (section === "agents") return m.home_brief_section_agents();
  if (section === "moved") return m.home_brief_section_moved();

  return m.circle_chat_status_phase({ phase: section });
};

interface ThumbProps {
  pressed: boolean;
  label: string;
  icon: LucideIcon;
  onPress: () => void;
}

const Thumb = ({ pressed, label, icon, onPress }: ThumbProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: pressed }}
    hitSlop={8}
    onPress={() => {
      haptics.select();
      onPress();
    }}
    className={cn(
      "size-7 items-center justify-center rounded-full active:bg-muted",
      pressed && "bg-muted",
    )}
  >
    <Icon icon={icon} size={14} tone={pressed ? "label" : "secondary"} />
  </Pressable>
);

const BriefSkeleton = () => (
  <View
    accessible
    accessibilityRole="progressbar"
    accessibilityLabel={m.home_brief_writing()}
    className="gap-3 py-1"
  >
    <Skeleton className="h-3.5 w-24" />
    {SKELETON_WIDTHS.map((width) => (
      <Skeleton key={width} className={cn("h-4", width)} />
    ))}
  </View>
);

interface BriefFeedbackProps {
  useful: boolean | null;
  onFeedback: (useful: boolean) => void;
}

const BriefFeedback = ({ useful, onFeedback }: BriefFeedbackProps) => (
  <View className="flex-row items-center gap-1">
    <Text className="mr-1 text-muted-foreground text-xs">{m.home_brief_feedback()}</Text>
    <Thumb
      pressed={useful === true}
      label={m.home_brief_useful()}
      icon={ThumbsUp}
      onPress={() => onFeedback(true)}
    />
    <Thumb
      pressed={useful === false}
      label={m.home_brief_not_useful()}
      icon={ThumbsDown}
      onPress={() => onFeedback(false)}
    />
  </View>
);

export interface HomeAwayBriefProps {
  sinceLabel: string;
  ready: boolean;
  groups: ReadonlyArray<HomeBriefGroup>;
  useful: boolean | null;
  onCaughtUp: () => void;
  onFeedback: (useful: boolean) => void;
}

export const HomeAwayBrief = ({
  sinceLabel,
  ready,
  groups,
  useful,
  onCaughtUp,
  onFeedback,
}: HomeAwayBriefProps) => {
  const reduceMotion = useReducedMotion();
  const settles = useChangedSinceMount(ready);

  useListChangeAnimation(String(ready), true);

  return (
    <View
      testID="homeAwayBrief"
      accessibilityLabel={m.home_brief_title()}
      accessibilityState={{ busy: !ready }}
      className="gap-4 rounded-xl border border-border/70 px-4 py-3.5"
    >
      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1">
          <Text
            accessibilityRole="header"
            className="font-semibold text-[15px] text-foreground leading-6"
          >
            {m.home_brief_title()}
          </Text>
          <Text className="text-[13px] text-muted-foreground">{sinceLabel}</Text>
        </View>
        <Pressable
          testID="homeBriefCaughtUp"
          accessibilityRole="button"
          accessibilityLabel={m.home_brief_caught_up()}
          hitSlop={6}
          onPress={() => {
            haptics.select();
            onCaughtUp();
          }}
          className="-mt-0.5 -mr-1.5 size-8 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon icon={X} size={16} tone="secondary" />
        </Pressable>
      </View>
      {ready ? (
        <Animated.View entering={settles ? homeSettle(reduceMotion) : undefined} className="gap-4">
          {groups.map((group) => (
            <View key={group.section}>
              <Text className="font-medium text-[13px] text-foreground">
                {sectionTitle(group.section)}
              </Text>
              {group.lines.map((line, index) => (
                <View key={line.id} className={cn(index > 0 && "border-border/50 border-t")}>
                  <HomeLineItem line={line} />
                </View>
              ))}
            </View>
          ))}
          <BriefFeedback useful={useful} onFeedback={onFeedback} />
        </Animated.View>
      ) : (
        <BriefSkeleton />
      )}
    </View>
  );
};
