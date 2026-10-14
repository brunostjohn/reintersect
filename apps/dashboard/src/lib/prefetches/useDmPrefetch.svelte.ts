import type { TTL } from "@reintersect/database/zero";
import {
  DM_MESSAGES_PAGE_SIZE,
  getDmMessagesPageQuery,
  getInitialDmMessagesQuery,
  queries,
} from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useAuthContext } from "$lib/components/authGuard/context";
import { upcomingWindow } from "$lib/components/calls/home/upcomingCalls";
import { useDmContextOpen } from "$lib/components/dms/context/dmContextOpen.svelte";
import { reintersectClosedSince } from "$lib/components/dms/promises/promises";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { permalinkIslandLimit } from "./permalinkIsland";

interface DmContextPrefetchOptions {
  readonly partnerId: string | undefined;
  readonly ttl?: TTL;
}

interface DmPrefetchOptions {
  readonly personId: string | undefined;
  readonly messageId?: string;
  readonly ttl?: TTL;
}

export const useDmContextPrefetch = (getOptions: () => DmContextPrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const partnerId = $derived(options.partnerId);

  usePrefetch(() => ({
    queries:
      partnerId === undefined
        ? undefined
        : queries.dmContext.nextCall({
            partnerId,
            nowMs: upcomingWindow(Date.now()).nowMs,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      partnerId === undefined ? undefined : queries.dmContext.waitingConversations({ partnerId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: partnerId === undefined ? undefined : queries.dmContext.jointDecisions({ partnerId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      partnerId === undefined ? undefined : queries.dmContext.sharedAgentChats({ partnerId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: partnerId === undefined ? undefined : queries.dmContext.sharedCircles({ partnerId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      partnerId === undefined ? undefined : queries.dmExtras.pairMemories({ personId: partnerId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      partnerId === undefined ? undefined : queries.memberProfile.byMember({ memberId: partnerId }),
    ttl,
  }));
};

export const useDmPrefetch = (getOptions: () => DmPrefetchOptions) => {
  const auth = useAuthContext();
  const flag = useCircleChatFlag();
  const context = useDmContextOpen();
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const personId = $derived(options.personId);
  const extrasId = $derived(flag.flagValue === true ? personId : undefined);
  const partnerId = $derived(extrasId === auth.memberId ? undefined : extrasId);
  const panelId = $derived(context.open ? partnerId : undefined);
  const messageId = $derived(personId === undefined ? undefined : options.messageId);
  const landing = useZeroQuery(
    () =>
      personId === undefined || messageId === undefined
        ? undefined
        : queries.people.oneSingularMessage({ id: messageId, personId }),
    () => ({ ttl }),
  );
  const start = $derived(
    messageId === undefined || landing.stale || landing.current?.id !== messageId
      ? undefined
      : { id: landing.current.id, createdAt: landing.current.createdAt },
  );

  usePrefetch(() => ({
    queries: personId === undefined ? undefined : queries.people.person({ memberId: personId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      personId === undefined ? undefined : queries.people.conversation({ fromMemberId: personId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      personId === undefined || messageId !== undefined
        ? undefined
        : getInitialDmMessagesQuery({ personId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      personId === undefined || start === undefined
        ? undefined
        : getDmMessagesPageQuery({
            personId,
            dir: "backward",
            limit: permalinkIslandLimit(DM_MESSAGES_PAGE_SIZE),
            start,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      personId === undefined || start === undefined
        ? undefined
        : getDmMessagesPageQuery({
            personId,
            dir: "forward",
            limit: permalinkIslandLimit(DM_MESSAGES_PAGE_SIZE),
            start,
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: personId === undefined ? undefined : queries.dmExtras.moveRequests({ personId }),
    ttl,
  }));

  usePrefetch(() => ({
    queries:
      extrasId === undefined ? undefined : queries.dmExtras.pairPromises({ personId: extrasId }),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      extrasId === undefined
        ? undefined
        : queries.dmExtras.pairPromisesClosedByReintersect({
            personId: extrasId,
            sinceMs: reintersectClosedSince(Date.now()),
          }),
    ttl,
  }));
  usePrefetch(() => ({
    queries: extrasId === undefined ? undefined : queries.dmExtras.myFollowUps({}),
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      partnerId === undefined ? undefined : queries.dmExtras.pairState({ personId: partnerId }),
    ttl,
  }));

  useDmContextPrefetch(() => ({ partnerId: panelId, ttl }));
};
