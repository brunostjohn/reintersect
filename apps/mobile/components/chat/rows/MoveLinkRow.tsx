import type { ChatSystemRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups, MoveLinkEvent } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CornerUpRight } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ChatRowSurface } from "./ChatRowSurface";
import { ChatTime } from "./ChatTime";
import { circleLabel } from "./moveRequests";

export interface MoveLinkRowProps {
  row: ChatSystemRow;
  event: MoveLinkEvent;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  lookups: ChatRowLookups | undefined;
}

export const MoveLinkRow = ({ row, event, flash, callbacks, lookups }: MoveLinkRowProps) => {
  const team = lookups?.moveRequest?.(event.moveRequestId).request?.team;
  const count = event.messageCount;
  const { onOpenMovedConversation } = callbacks;

  return (
    <ChatRowSurface
      flash={flash}
      className="px-4 pt-2 pb-0.5"
      testID={`chatMoveLink-${event.moveRequestId}`}
    >
      <View className="min-w-0 flex-row items-start gap-3">
        <View className="h-5 w-8 shrink-0 items-center justify-center">
          <Icon icon={CornerUpRight} size={16} tone="secondary" />
        </View>
        <Text className="min-w-0 flex-1 font-sans text-[13px] text-muted-foreground leading-5">
          {team
            ? m.dm_extras_move_link_text({ count, circle: circleLabel(team) })
            : m.dm_extras_move_link_text_unknown({ count })}
          {team && onOpenMovedConversation ? (
            <Text
              accessibilityRole="link"
              onPress={() => onOpenMovedConversation(event, team.slug)}
              className="font-medium text-foreground/80"
              testID="chatMoveLinkOpen"
            >
              {` ${m.dm_extras_move_link_open()}`}
            </Text>
          ) : null}
        </Text>
        <View className="h-5 shrink-0 justify-center">
          <ChatTime at={row.createdAt} />
        </View>
      </View>
    </ChatRowSurface>
  );
};
