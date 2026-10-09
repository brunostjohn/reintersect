import type { ConnectPeerIdentity } from "@reintersect/connect-svelte/connectIdentity";
import type { TeamVisibility } from "@reintersect/database/zero";
import type { Component } from "svelte";
import type { CircleConnectionMark } from "$lib/components/connect/types";
import Bell from "@lucide/svelte/icons/bell";
import Blocks from "@lucide/svelte/icons/blocks";
import BookUser from "@lucide/svelte/icons/book-user";
import Bot from "@lucide/svelte/icons/bot";
import CreditCard from "@lucide/svelte/icons/credit-card";
import Globe from "@lucide/svelte/icons/globe";
import Import from "@lucide/svelte/icons/import";
import Key from "@lucide/svelte/icons/key";
import Mail from "@lucide/svelte/icons/mail";
import Phone from "@lucide/svelte/icons/phone";
import Plug from "@lucide/svelte/icons/plug";
import Settings from "@lucide/svelte/icons/settings";
import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import Ticket from "@lucide/svelte/icons/ticket";
import User from "@lucide/svelte/icons/user";
import Users from "@lucide/svelte/icons/users";
import { m } from "@reintersect/copy/messages";
import { goto } from "$app/navigation";
import { page } from "$app/state";

interface SettingsNavigationItemBase {
  id: string;
  name: string;
  href: string;
  mobileHref?: string;
  mustExactMatch?: boolean;
  badge?: number;
  visibility?: TeamVisibility;
  connection?: CircleConnectionMark;
}

type SettingsNavigationItem = SettingsNavigationItemBase &
  (
    | { icon: Component; emoji?: never; peer?: never }
    | { emoji: string; icon?: never; peer?: never }
    | { peer: ConnectPeerIdentity; icon?: never; emoji?: never }
  );

export interface SettingsNavigationGroup {
  id: string;
  name: string;
  subsections: SettingsNavigationItem[];
}

interface GetSettingsNavigationOptions {
  isAdminOrOwner: boolean;
  isDesktop: boolean;
  memberCircles?: MemberCircleNavigationItem[];
  pendingInvitesCount: number;
  hasAgentsFeatureFlag?: boolean;
  hasChatImportFeatureFlag?: boolean;
  hasCallsFeatureFlag?: boolean;
  hasPublicLinksFeatureFlag?: boolean;
  hasPassport?: boolean;
  agentsLabel: string;
}

export interface MemberCircleNavigationItem {
  emoji: string;
  name: string;
  slug: string;
  visibility: TeamVisibility;
  peer?: ConnectPeerIdentity;
  connection?: CircleConnectionMark;
}

export const navigateWithinSettings = (event: MouseEvent, href: string) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;

  event.preventDefault();
  gotoWithinSettings(href);
};

export const gotoWithinSettings = (href: string) => {
  void goto(href, {
    state: { ...page.state, settingsHistoryBackTo: page.url.pathname },
  });
};

export const getSettingsNavigation = ({
  isAdminOrOwner,
  isDesktop,
  memberCircles = [],
  pendingInvitesCount,
  hasAgentsFeatureFlag = false,
  hasChatImportFeatureFlag = false,
  hasCallsFeatureFlag = false,
  hasPublicLinksFeatureFlag = false,
  hasPassport = false,
  agentsLabel,
}: GetSettingsNavigationOptions): SettingsNavigationGroup[] => [
  {
    id: "personal",
    name: m.common_labels_personal(),
    subsections: [
      {
        id: "profile",
        name: m.common_labels_profile(),
        icon: User,
        href: "/settings",
        mobileHref: "/settings/profile",
        mustExactMatch: true,
      },
      ...(hasPassport
        ? [
            {
              id: "passport",
              name: m.passport_settings_nav(),
              icon: BookUser,
              href: "/passport?from=settings",
            },
          ]
        : []),
      // The desktop app delivers notifications natively, so the web push
      // settings page only applies to browsers.
      ...(isDesktop
        ? []
        : [
            {
              id: "notifications",
              name: m.common_labels_notifications(),
              icon: Bell,
              href: "/settings/notifications",
            },
          ]),
      {
        id: "preferences",
        name: m.settings_user_nav_preferences(),
        icon: SlidersHorizontal,
        href: "/settings/preferences",
      },
      ...(hasAgentsFeatureFlag
        ? [
            {
              id: "agents",
              name: agentsLabel,
              icon: Bot,
              href: "/settings/agents",
            },
          ]
        : []),
      {
        id: "mcp",
        name: m.settings_user_nav_mcp(),
        icon: Plug,
        href: "/settings/mcp",
      },
      ...(hasPublicLinksFeatureFlag
        ? [
            {
              id: "public-links",
              name: m.public_links_settings_title(),
              icon: Globe,
              href: "/settings/public-links",
            },
          ]
        : []),
    ],
  },
  {
    id: "workspace",
    name: m.common_labels_workspace(),
    subsections: [
      {
        id: "workspace-profile",
        name: m.settings_user_nav_workspace_profile(),
        icon: Users,
        href: "/settings/workspace/profile",
        mustExactMatch: true,
      },
      {
        id: "workspace-emoji",
        name: m.common_labels_emoji(),
        icon: SmilePlus,
        href: "/settings/workspace/emoji",
      },
      ...(hasCallsFeatureFlag
        ? [
            {
              id: "workspace-calls",
              name: m.settings_calls_title(),
              icon: Phone,
              href: "/settings/workspace/calls",
            },
          ]
        : []),
      ...(isAdminOrOwner
        ? [
            {
              id: "workspace-general",
              name: m.common_labels_general(),
              icon: Settings,
              href: "/settings/workspace",
              mustExactMatch: true,
            },
            {
              id: "billing",
              name: m.common_labels_billing(),
              href: "/settings/workspace/billing",
              icon: CreditCard,
            },
            {
              id: "workspace-integrations",
              name: m.common_labels_integrations(),
              icon: Blocks,
              href: "/settings/workspace/integrations",
            },
            ...(hasPublicLinksFeatureFlag
              ? [
                  {
                    id: "workspace-public-links",
                    name: m.public_links_settings_title(),
                    icon: Globe,
                    href: "/settings/workspace/public-links",
                  },
                ]
              : []),
            ...(hasChatImportFeatureFlag
              ? [
                  {
                    id: "workspace-imports",
                    name: m.settings_user_nav_imports(),
                    icon: Import,
                    href: "/settings/workspace/imports",
                  },
                ]
              : []),
            {
              id: "workspace-agents",
              name: agentsLabel,
              icon: Bot,
              href: "/settings/workspace/agents",
            },
            {
              id: "members",
              name: m.common_labels_members(),
              icon: Users,
              href: "/settings/workspace/members",
              mustExactMatch: false,
            },
            {
              id: "invites",
              name: m.common_labels_invites(),
              icon: Mail,
              href: "/settings/workspace/invites",
              mustExactMatch: false,
              badge: pendingInvitesCount,
            },
          ]
        : []),
      {
        id: "workspace-referrals",
        name: m.settings_workspace_referrals_nav(),
        icon: Ticket,
        href: "/settings/workspace/referrals",
      },
    ],
  },
  ...(memberCircles.length > 0
    ? [
        {
          id: "circles",
          name: m.settings_user_nav_your_circles(),
          subsections: memberCircles.map(({ emoji, name, slug, visibility, peer, connection }) => ({
            id: `circle-${slug}`,
            name,
            ...(peer === undefined ? { emoji } : { peer }),
            href: `/settings/circle/${slug}`,
            visibility,
            connection,
          })),
        },
      ]
    : []),
  {
    id: "developer",
    name: m.settings_user_nav_developer(),
    subsections: [
      {
        id: "api-keys",
        name: m.settings_user_nav_api_keys(),
        icon: Key,
        href: "/settings/developer/api-keys",
      },
    ],
  },
];
