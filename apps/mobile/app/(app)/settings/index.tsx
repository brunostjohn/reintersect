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
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { CardCell } from "@/components/lists/CardCell";
import { cardSectionItems } from "@/components/lists/cardSectionItems";
import { useAgentsEnabled } from "@/components/PosthogTracker";
import { SettingsActionRow, SettingsDetailRow } from "@/components/settings/SettingsControls";
import { SettingsList } from "@/components/settings/SettingsList";
import { SettingsRow } from "@/components/settings/SettingsScaffold";
import { SettingsSectionChrome } from "@/components/settings/SettingsSectionChrome";
import { settingsPagePrefetchJob } from "@/components/settings/settingsPrefetch";
import { usePublicLinksFlag } from "@/hooks/publicLinks/usePublicLinksFlag";
import { useAgentNoun } from "@/hooks/useAgentNoun";
import { useMe } from "@/hooks/useMe";
import { useSignOut } from "@/hooks/useSignOut";
import { confirmDestructive } from "@/lib/confirm";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";

type SettingsIndexRow =
  | { readonly kind: "link"; readonly link: SettingsLink }
  | { readonly kind: "version" }
  | { readonly kind: "signOut" };

const settingsIndexRowKey = (row: SettingsIndexRow) =>
  row.kind === "link" ? row.link.id : row.kind;

const linkRows = (links: ReadonlyArray<SettingsLink>): ReadonlyArray<SettingsIndexRow> =>
  links.map((link) => ({ kind: "link", link }));

const ROADMAP_URL = "https://roadmap.reintersect.com";
const CHANGELOG_URL = `${ROADMAP_URL}/changelog`;

const openExternal = (url: string) => {
  void WebBrowser.openBrowserAsync(url).catch(captureException);
};

export default function SettingsScreen() {
  const router = useRouter();
  const intent = usePrefetchIntent();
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
            onPressIn: () => intent(settingsPagePrefetchJob("providers")),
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
          badge: pendingInvitesCount > 0 ? pendingInvitesCount : undefined,
          icon: Users,
          id: "members",
          label: m.common_labels_members(),
          onPress: () => router.push("/settings/members"),
          testID: "settingsMembersRow",
        },
      ]
    : [];

  const workspace: SettingsLink[] = [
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

  const items = cardSectionItems<SettingsIndexRow>({
    rowKey: settingsIndexRowKey,
    sections: [
      { key: "general", header: m.common_labels_general(), rows: linkRows(general) },
      { key: "workspace", header: m.common_labels_workspace(), rows: linkRows(workspace) },
      { key: "developer", header: m.settings_user_nav_developer(), rows: linkRows(developer) },
      { key: "circles", header: m.settings_user_nav_your_circles(), rows: linkRows(circles) },
      { key: "product", rows: linkRows(productLinks) },
      { key: "account", rows: [{ kind: "version" }, { kind: "signOut" }] },
    ],
  });

  const renderRow = (row: SettingsIndexRow) => {
    if (row.kind === "link") return <SettingsRow {...row.link} />;
    if (row.kind === "version") {
      return <SettingsDetailRow label={m.mobile_settings_version()} detail={version} />;
    }

    return (
      <SettingsActionRow
        testID="settingsSignOutButton"
        label={m.auth_sign_out()}
        tone="destructive"
        disabled={signOutMutation.isPending}
        onPress={confirmSignOut}
      />
    );
  };

  return (
    <SettingsList
      testID="settingsScreen"
      title={m.common_labels_settings()}
      index
      items={items}
      renderItem={(item) =>
        item.kind === "row" ? (
          <CardCell edge={item.edge} divided>
            {renderRow(item.row)}
          </CardCell>
        ) : (
          <SettingsSectionChrome item={item} />
        )
      }
    />
  );
}
