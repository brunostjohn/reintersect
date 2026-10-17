import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useRouter } from "expo-router";
import { Phone } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { clockTime } from "@/lib/calendarTime";

const LINE_CLASS = "text-[13px] text-muted-foreground leading-5";

interface CallTopicCall {
  readonly id: string;
  readonly postId: string | null;
  readonly title: string | null;
}

export interface PaneCallTopicRowProps {
  call: CallTopicCall | undefined;
  at: number;
}

export const PaneCallTopicRow = ({ call, at }: PaneCallTopicRowProps) => {
  const router = useRouter();
  const label = call?.title
    ? m.circle_chat_pane_call_topic_titled({ title: call.title })
    : m.circle_chat_pane_call_topic();
  const linked = call !== undefined && call.postId !== null;

  return (
    <View className="min-w-0 flex-row items-center gap-3 px-4 py-1.5" testID="paneCallTopic">
      <View className="w-8 shrink-0 items-center">
        <Icon icon={Phone} size={14} tone="secondary" />
      </View>
      <View className="min-w-0 shrink flex-row items-center gap-1.5">
        <Pressable
          accessibilityRole={linked ? "link" : undefined}
          disabled={!linked}
          hitSlop={6}
          onPress={() =>
            call === undefined
              ? undefined
              : router.push({ pathname: "/call/[callId]/summary", params: { callId: call.id } })
          }
          className="min-w-0 shrink active:opacity-70"
        >
          <Text numberOfLines={1} className={LINE_CLASS}>
            {label}
          </Text>
        </Pressable>
        <Text importantForAccessibility="no" accessibilityElementsHidden className={LINE_CLASS}>
          ·
        </Text>
        <Text className={`${LINE_CLASS} shrink-0 tabular-nums`}>{clockTime(at)}</Text>
      </View>
    </View>
  );
};
