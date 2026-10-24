import type { CircleSettingsPrefetchOptions, CircleSettingsTab } from "./types";
import { isChatCapableCircle } from "@reintersect/database/circleChat";
import { CIRCLE_AGENT_FLAG, isEveryoneCircle } from "@reintersect/effect/schema";
import {
  CIRCLE_MEMBERS_PAGE_SIZE,
  CUSTOM_EMOJI_PAGE_SIZE,
  getCircleMembersCountQuery,
  getCircleMembersPageQuery,
  getCustomEmojiPageQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { Array } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { hasCurrentRole } from "$lib/hooks/rolePermissions";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";

export const useCircleSettingsPrefetch = (getOptions: () => CircleSettingsPrefetchOptions) => {
  const chatFlag = useCircleChatFlag();
  const circleAgentFlag = useFeatureFlag(
    () => CIRCLE_AGENT_FLAG,
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const options = $derived(getOptions());
  const slug = $derived(options.slug);
  const reads = (...tabs: ReadonlyArray<CircleSettingsTab>) => Array.contains(tabs, options.tab);
  const circle = useZeroQuery(
    () => (slug === undefined ? undefined : queries.circles.findBySlug({ teamSlug: slug })),
    () => ({ ttl: options.ttl }),
  );
  const member = useZeroQuery(
    () => (slug === undefined ? undefined : queries.circles.meMember({ teamSlug: slug })),
    () => ({ ttl: options.ttl }),
  );
  const team = $derived(circle.current?.slug === slug ? circle.current : undefined);
  const teamId = $derived(team?.id);
  const canManage = $derived(
    member.current?.teamId === teamId && hasCurrentRole(member.current?.role, ["owner", "admin"]),
  );
  const chatMembership = useZeroQuery(
    () =>
      teamId !== undefined &&
      chatFlag.flagValue === true &&
      reads("overview", "general", "notifications", "statuses")
        ? queries.circleChat.membership({ teamId })
        : undefined,
    () => ({ ttl: options.ttl }),
  );
  const chatTeam = $derived(chatMembership.current?.team);
  const chat = $derived(
    chatTeam !== undefined &&
      chatTeam.id === teamId &&
      chatTeam.kind === "chat" &&
      isChatCapableCircle(chatTeam),
  );

  usePrefetch(() => ({
    queries:
      teamId !== undefined && (!reads("overview") || team?.external === true)
        ? queries.connect.forCircle({ teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("overview", "notifications", "webhooks")
        ? queries.appStreams.forCircle({ teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && chat && (reads("statuses") || (reads("overview") && canManage))
        ? queries.circleChat.statuses({ teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined &&
      (reads("emoji", "connections") ||
        (reads("access") && team !== undefined && !isEveryoneCircle(team)))
        ? queries.circles.thisCircle({ circleSlug: slug })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined && reads("members")
        ? getCircleMembersCountQuery({ circleSlug: slug })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined && reads("members")
        ? getCircleMembersCountQuery({ circleSlug: slug, role: "admins" })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined && reads("members")
        ? getCircleMembersCountQuery({ circleSlug: slug, role: "members" })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined && reads("overview", "members")
        ? getCircleMembersPageQuery({
            circleSlug: slug,
            excludeSelf: true,
            dir: "backward",
            limit: CIRCLE_MEMBERS_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("emoji")
        ? getCustomEmojiPageQuery({
            teamId,
            dir: "forward",
            limit: CUSTOM_EMOJI_PAGE_SIZE,
            start: null,
          })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      slug !== undefined && reads("integrations")
        ? queries.integrations.workspaceIntegrations({})
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("integrations")
        ? queries.integrations.circleLinks({ teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("memory")
        ? queries.memories.profile({ scopeKind: "circle", teamId })
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("general") && circleAgentFlag.flagValue === true
        ? queries.modelPool.status()
        : undefined,
    ttl: options.ttl,
  }));
  usePrefetch(() => ({
    queries:
      teamId !== undefined && reads("general") && circleAgentFlag.flagValue === true
        ? queries.circleAgentNotepad.circleNotes({ teamId })
        : undefined,
    ttl: options.ttl,
  }));
};
