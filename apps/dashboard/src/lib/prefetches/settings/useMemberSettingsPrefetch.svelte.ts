import type { MemberSettingsPage, MemberSettingsPrefetchOptions } from "./types";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import {
  CUSTOM_EMOJI_PAGE_SIZE,
  getCustomEmojiPageQuery,
  getMyPublicLinksPageQuery,
  PUBLIC_LINKS_PAGE_SIZE,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { Array } from "effect";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
import { useOrgPermissions } from "$lib/hooks/useOrgPermissions.svelte";

export const useMemberSettingsPrefetch = (getOptions: () => MemberSettingsPrefetchOptions) => {
  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const options = $derived(getOptions());
  const reads = (...pages: ReadonlyArray<MemberSettingsPage>) =>
    options.page !== undefined && Array.contains(pages, options.page);
  const circleAgentModels = $derived(reads("agents") && circleAgentFlag.flagValue === true);

  usePrefetch(() => ({
    queries: reads("index", "profile", "publicLinks", "workspaceCalls")
      ? queries.orgs.current()
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("index", "profile")
      ? queries.memberProfile.byMember({ memberId: auth.memberId })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("index") ? queries.people.meMember() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("index") ? queries.circles.myCircles() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("index") ? queries.connect.mine() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      reads("index") && orgPermissions.hasRole(["admin", "owner"])
        ? queries.orgs.pendingInvitations({ search: undefined })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agents") ? queries.ai.modelProviders({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agents") ? queries.ai.limitSchedule({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: circleAgentModels ? queries.people.myCircleAgentModel() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: circleAgentModels ? queries.orgs.circleAgentModels() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: circleAgentModels ? queries.modelPool.status() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agentsEnvVars") ? queries.agentEnvironmentVariables.personal({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agentsMemory") ? queries.memories.profile({ scopeKind: "member" }) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agentsMemory")
      ? queries.memories.profile({ scopeKind: "workspace" })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("agentsMemory") ? queries.memories.codingSessions({}) : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("publicLinks")
      ? getMyPublicLinksPageQuery({ dir: "backward", limit: PUBLIC_LINKS_PAGE_SIZE, start: null })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceEmoji")
      ? getCustomEmojiPageQuery({
          teamId: null,
          dir: "forward",
          limit: CUSTOM_EMOJI_PAGE_SIZE,
          start: null,
        })
      : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("workspaceReferrals") ? queries.orgs.workspaceReferralCode() : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries: reads("apiKeys") ? queries.developer.apiKeys({}) : undefined,
    ttl: options.ttl,
  }));
};
