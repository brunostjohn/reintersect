import type { Href } from "expo-router";
import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import { View } from "react-native";
import { markCallPromiseNudged } from "@/components/calls/callApi";
import { ActivityDetailAction } from "./ActivityDetailFrame";

export interface ActivityFollowUpActionsProps {
  readonly href: Href | null;
  readonly callId: string | null;
  readonly memoryId: string;
  readonly onOpen: (href: Href) => void;
}

export const ActivityFollowUpActions = ({
  href,
  callId,
  memoryId,
  onOpen,
}: ActivityFollowUpActionsProps) => {
  const [marking, setMarking] = useState(false);

  const markFollowedUp = (call: string) => {
    setMarking(true);
    void markCallPromiseNudged({ callId: call, memoryId }).then(() => setMarking(false));
  };

  return (
    <View testID="activitySheetFollowUp" className="flex-row items-center gap-2">
      {href === null ? null : (
        <ActivityDetailAction
          testID="activitySheetOpenConversation"
          primary
          label={m.activity_open_conversation()}
          onPress={() => onOpen(href)}
        />
      )}
      {callId === null ? null : (
        <ActivityDetailAction
          testID="activitySheetMarkFollowedUp"
          label={m.activity_mark_followed_up()}
          disabled={marking}
          onPress={() => markFollowedUp(callId)}
        />
      )}
    </View>
  );
};
