import type { ConversationNudges } from "@/components/nudges/useConversationNudges";
import type { ConversationNudgeKind } from "@/lib/analytics";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Bot, Gavel } from "lucide-react-native";
import { useEffect } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { Presence } from "@/components/native/Presence";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { haptics } from "@/lib/haptics";

export interface ConversationNudgeProps {
  nudges: ConversationNudges;
  kind: ConversationNudgeKind;
}

export const ConversationNudge = ({ nudges, kind }: ConversationNudgeProps) => {
  const noun = useAgentNoun();
  const active = nudges.nudge === kind;

  useEffect(() => {
    if (active) nudges.shown(kind);
  }, [active, kind, nudges]);

  const decide = kind === "decide";

  return (
    <View className="-mt-6">
      <Presence value={active ? kind : null}>
        {() => (
          <View className="pt-6">
            <View
              testID={`conversationNudge-${kind}`}
              accessibilityRole="summary"
              className="mx-4 flex-row gap-3 rounded-xl border border-border border-dashed bg-card px-4 py-3.5"
            >
              <View className="size-8 items-center justify-center rounded-full bg-muted">
                <Icon icon={decide ? Gavel : Bot} size={16} tone="label" />
              </View>
              <View className="min-w-0 flex-1 gap-3">
                <View>
                  <Text className="font-semibold text-foreground text-sm leading-[19px]">
                    {decide
                      ? m.circles_nudge_decide_heading()
                      : m.circles_nudge_execute_heading({ nounIndefinite: noun.indefinite })}
                  </Text>
                  <Text className="mt-0.5 text-[13px] text-muted-foreground leading-[18px]">
                    {decide ? nudges.body : m.circles_nudge_execute_body()}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1">
                  <Button
                    testID={`conversationNudgeAction-${kind}`}
                    size="sm"
                    className="bg-foreground"
                    onPress={() => {
                      haptics.press();
                      if (decide) {
                        nudges.decide();
                        return;
                      }
                      nudges.execute();
                    }}
                  >
                    <Text className="text-background">
                      {decide ? m.circles_resolve_action() : m.circles_execute_action()}
                    </Text>
                  </Button>
                  <Pressable
                    testID={`conversationNudgeDismiss-${kind}`}
                    accessibilityRole="button"
                    accessibilityLabel={m.circles_nudge_hide()}
                    onPress={() => {
                      haptics.select();
                      nudges.dismiss(kind);
                    }}
                    className="min-h-11 justify-center rounded-md px-3 active:bg-muted"
                  >
                    <Text className="font-medium text-muted-foreground text-sm">
                      {m.common_actions_dismiss()}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        )}
      </Presence>
    </View>
  );
};
