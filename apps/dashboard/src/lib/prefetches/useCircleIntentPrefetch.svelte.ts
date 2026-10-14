import type { TTL } from "@reintersect/database/zero";
import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import { queries } from "@reintersect/zero";
import { untrack } from "svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatPrefetch } from "./useCircleChatPrefetch.svelte";
import { useCircleEntryPrefetch } from "./useCircleEntryPrefetch.svelte";
import { useCircleFeedPrefetch } from "./useCircleFeedPrefetch.svelte";
import { useTeamChatSurface } from "./useTeamChatSurface.svelte";

interface CircleIntentTarget {
  readonly slug: string;
  readonly teamId?: string;
  readonly view?: CircleChatView;
}

interface CircleIntentPrefetchOptions {
  readonly target: CircleIntentTarget;
  readonly ttl?: TTL;
}

export const useCircleIntentPrefetch = (getOptions: () => CircleIntentPrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const slug = $derived(options.target.slug);
  const circleQuery = useZeroQuery(
    () => queries.circles.thisCircle({ circleSlug: slug }),
    () => ({ ttl }),
  );
  const loadedTeamId = $derived(
    !circleQuery.stale && circleQuery.current?.slug === slug ? circleQuery.current.id : undefined,
  );
  const teamId = $derived(options.target.teamId ?? loadedTeamId);
  const surface = useTeamChatSurface(() => ({ teamId, ttl }));
  const entry = $derived(teamId === undefined ? undefined : { circleSlug: slug, teamId });

  useCircleChatPrefetch(() => ({
    teamId: surface.state === "chat" ? teamId : undefined,
    view: options.target.view,
    ttl,
  }));
  useCircleFeedPrefetch({
    getTarget: () => (surface.state === "legacy" ? entry : undefined),
    ttl: untrack(() => ttl),
  });
  useCircleEntryPrefetch(() => ({ target: entry, chat: surface.state !== "legacy", ttl }));
};
