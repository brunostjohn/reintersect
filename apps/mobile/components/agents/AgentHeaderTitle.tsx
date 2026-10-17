import type { ActivityEntry } from "@/components/activity/types";
import { Stack } from "expo-router";
import { memo } from "react";
import { ActivityReasonMark } from "@/components/activity/ActivityGlyphs";
import { reasonText } from "@/components/activity/activityReasons";
import { conversationDisplayTitle } from "@/components/agents/agentConversationMeta";
import { LiveBlobatar } from "@/components/Blobatar";
import { HeaderPillText, HeaderTitlePill } from "@/components/native/HeaderTitlePill";

const BLOBATAR_SIZE = 28;
const HEADER_SHOWN = { headerShown: true };

export interface AgentHeaderTitleProps {
  conversationId: string | undefined;
  title: string;
  generating: boolean;
  trailingActions?: number;
  activity?: ActivityEntry;
}

const AgentHeaderTitleView = ({
  conversationId,
  title,
  generating,
  trailingActions = 1,
  activity,
}: AgentHeaderTitleProps) => {
  if (conversationId === undefined) {
    return <Stack.Screen options={{ ...HEADER_SHOWN, title }} />;
  }

  return (
    <>
      <Stack.Screen options={HEADER_SHOWN} />
      <HeaderTitlePill
        testID="agentConversationTitle"
        name={conversationDisplayTitle(title)}
        avatar={<LiveBlobatar id={conversationId} size={BLOBATAR_SIZE} active={generating} />}
        detail={
          activity === undefined ? undefined : (
            <HeaderPillText
              glyph={<ActivityReasonMark entry={activity} />}
              text={reasonText(activity)}
            />
          )
        }
        trailingActions={trailingActions}
        accessibilityValue={activity === undefined ? undefined : reasonText(activity)}
      />
    </>
  );
};

export const AgentHeaderTitle = memo(AgentHeaderTitleView);
