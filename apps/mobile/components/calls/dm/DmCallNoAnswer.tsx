import type { DmCallPartner } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { ArrowLeft, Phone } from "lucide-react-native";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Icon } from "@/components/native/Icon";
import { avatarRung } from "@/lib/apolloCdn";
import { haptics } from "@/lib/haptics";

const WHITE = "#FFFFFF";

export interface DmCallNoAnswerProps {
  partner: DmCallPartner;
  calling: boolean;
  onCallAgain: () => void;
  onBackToChat: () => void;
}

export const DmCallNoAnswer = ({
  partner,
  calling,
  onCallAgain,
  onBackToChat,
}: DmCallNoAnswerProps) => {
  const insets = useSafeAreaInsets();

  return (
    <View
      testID="dmCallNoAnswer"
      accessibilityLiveRegion="polite"
      className="flex-1 items-center justify-center gap-6 bg-background px-4"
      style={{ paddingBottom: insets.bottom + 40, paddingTop: insets.top + 40 }}
    >
      <View className="opacity-80">
        <AvatarWrapper
          memberId={partner.memberId}
          user={partner.user}
          imageWidth={avatarRung(72)}
          className="size-[72px]"
        />
      </View>

      <View className="max-w-sm items-center gap-1.5">
        <Text accessibilityRole="header" className="font-semibold text-lg tracking-tight">
          {m.calls_dm_no_answer()}
        </Text>
        <Text className="text-center text-muted-foreground text-sm">
          {m.calls_dm_no_answer_hint({ name: partner.name })}
        </Text>
      </View>

      <View className="w-full max-w-xs gap-2">
        <Button
          testID="dmCallAgain"
          variant="brand"
          className="h-11 min-h-11 px-5"
          disabled={calling}
          accessibilityState={{ busy: calling, disabled: calling }}
          onPress={onCallAgain}
        >
          <Icon icon={Phone} size={16} color={WHITE} />
          <Text className="font-medium text-sm">{m.calls_dm_call_again()}</Text>
        </Button>
        <Button
          variant="outline"
          className="h-11 min-h-11 px-5"
          onPress={() => {
            haptics.tap();
            onBackToChat();
          }}
        >
          <Icon icon={ArrowLeft} size={16} tone="label" />
          <Text className="font-medium text-sm">{m.calls_dm_back_to_chat()}</Text>
        </Button>
      </View>
    </View>
  );
};
