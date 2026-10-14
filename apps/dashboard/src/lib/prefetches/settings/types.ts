import type { TTL } from "@reintersect/database/zero";
import type { CircleSettingsSection } from "$lib/components/ui/settings/parts/circle/circleSettingsSections";

export type MemberSettingsPage =
  | "index"
  | "profile"
  | "agents"
  | "agentsEnvVars"
  | "agentsMemory"
  | "publicLinks"
  | "apiKeys"
  | "workspaceEmoji"
  | "workspaceCalls"
  | "workspaceReferrals";

export type AdminSettingsPage =
  | "workspace"
  | "workspaceBilling"
  | "workspaceIntegrations"
  | "workspacePublicLinks"
  | "workspaceImports"
  | "workspaceAgents"
  | "workspaceAgentsEnvVars"
  | "workspaceAgentsMemory"
  | "workspaceAgentsRepositories"
  | "workspaceMembers"
  | "workspaceInvites";

export type CircleSettingsTab = CircleSettingsSection | "overview";

export type SettingsDestination =
  | { readonly kind: "member"; readonly page: MemberSettingsPage }
  | { readonly kind: "admin"; readonly page: AdminSettingsPage }
  | { readonly kind: "circle"; readonly slug: string; readonly tab: CircleSettingsTab };

export interface SettingsRoutePrefetchOptions {
  readonly href: string | null | undefined;
  readonly ttl?: TTL;
}

export interface MemberSettingsPrefetchOptions {
  readonly page: MemberSettingsPage | undefined;
  readonly ttl: TTL;
}

export interface AdminSettingsPrefetchOptions {
  readonly page: AdminSettingsPage | undefined;
  readonly ttl: TTL;
}

export interface CircleSettingsPrefetchOptions {
  readonly slug: string | undefined;
  readonly tab: CircleSettingsTab;
  readonly ttl: TTL;
}
