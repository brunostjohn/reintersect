import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { ReplyComposerChoices } from "./useReplyComposerChoices";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { Lock } from "lucide-react-native";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";
import { ConnectPeerLogo } from "./ConnectPeerLogo";
import { internalReplyNotice } from "./internalReplyNotice";

const FACE_SIZE = 18;
const FACE_MS = 120;
const WIDTH_MS = 180;

export interface InternalReplyToggleProps {
  choices: ReplyComposerChoices;
}

interface ToggleFaceProps {
  pressed: boolean;
  locked: boolean;
  counterpart: ConnectPeerIdentity | undefined;
}

const ToggleFace = ({ pressed, locked, counterpart }: ToggleFaceProps) => (
  <Animated.View
    layout={LinearTransition.duration(WIDTH_MS)}
    className={cn(
      "h-8 flex-row items-center overflow-hidden rounded-full",
      pressed && "bg-muted pr-2.5",
      locked && "opacity-70",
    )}
  >
    <View className="size-8 items-center justify-center">
      {pressed || counterpart === undefined ? (
        <Animated.View key="lock" entering={FadeIn.duration(FACE_MS)}>
          <Icon icon={Lock} size={FACE_SIZE} tone={pressed ? "label" : "secondary"} />
        </Animated.View>
      ) : (
        <Animated.View key="audience" entering={FadeIn.duration(FACE_MS)}>
          <ConnectPeerLogo
            id={counterpart.id}
            organizationId={counterpart.organizationId}
            name={counterpart.displayName}
            avatarUrl={counterpart.avatarUrl}
            size={FACE_SIZE}
          />
        </Animated.View>
      )}
    </View>
    {pressed ? (
      <Animated.View entering={FadeIn.duration(FACE_MS).delay(FACE_MS)}>
        <Text numberOfLines={1} className="text-muted-foreground text-xs">
          {m.connect_composer_internal_toggle()}
        </Text>
      </Animated.View>
    ) : null}
  </Animated.View>
);

export const InternalReplyToggle = ({ choices }: InternalReplyToggleProps) => {
  const noun = useAgentNoun();
  const { internal, internalLock: lock, agentAnswered, counterpart } = choices;

  if (!choices.canMarkInternal) return null;

  const locked = lock !== undefined;
  const pressed = internal || locked;
  const notice = internalReplyNotice({
    agentAnswered,
    internal,
    lock,
    noun: noun.lower,
    workspace: counterpart?.displayName,
  });
  const face = <ToggleFace pressed={pressed} locked={locked} counterpart={counterpart} />;

  if (locked) {
    return (
      <NativeDropdown
        label={notice}
        items={[
          {
            checked: true,
            disabled: true,
            icon: "lock",
            label: m.connect_composer_internal_toggle(),
          },
        ]}
      >
        <View
          testID="internalReplyToggle"
          accessibilityRole="button"
          accessibilityLabel={m.connect_composer_internal_toggle()}
          accessibilityHint={notice}
          accessibilityState={{ disabled: true, selected: true }}
        >
          {face}
        </View>
      </NativeDropdown>
    );
  }

  return (
    <Pressable
      testID="internalReplyToggle"
      accessibilityRole="switch"
      accessibilityLabel={m.connect_composer_internal_toggle()}
      accessibilityHint={notice}
      accessibilityState={{ checked: pressed }}
      hitSlop={6}
      onPress={() => {
        haptics.select();
        choices.setInternal(!internal);
      }}
    >
      {face}
    </Pressable>
  );
};
