import type { ActivitySourceLine } from "./activitySourceRows";
import { cn, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { Timestamp } from "@/components/Timestamp";

const LINE_FACE = 28;

const SNIPPET_LINES = 4;

export interface ActivitySourceLinesProps {
  readonly lines: ReadonlyArray<ActivitySourceLine>;
  readonly highlightId?: string | null;
}

export const ActivitySourceLines = ({ lines, highlightId = null }: ActivitySourceLinesProps) => (
  <View testID="activitySourceLines" className="-mx-2 gap-1">
    {lines.map((line) => (
      <View
        key={line.id}
        testID={line.id === highlightId ? "activitySourceHighlight" : undefined}
        className={cn(
          "flex-row gap-3 rounded-md px-2 pt-2 pb-1",
          line.id === highlightId && "bg-primary/5",
        )}
      >
        <ChatActorAvatar identity={line.identity} size={LINE_FACE} />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              numberOfLines={1}
              className="shrink font-semibold text-foreground text-sm leading-5"
            >
              {line.name}
            </Text>
            <Timestamp timestamp={line.at} size="xs" />
          </View>
          <Text
            numberOfLines={SNIPPET_LINES}
            className="text-[15px] text-foreground leading-[22px]"
          >
            {line.text}
          </Text>
        </View>
      </View>
    ))}
  </View>
);
