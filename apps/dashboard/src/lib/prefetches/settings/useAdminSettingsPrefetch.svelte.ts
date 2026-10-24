import type { AdminSettingsPage, AdminSettingsPrefetchOptions } from "./types";
import { CIRCLE_AGENT_FLAG, NOTEPAD_PAGE_SIZE } from "@reintersect/effect/schema";
import {
  getWorkspaceInvitesPageQuery,
  getWorkspaceMembersCountQuery,
  getWorkspaceMembersPageQuery,
  getWorkspaceNotesPageQuery,
  getWorkspacePublicLinksPageQuery,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
  WORKSPACE_INVITES_PAGE_SIZE,
  WORKSPACE_MEMBERS_PAGE_SIZE,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useOrgPermissions } from "$lib/hooks/useOrgPermissions.svelte";

export const useAdminSettingsPrefetch = (getOptions: () => AdminSettingsPrefetchOptions) => {
  const orgPermissions = useOrgPermissions();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const options = $derived(getOptions());
  const page = $derived(orgPermissions.hasRole(["admin", "owner"]) ? options.page : undefined);
  const reads = (...pages: ReadonlyArray<AdminSettingsPage>) =>
    page !== undefined && Array.contains(pages, page);
  const listsMembers = $derived(reads("workspaceMembers", "workspaceInvites"));
  const circleAgentSettings = $derived(
    reads("workspaceAgents") && circleAgentFlag.flagValue === true,
  );
  const org = useZeroQuery(
    () => (reads("workspace", "workspacePublicLinks") ? queries.orgs.current() : undefined),
    () => ({ ttl: options.ttl }),
  );

  usePrefetch(() => ({
    queries: reads("workspace") ? queries.orgs.thisOrg() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceBilling") ? queries.orgs.subscriptions() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations")
      ? queries.integrations.workspaceIntegrations({})
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations", "workspaceAgentsRepositories")
      ? queries.integrations.workspaceLinks({})
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations")
      ? queries.integrations.workspaceConnectorImports({})
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations", "workspaceAgentsRepositories")
      ? queries.integrations.providerCircleLinks({ provider: "Github" })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations")
      ? queries.integrations.providerCircleLinks({ provider: "Linear" })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceIntegrations")
      ? queries.integrations.providerCircleLinks({ provider: "Granola" })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      reads("workspacePublicLinks") && org.current?.publicLinksEnabled === true
        ? getWorkspacePublicLinksPageQuery({
            dir: "backward",
            limit: PUBLIC_LINKS_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceImports") ? queries.chatImports.latest({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceImports") ? queries.chatImports.history({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      reads("workspaceAgents") && agentsFlag.flagValue === true
        ? queries.orgs.agentChatAutoShare()
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      reads("workspaceAgents") && agentsFlag.flagValue === true
        ? queries.orgs.agentChatAutoShareCircles()
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: circleAgentSettings ? queries.orgs.circleAgentModels() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: circleAgentSettings
      ? getWorkspaceNotesPageQuery({ dir: "backward", limit: NOTEPAD_PAGE_SIZE, start: null })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceAgentsEnvVars")
      ? queries.agentEnvironmentVariables.workspace({})
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceAgentsMemory")
      ? queries.memories.profile({ scopeKind: "workspace" })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: listsMembers ? getWorkspaceMembersCountQuery() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: listsMembers ? getWorkspaceMembersCountQuery("admins") : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: listsMembers ? getWorkspaceMembersCountQuery("members") : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceMembers")
      ? getWorkspaceMembersPageQuery({
          excludeSelf: true,
          dir: "backward",
          limit: WORKSPACE_MEMBERS_PAGE_SIZE,
          start: null,
        })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceInvites")
      ? getWorkspaceInvitesPageQuery({
          dir: "backward",
          limit: WORKSPACE_INVITES_PAGE_SIZE,
          start: null,
        })
      : undefined,
    ttl: options.ttl,
  }));
};
