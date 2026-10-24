import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { isEveryoneCircle } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Bell,
  Blocks,
  Brain,
  Lock,
  Settings,
  SmilePlus,
  Users,
  Webhook,
} from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import {
  CircleSettingsHeading,
  CircleSettingsHeadingPlaceholder,
  CircleSettingsToolbar,
} from "@/components/circles/settings/CircleSettingsHeader";
import { circleGeneralPrefetchJob } from "@/components/circles/settings/circleGeneralPrefetch";
import { DangerZoneSection } from "@/components/circles/settings/DangerZoneSection";
import { useAgentMemoryFlag } from "@/components/circles/settings/useAgentMemoryFlag";
import { useCircleChatSettings } from "@/components/circles/settings/useCircleChatSettings";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { useCircleStatusesOverview } from "@/components/circles/settings/useCircleStatusesOverview";
import { useLeaveCircle } from "@/components/circles/useLeaveCircle";
import { CardCell } from "@/components/lists/CardCell";
import { cardRows } from "@/components/lists/cardSectionItems";
import { NotFoundState } from "@/components/NotFoundState";
import { presenceFadeIn } from "@/components/native/presenceMotion";
import { useCircleAgentFlag } from "@/components/settings/agents/useCircleAgentFlag";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsRow } from "@/components/settings/SettingsScaffold";
import { useCircleMemberCount } from "@/hooks/useCircleMemberCount";
import { confirmDestructive } from "@/lib/confirm";
import { usePrefetch } from "@/lib/prefetch/usePrefetch";
import { runMutation } from "@/lib/runMutation";

type CircleSettingsPage =
  | "general"
  | "access"
  | "members"
  | "notifications"
  | "statuses"
  | "apps"
  | "integrations"
  | "memory"
  | "emoji";

const VIEW_CIRCLE_ACTIONS = 2;

const memberCountDetail = (memberCount: ReturnType<typeof useCircleMemberCount>) => {
  if (!memberCount) return { detail: "" };
  if (memberCount.capped) return { detail: m.common_counts_capped({ count: memberCount.count }) };

  return { detail: `${memberCount.count}` };
};

interface OverviewRowsOptions {
  readonly canManage: boolean;
  readonly memberCount: ReturnType<typeof useCircleMemberCount>;
  readonly statusesRows: ReturnType<typeof useCircleStatusesOverview>;
  readonly memoryEnabled: boolean;
}

const overviewRows = ({
  canManage,
  memberCount,
  statusesRows,
  memoryEnabled,
}: OverviewRowsOptions) => [
  ...(canManage
    ? [
        {
          description: m.settings_circle_overview_general_description(),
          icon: Settings,
          label: m.common_labels_general(),
          page: "general" as const,
          testID: "circleSettingsGeneralRow",
        },
        {
          description: m.settings_circle_overview_access_description(),
          icon: Lock,
          label: m.common_labels_access(),
          page: "access" as const,
          testID: "circleSettingsAccessRow",
        },
      ]
    : []),
  {
    description: m.settings_circle_overview_members_description(),
    ...memberCountDetail(memberCount),
    icon: Users,
    label: m.common_labels_members(),
    page: "members" as const,
    testID: "circleSettingsMembersRow",
  },
  {
    description: m.settings_circle_overview_emoji_description(),
    icon: SmilePlus,
    label: m.common_labels_emoji(),
    page: "emoji" as const,
    testID: "circleSettingsEmojiRow",
  },
  {
    description: m.settings_circle_overview_notifications_description(),
    icon: Bell,
    label: m.common_labels_notifications(),
    page: "notifications" as const,
    testID: "circleSettingsNotificationsRow",
  },
  ...statusesRows,
  ...(canManage
    ? [
        {
          description: m.settings_circle_apps_overview_description(),
          icon: Webhook,
          label: m.settings_circle_webhooks_title(),
          page: "apps" as const,
          testID: "circleSettingsAppsRow",
        },
      ]
    : []),
  ...(memoryEnabled
    ? [
        {
          description: m.settings_circle_overview_memory_description(),
          icon: Brain,
          label: m.common_labels_memory(),
          page: "memory" as const,
          testID: "circleSettingsMemoryRow",
        },
      ]
    : []),
  ...(canManage
    ? [
        {
          description: m.settings_circle_overview_integrations_description(),
          icon: Blocks,
          label: m.common_labels_integrations(),
          page: "integrations" as const,
          testID: "circleSettingsIntegrationsRow",
        },
      ]
    : []),
];

export default function CircleSettingsOverviewScreen() {
  const router = useRouter();
  const z = useZero();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound, canManage, iAmOwner, meMemberSettled } = useCircleSettings(slug);
  const chatSettings = useCircleChatSettings(circle?.id);
  const { enabled: memoryEnabled } = useAgentMemoryFlag();
  const circleAgentFlag = useCircleAgentFlag();
  const memberCount = useCircleMemberCount(slug);
  const statusesRows = useCircleStatusesOverview({ teamId: circle?.id, canManage });
  const everyoneCircle = isEveryoneCircle({ joinPolicy: circle?.joinPolicy });
  const ready = circle !== undefined && meMemberSettled && chatSettings.state !== "pending";
  const [readyAtMount] = useState(ready);
  const [circleAtMount] = useState(circle !== undefined);
  const reduceMotion = useReducedMotion();
  const arrival = readyAtMount ? undefined : presenceFadeIn(reduceMotion);
  const open = (page: CircleSettingsPage) => router.push(`/circle/${slug}/settings/${page}`);

  usePrefetch([circleGeneralPrefetchJob("visible")], canManage && circleAgentFlag.enabled);

  const leave = useLeaveCircle(() => router.dismissTo("/"));

  const leaveCircle = () => {
    if (circle) leave({ kind: "confirm", teamId: circle.id, owner: iAmOwner });
  };

  const deleteCircle = () => {
    confirmDestructive({
      confirmLabel: m.common_actions_delete(),
      message: m.mobile_settings_index_this_permanently_removes_the_circle(),
      onConfirm: () => {
        runMutation(z.mutate(mutators.team.delete({ slug })));
        router.dismissTo("/");
      },
      title: m.mobile_settings_index_delete_this_circle(),
    });
  };

  const rows = ready ? overviewRows({ canManage, memberCount, statusesRows, memoryEnabled }) : [];

  const items = cardRows(rows).map(({ row, edge }) => ({ key: row.page, kind: "row", row, edge }));

  return (
    <>
      <CircleSettingsToolbar
        disabled={notFound}
        onViewCircle={() => router.push(`/circle/${slug}`)}
      />
      <SettingsList
        testID="circleSettingsScreen"
        title={circle ? `${circle.emoji} ${circle.name}` : m.circles_actions_circle_settings()}
        index
        trailingActions={VIEW_CIRCLE_ACTIONS}
        heading={
          circle ? (
            <Animated.View entering={circleAtMount ? undefined : presenceFadeIn(reduceMotion)}>
              <CircleSettingsHeading
                emoji={circle.emoji}
                name={circle.name}
                isPrivate={circle.visibility === "private"}
              />
            </Animated.View>
          ) : (
            <CircleSettingsHeadingPlaceholder />
          )
        }
        header={
          notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : <View className="h-6" />
        }
        items={items}
        renderItem={({ row: { page, ...row }, edge }) => (
          <Animated.View entering={arrival}>
            <CardCell edge={edge} divided>
              <SettingsRow {...row} onPress={() => open(page)} />
            </CardCell>
          </Animated.View>
        )}
        footer={
          circle && ready ? (
            <Animated.View entering={arrival}>
              <DangerZoneSection
                canLeave={circle.visibility !== "public"}
                canManage={canManage}
                everyoneCircle={everyoneCircle}
                onLeave={leaveCircle}
                onDelete={deleteCircle}
              />
            </Animated.View>
          ) : null
        }
      />
    </>
  );
}
