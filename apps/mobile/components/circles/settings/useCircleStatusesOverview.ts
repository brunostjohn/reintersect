import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Tags } from "lucide-react-native";
import { useCircleChatSettings } from "@/components/circles/settings/useCircleChatSettings";

interface CircleStatusesOverviewOptions {
  readonly teamId: string | undefined;
  readonly canManage: boolean;
}

export const useCircleStatusesOverview = ({ teamId, canManage }: CircleStatusesOverviewOptions) => {
  const { state } = useCircleChatSettings(teamId);
  const chat = state === "chat";
  const [statuses] = useQuery(
    chat && canManage && teamId !== undefined && queries.circleChat.statuses({ teamId }),
  );
  const proposalCount = (statuses ?? []).filter((status) => status.state === "proposed").length;

  const row = {
    description:
      proposalCount > 0
        ? m.circle_chat_settings_statuses_overview_proposals({ count: proposalCount })
        : m.circle_chat_settings_statuses_overview_description(),
    icon: Tags,
    label: m.circle_chat_settings_statuses_title(),
    page: "statuses" as const,
    testID: "circleSettingsStatusesRow",
  };

  return chat ? [row] : [];
};
