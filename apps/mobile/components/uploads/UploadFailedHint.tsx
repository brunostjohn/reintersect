import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { PRESENCE_MS, presenceFadeIn, presenceFadeOut } from "@/components/native/presenceMotion";

export interface UploadFailedHintProps {
  readonly visible: boolean;
  readonly className?: string;
}

export const UploadFailedHint = ({ visible, className }: UploadFailedHintProps) => {
  const reduceMotion = useReducedMotion();

  if (!visible) return null;

  return (
    <Animated.View
      entering={presenceFadeIn(reduceMotion, PRESENCE_MS)}
      exiting={presenceFadeOut(reduceMotion)}
    >
      <Text accessibilityRole="alert" className={cn("text-destructive text-footnote", className)}>
        {m.mobile_uploads_failed_hint()}
      </Text>
    </Animated.View>
  );
};
