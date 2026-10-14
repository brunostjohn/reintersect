import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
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
import { Fragment } from "react";
import { View } from "react-native";
import {
  CircleSettingsHeading,
  CircleSettingsToolbar,
} from "@/components/circles/settings/CircleSettingsHeader";
import { DangerZoneSection } from "@/components/circles/settings/DangerZoneSection";
import { useAgentMemoryFlag } from "@/components/circles/settings/useAgentMemoryFlag";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { InsetGroup } from "@/components/native/InsetGroup";
import {
  SettingsRow,
  SettingsRowDivider,
  SettingsScaffold,
} from "@/components/settings/SettingsScaffold";
import { confirmDestructive } from "@/lib/confirm";
import { runMutation } from "@/lib/runMutation";

type CircleSettingsPage =
  | "general"
  | "access"
  | "members"
  | "notifications"
  | "apps"
  | "integrations"
  | "memory"
  | "emoji";

export default function CircleSettingsOverviewScreen() {
  const router = useRouter();
  const z = useZero();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, notFound, canManage } = useCircleSettings(slug);
  const { enabled: memoryEnabled } = useAgentMemoryFlag();
  const open = (page: CircleSettingsPage) => router.push(`/circle/${slug}/settings/${page}`);

  const leaveCircle = () => {
    if (!circle) return;
    confirmDestructive({
      confirmLabel: m.circles_actions_leave_circle(),
      message: m.mobile_settings_index_you_ll_lose_access_until(),
      onConfirm: () => {
        runMutation(z.mutate(mutators.teamMember.leave({ teamId: circle.id })));
        router.dismissTo("/");
      },
      title: m.circles_leave_title(),
    });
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

  const rows = circle
    ? [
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
          detail: `${circle.teamMembers.length + 1}`,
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
      ]
    : [];

  return (
    <SettingsScaffold
      testID="circleSettingsScreen"
      title={circle ? `${circle.emoji} ${circle.name}` : m.circles_actions_circle_settings()}
      index
      heading={
        circle ? (
          <CircleSettingsHeading
            emoji={circle.emoji}
            name={circle.name}
            isPrivate={circle.visibility === "private"}
          />
        ) : (
          <View className="h-2" />
        )
      }
    >
      {circle ? (
        <CircleSettingsToolbar onViewCircle={() => router.push(`/circle/${slug}`)} />
      ) : null}
      {notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
      {circle ? (
        <>
          <InsetGroup className="mt-6">
            {rows.map(({ page, ...row }, index) => (
              <Fragment key={page}>
                {index > 0 ? <SettingsRowDivider /> : null}
                <SettingsRow {...row} onPress={() => open(page)} />
              </Fragment>
            ))}
          </InsetGroup>

          <DangerZoneSection
            canLeave={circle.visibility !== "public"}
            canManage={canManage}
            onLeave={leaveCircle}
            onDelete={deleteCircle}
          />
        </>
      ) : null}
    </SettingsScaffold>
  );
}
