import type { Component } from "svelte";
import CreditCard from "@lucide/svelte/icons/credit-card";
import Key from "@lucide/svelte/icons/key";
import Mail from "@lucide/svelte/icons/mail";
import Settings from "@lucide/svelte/icons/settings";
import User from "@lucide/svelte/icons/user";
import Users from "@lucide/svelte/icons/users";

export interface SettingsNavigationItem {
  id: string;
  name: string;
  icon: Component;
  href: string;
  mobileHref?: string;
  mustExactMatch?: boolean;
  badge?: number;
}

export interface SettingsNavigationGroup {
  id: string;
  name: string;
  subsections: SettingsNavigationItem[];
}

interface GetSettingsNavigationOptions {
  isAdminOrOwner: boolean;
  pendingInvitesCount: number;
}

export const getSettingsNavigation = ({
  isAdminOrOwner,
  pendingInvitesCount,
}: GetSettingsNavigationOptions): SettingsNavigationGroup[] => [
  {
    id: "personal",
    name: "General",
    subsections: [
      {
        id: "profile",
        name: "Profile",
        icon: User,
        href: "/settings",
        mobileHref: "/settings/profile",
        mustExactMatch: true,
      },
    ],
  },
  {
    id: "workspace",
    name: "Workspace",
    subsections: [
      {
        id: "workspace-profile",
        name: "Workspace Profile",
        icon: Users,
        href: "/settings/workspace/profile",
        mustExactMatch: true,
      },
      ...(isAdminOrOwner
        ? [
            {
              id: "workspace-general",
              name: "General",
              icon: Settings,
              href: "/settings/workspace",
              mustExactMatch: true,
            },
            {
              id: "billing",
              name: "Billing",
              href: "/settings/workspace/billing",
              icon: CreditCard,
            },
            {
              id: "members",
              name: "Members",
              icon: Users,
              href: "/settings/workspace/members",
              mustExactMatch: false,
            },
            {
              id: "invites",
              name: "Invites",
              icon: Mail,
              href: "/settings/workspace/invites",
              mustExactMatch: false,
              badge: pendingInvitesCount,
            },
          ]
        : []),
    ],
  },
  {
    id: "developer",
    name: "Developer",
    subsections: [
      {
        id: "api-keys",
        name: "API Keys",
        icon: Key,
        href: "/settings/developer/api-keys",
      },
    ],
  },
];
