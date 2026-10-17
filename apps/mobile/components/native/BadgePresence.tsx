import type { ReactNode } from "react";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { presenceBadgeIn, presenceBadgeOut } from "@/components/native/presenceMotion";
import { useChangedSinceMount } from "@/hooks/useChangedSinceMount";

export interface BadgePresenceProps {
  readonly shown: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}

export const BadgePresence = ({ shown, className, children }: BadgePresenceProps) => {
  const reduceMotion = useReducedMotion();
  const changed = useChangedSinceMount(shown);

  if (!shown) return null;

  return (
    <Animated.View
      className={className}
      entering={changed ? presenceBadgeIn(reduceMotion) : undefined}
      exiting={presenceBadgeOut(reduceMotion)}
    >
      {children}
    </Animated.View>
  );
};
