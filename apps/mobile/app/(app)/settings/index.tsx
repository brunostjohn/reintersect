import type { SettingsLink } from "@/components/settings/SettingsLinkGroup";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { captureException } from "@sentry/react-native";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  BadgePlus,
  Bell,
  Blocks,
  Bot,
  CreditCard,
  Globe,
  Key,
  Mail,
  Phone,
  Plug,
  Settings,
  SlidersHorizontal,
  SmilePlus,
  SquareKanban,
  Ticket,
  User,
  Users,
} from "lucide-react-native";
import { View } from "react-native";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { SettingsActionRow, SettingsDetailRow } from "@/components/settings/SettingsControls";
import { SettingsLinkGroup } from "@/components/settings/SettingsLinkGroup";
import {
  SettingsCard,
  SettingsRowDivider,
  SettingsScaffold,
} from "@/components/settings/SettingsScaffold";
import { usePublicLinksFlag } from "@/hooks/publicLinks/usePublicLinksFlag";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { useSignOut } from "@/hooks/useSignOut";
import { confirmDestructive } from "@/lib/confirm";

const ROADMAP_URL = "https://roadmap.reintersect.com";
const CHANGELOG_URL = `${ROADMAP_URL}/changelog`;

const openExternal = (url: string) => {
  void WebBrowser.openBrowserAsync(url).catch(captureException);
};

export default function SettingsScreen() {
  const router = useRouter();
  const { isAdminOrOwner } = useMe();
  const agentNoun = useAgentNoun();
  const agentsEnabled = useAgentsEnabled() === true;
  const callsEnabled = useCallsEnabled();
  const publicLinksEnabled = usePublicLinksFlag().enabled;

  const [pendingInvitations] = useQuery(
    isAdminOrOwner && queries.orgs.pendingInvitations({ search: undefined }),
  );
  const pendingInvitesCount = pendingInvitations?.length ?? 0;

  const [myCircles] = useQuery(queries.circles.myCircles());
  const managedCircles = (myCircles ?? [])
    .flatMap(({ role, team }) =>
      (role === "owner" || role === "admin") && team
        ? [{ emoji: team.emoji, name: team.name, slug: team.slug, visibility: team.visibility }]
        : [],
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  const signOutMutation = useSignOut();

  const confirmSignOut = () => {
    confirmDestructive({
      confirmLabel: m.auth_sign_out(),
      message: m.mobile_settings_sign_out_confirm_message(),
      onConfirm: () => signOutMutation.mutate(),
      title: m.mobile_settings_sign_out_confirm(),
    });
  };

  const version = Constants.expoConfig?.version ?? m.mobile_settings_unknown_version();

  const general: SettingsLink[] = [
    {
      icon: User,
      id: "profile",
      label: m.common_labels_profile(),
      onPress: () => router.push("/settings/profile"),
      testID: "settingsProfileRow",
    },
    {
      icon: Bell,
      id: "notifications",
      label: m.common_labels_notifications(),
      onPress: () => router.push("/settings/notifications"),
      testID: "settingsNotificationsButton",
    },
    {
      icon: SlidersHorizontal,
      id: "preferences",
      label: m.settings_user_nav_preferences(),
      onPress: () => router.push("/settings/preferences"),
      testID: "settingsPreferencesRow",
    },
    ...(agentsEnabled
      ? [
          {
            icon: Bot,
            id: "agents",
            label: agentNoun.titlePlural,
            onPress: () => router.push("/settings/agents"),
            testID: "settingsAgentsRow",
          },
        ]
      : []),
    {
      icon: Plug,
      id: "mcp",
      label: m.settings_user_nav_mcp(),
      onPress: () => router.push("/settings/mcp"),
      testID: "settingsMcpRow",
    },
    ...(publicLinksEnabled
      ? [
          {
            icon: Globe,
            id: "public-links",
            label: m.public_links_settings_title(),
            onPress: () => router.push("/settings/public-links"),
            testID: "settingsPublicLinksRow",
          },
        ]
      : []),
  ];

  const admin: SettingsLink[] = isAdminOrOwner
    ? [
        {
          icon: Settings,
          id: "workspace-general",
          label: m.common_labels_general(),
          onPress: () => router.push("/settings/workspace"),
          testID: "settingsWorkspaceRow",
        },
        {
          icon: CreditCard,
          id: "billing",
          label: m.common_labels_billing(),
          onPress: () => router.push("/settings/billing"),
          testID: "settingsBillingRow",
        },
        {
          icon: Blocks,
          id: "integrations",
          label: m.common_labels_integrations(),
          onPress: () => router.push("/settings/integrations"),
          testID: "settingsIntegrationsRow",
        },
        ...(publicLinksEnabled
          ? [
              {
                icon: Globe,
                id: "workspace-public-links",
                label: m.public_links_settings_title(),
                onPress: () => router.push("/settings/workspace/public-links"),
                testID: "settingsWorkspacePublicLinksRow",
              },
            ]
          : []),
        ...(agentsEnabled
          ? [
              {
                icon: Bot,
                id: "workspace-agents",
                label: agentNoun.titlePlural,
                onPress: () => router.push("/settings/agents/workspace"),
                testID: "settingsWorkspaceAgentsRow",
              },
            ]
          : []),
        {
          icon: Users,
          id: "members",
          label: m.common_labels_members(),
          onPress: () => router.push("/settings/members"),
          testID: "settingsMembersRow",
        },
        {
          badge: pendingInvitesCount > 0 ? pendingInvitesCount : undefined,
          icon: Mail,
          id: "invites",
          label: m.common_labels_invites(),
          onPress: () => router.push("/settings/invites"),
          testID: "settingsInvitesRow",
        },
      ]
    : [];

  const workspace: SettingsLink[] = [
    {
      icon: Users,
      id: "workspace-profile",
      label: m.settings_user_nav_workspace_profile(),
      onPress: () => router.push("/settings/workspace-profile"),
      testID: "settingsWorkspaceProfileRow",
    },
    {
      icon: SmilePlus,
      id: "emoji",
      label: m.common_labels_emoji(),
      onPress: () => router.push("/settings/emoji"),
      testID: "settingsEmojiRow",
    },
    ...(callsEnabled && isAdminOrOwner
      ? [
          {
            icon: Phone,
            id: "workspace-calls",
            label: m.settings_calls_title(),
            onPress: () => router.push("/settings/workspace/calls"),
            testID: "settingsWorkspaceCallsRow",
          },
        ]
      : []),
    ...admin,
    {
      icon: Ticket,
      id: "workspace-referrals",
      label: m.settings_workspace_referrals_nav(),
      onPress: () => router.push("/settings/referrals"),
      testID: "settingsReferralsRow",
    },
  ];

  const circles: SettingsLink[] = managedCircles.map((circle) => ({
    emoji: circle.emoji,
    id: circle.slug,
    label: circle.name,
    locked: circle.visibility === "private",
    onPress: () => router.push(`/circle/${circle.slug}/settings`),
    testID: `settingsCircleRow-${circle.slug}`,
  }));

  const productLinks: SettingsLink[] = [
    {
      icon: Ticket,
      id: "invite-another-team",
      label: m.sidebar_account_invite_another_team(),
      onPress: () => router.push("/settings/referrals"),
      testID: "settingsInviteAnotherTeamRow",
    },
    {
      external: true,
      icon: SquareKanban,
      id: "roadmap",
      label: m.sidebar_account_roadmap(),
      onPress: () => openExternal(ROADMAP_URL),
      testID: "settingsRoadmapRow",
    },
    {
      external: true,
      icon: BadgePlus,
      id: "changelog",
      label: m.sidebar_account_changelog(),
      onPress: () => openExternal(CHANGELOG_URL),
      testID: "settingsChangelogRow",
    },
  ];

  const developer: SettingsLink[] = [
    {
      icon: Key,
      id: "api-keys",
      label: m.settings_user_nav_api_keys(),
      onPress: () => router.push("/settings/developer/api-keys"),
      testID: "settingsApiKeysRow",
    },
  ];

  return (
    <SettingsScaffold testID="settingsScreen" title={m.common_labels_settings()} index>
      <SettingsLinkGroup header={m.common_labels_general()} links={general} />
      <SettingsLinkGroup header={m.common_labels_workspace()} links={workspace} />
      <SettingsLinkGroup header={m.settings_user_nav_your_circles()} links={circles} />
      <SettingsLinkGroup header={m.settings_user_nav_developer()} links={developer} />
      <SettingsLinkGroup links={productLinks} />
      <View className="h-8" />
      <SettingsCard>
        <SettingsDetailRow label={m.mobile_settings_version()} detail={version} />
        <SettingsRowDivider />
        <SettingsActionRow
          testID="settingsSignOutButton"
          label={m.auth_sign_out()}
          tone="destructive"
          disabled={signOutMutation.isPending}
          onPress={confirmSignOut}
        />
      </SettingsCard>
    </SettingsScaffold>
  );
}
