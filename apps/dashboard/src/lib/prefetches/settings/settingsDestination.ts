import type { AdminSettingsPage, MemberSettingsPage, SettingsDestination } from "./types";
import { Schema } from "effect";
import { CIRCLE_SETTINGS_SECTIONS } from "$lib/components/ui/settings/parts/circle/circleSettingsSections";

const HREF_BASE = "http://localhost";

const CIRCLE_SETTINGS_PATH = /^\/settings\/circle\/([^/]+)(?:\/([^/]+))?$/;

const MEMBERS_PATH = "/settings/workspace/members";

const MEMBER_PAGES = new Map<string, MemberSettingsPage>([
  ["/settings", "index"],
  ["/settings/profile", "profile"],
  ["/settings/agents", "agents"],
  ["/settings/agents/env-vars", "agentsEnvVars"],
  ["/settings/agents/memory", "agentsMemory"],
  ["/settings/public-links", "publicLinks"],
  ["/settings/developer/api-keys", "apiKeys"],
  ["/settings/workspace/emoji", "workspaceEmoji"],
  ["/settings/workspace/calls", "workspaceCalls"],
  ["/settings/workspace/referrals", "workspaceReferrals"],
]);

const ADMIN_PAGES = new Map<string, AdminSettingsPage>([
  ["/settings/workspace", "workspace"],
  ["/settings/workspace/billing", "workspaceBilling"],
  ["/settings/workspace/integrations", "workspaceIntegrations"],
  ["/settings/workspace/public-links", "workspacePublicLinks"],
  ["/settings/workspace/imports", "workspaceImports"],
  ["/settings/workspace/agents", "workspaceAgents"],
  ["/settings/workspace/agents/env-vars", "workspaceAgentsEnvVars"],
  ["/settings/workspace/agents/memory", "workspaceAgentsMemory"],
  ["/settings/workspace/agents/repositories", "workspaceAgentsRepositories"],
  ["/settings/workspace/invites", "workspaceInvites"],
]);

const MEMBERS_FILTER_PAGES = new Map<string | null, AdminSettingsPage>([
  [null, "workspaceMembers"],
  ["pending", "workspaceInvites"],
]);

const isCircleSettingsSection = Schema.is(Schema.Literal(...CIRCLE_SETTINGS_SECTIONS));

const circleDestination = (pathname: string): SettingsDestination | undefined => {
  const match = CIRCLE_SETTINGS_PATH.exec(pathname);
  const slug = match?.[1];
  const section = match?.[2];

  if (slug === undefined) return undefined;
  if (section === undefined) return { kind: "circle", slug, tab: "overview" };

  return isCircleSettingsSection(section) ? { kind: "circle", slug, tab: section } : undefined;
};

export const settingsDestination = (href: string): SettingsDestination | undefined => {
  const { pathname, searchParams } = new URL(href, HREF_BASE);
  const memberPage = MEMBER_PAGES.get(pathname);
  const adminPage =
    pathname === MEMBERS_PATH
      ? MEMBERS_FILTER_PAGES.get(searchParams.get("filter"))
      : ADMIN_PAGES.get(pathname);

  if (memberPage !== undefined) return { kind: "member", page: memberPage };
  if (adminPage !== undefined) return { kind: "admin", page: adminPage };

  return circleDestination(pathname);
};
