import type { TaskOutputTarget } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { RotateCw } from "lucide-react-native";
import { useRef } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { terminalText } from "./terminalText";
import { useTaskOutput } from "./useTaskOutput";

const LOG_MAX_HEIGHT = 280;

interface TaskOutputLogProps {
  target: TaskOutputTarget;
  live: boolean;
}

const Notice = ({ text }: { text: string }) => (
  <Text className="px-1 text-[12px] text-muted-foreground leading-4">{text}</Text>
);

export const TaskOutputLog = ({ target, live }: TaskOutputLogProps) => {
  const output = useTaskOutput(target, live);
  const scroller = useRef<ScrollView>(null);
  const text = terminalText(output.chunks);

  if (output.missing) return <Notice text={m.agents_panel_activity_output_missing()} />;

  if (output.failed)
    return (
      <View accessibilityRole="alert" className="flex-row items-center gap-2 px-1">
        <Notice text={m.agents_command_terminal_output_failed()} />
        <Pressable
          accessibilityRole="button"
          onPress={output.retry}
          hitSlop={8}
          className="h-6 flex-row items-center gap-1 rounded-md px-1.5 active:bg-accent"
        >
          <Icon icon={RotateCw} size={12} />
          <Text className="text-[12px] text-muted-foreground">{m.common_actions_retry()}</Text>
        </Pressable>
      </View>
    );

  if (text.length > 0)
    return (
      <View
        accessibilityLabel={m.agents_activity_command_output_label()}
        className="overflow-hidden rounded-lg border border-white/10 bg-zinc-900"
      >
        <ScrollView
          ref={scroller}
          nestedScrollEnabled
          style={{ maxHeight: LOG_MAX_HEIGHT }}
          contentContainerClassName="px-3 py-2"
          onContentSizeChange={() => {
            if (live) scroller.current?.scrollToEnd({ animated: false });
          }}
        >
          <Text className="font-mono text-[11px] text-zinc-100 leading-4">{text}</Text>
        </ScrollView>
      </View>
    );

  return output.loaded ? <Notice text={m.agents_panel_activity_output_empty()} /> : null;
};
