import type { TTL } from "@reintersect/database/zero";
import type { ActivitySourceOrigin } from "$lib/components/activity/activitySource";
import type { ActivityEntry } from "$lib/components/activity/types";
import { getCircleMembersCountQuery, queries } from "@reintersect/zero";
import { usePrefetch } from "@reintersect/zero-svelte";
import { useQueryClient } from "@tanstack/svelte-query";
import { isOwnPromiseItem } from "$lib/components/activity/activityEntry";
import {
  appStreamLatestQuery,
  callSourceOrigin,
  chatMessageAnchor,
  chatSourcePage,
  circleDecidedQuery,
  circleRecentQuery,
  dmCallAnchor,
  dmMessageAnchor,
  dmSourcePage,
} from "$lib/components/activity/activityPaneQueries";
import { activityPromiseOf } from "$lib/components/activity/activityPromise";
import { publishRequestQueryOptions } from "$lib/components/activity/activityPublishRequest";
import { useAuthContext } from "$lib/components/authGuard/context";
import { useZeroQuery } from "$lib/components/zero";

interface ActivityPanePrefetchOptions {
  readonly entry: ActivityEntry | undefined;
  readonly ttl?: TTL;
}

interface ActivitySourcePrefetchOptions {
  readonly origin: ActivitySourceOrigin | null;
  readonly ttl?: TTL;
}

const useActivitySourcePrefetch = (getOptions: () => ActivitySourcePrefetchOptions) => {
  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const origin = $derived(options.origin);
  const dmMessage = useZeroQuery(
    () => (origin?.kind === "dm" ? dmMessageAnchor(origin.personId, origin.messageId) : undefined),
    () => ({ ttl }),
  );
  const dmCall = useZeroQuery(
    () => (origin?.kind === "dmCall" ? dmCallAnchor(origin.personId, origin.callId) : undefined),
    () => ({ ttl }),
  );
  const dmAnchor = $derived(origin?.kind === "dmCall" ? dmCall.current : dmMessage.current);
  const chatAnchor = useZeroQuery(
    () =>
      origin?.kind === "circleChat"
        ? chatMessageAnchor(origin.teamId, origin.messageId)
        : undefined,
    () => ({ ttl }),
  );
  const dmPerson = $derived(
    origin?.kind === "dm" || origin?.kind === "dmCall" ? origin.personId : undefined,
  );
  const dmCursor = $derived(dmAnchor ? { id: dmAnchor.id, createdAt: dmAnchor.createdAt } : null);
  const chatTeamId = $derived(origin?.kind === "circleChat" ? origin.teamId : undefined);
  const chatAnchorId = $derived(chatAnchor.current?.id);

  usePrefetch(() => ({
    queries: dmPerson && dmCursor ? dmSourcePage(dmPerson, "backward", dmCursor) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: dmPerson && dmCursor ? dmSourcePage(dmPerson, "forward", dmCursor) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      chatTeamId && chatAnchorId ? chatSourcePage(chatTeamId, "backward", chatAnchorId) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      chatTeamId && chatAnchorId ? chatSourcePage(chatTeamId, "forward", chatAnchorId) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: origin?.kind === "call" ? queries.calls.byId({ callId: origin.callId }) : undefined,
    ttl,
  }));
};

export const useActivityPanePrefetch = (getOptions: () => ActivityPanePrefetchOptions) => {
  const auth = useAuthContext();
  const queryClient = useQueryClient();

  const options = $derived(getOptions());
  const ttl = $derived(options.ttl);
  const entry = $derived(options.entry);
  const kind = $derived(entry?.subjectKind);
  const subjectId = $derived(entry?.subjectId ?? "");
  const circleId = $derived(entry?.circle?.id);

  const call = useZeroQuery(
    () => (kind === "call" ? queries.calls.byId({ callId: subjectId }) : undefined),
    () => ({ ttl }),
  );
  const promise = useZeroQuery(
    () =>
      entry && isOwnPromiseItem(entry) ? queries.dmExtras.promise({ id: subjectId }) : undefined,
    () => ({ ttl }),
  );
  const circle = useZeroQuery(
    () => (kind === "circle" ? queries.circles.byId({ circleId: subjectId }) : undefined),
    () => ({ ttl }),
  );
  const move = useZeroQuery(
    () => (kind === "moveRequest" ? queries.dmExtras.moveRequest({ id: subjectId }) : undefined),
    () => ({ ttl }),
  );

  const origin = $derived.by(() => {
    if (entry === undefined) return null;
    if (kind === "call") {
      return callSourceOrigin({ entry, call: call.current, viewerId: auth.memberId });
    }
    const row = promise.current?.id === subjectId ? promise.current : undefined;

    return row === undefined ? null : activityPromiseOf(row, auth.memberId).origin;
  });
  const circleSlug = $derived(
    kind === "circle" ? (circle.current?.slug ?? entry?.circle?.slug) : undefined,
  );
  const moveRequest = $derived(move.current?.id === subjectId ? move.current : undefined);
  const movePartner = $derived(
    moveRequest?.requesterMemberId === auth.memberId
      ? moveRequest.partnerMemberId
      : moveRequest?.requesterMemberId,
  );
  const appTeamId = $derived(kind === "appStream" ? circleId : undefined);
  const streamKey = $derived(entry?.streamKey ?? null);

  useActivitySourcePrefetch(() => ({ origin, ttl }));

  usePrefetch(() => ({
    queries: circleSlug ? getCircleMembersCountQuery({ circleSlug }) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: kind === "circle" ? circleRecentQuery(subjectId) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: kind === "circle" ? circleDecidedQuery(subjectId) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      movePartner && moveRequest && moveRequest.messageIds.length > 0
        ? queries.people.messagesByIds({
            personId: movePartner,
            messageIds: [...moveRequest.messageIds],
          })
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: kind === "integration" ? queries.integrations.workspaceIntegrations({}) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      kind === "modelAccount" && entry?.target !== "shared"
        ? queries.modelPool.workspaceAccounts()
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      kind === "modelAccount" && entry?.target === "shared"
        ? queries.modelPool.shares()
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: appTeamId ? queries.appStreams.forCircle({ teamId: appTeamId }) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries: appTeamId ? appStreamLatestQuery(appTeamId, subjectId) : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      appTeamId && streamKey !== null
        ? queries.appStreams.logEntry({ teamId: appTeamId, key: streamKey })
        : undefined,
    ttl,
  }));
  usePrefetch(() => ({
    queries:
      entry === undefined || entry.refiledPostId === null
        ? undefined
        : queries.circleChat.relatedCard({ postId: entry.refiledPostId }),
    ttl,
  }));

  $effect(() => {
    if (kind !== "appPublishRequest") return;

    void queryClient.prefetchQuery(publishRequestQueryOptions(auth.orgId, subjectId));
  });
};
