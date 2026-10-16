<script lang="ts">
  import type { AppPublishProposal, PublishRequestView } from "./types";
  import { createQuery } from "@tanstack/svelte-query";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { eq } from "$lib/effect";
  import AppPublishRequestCard from "./AppPublishRequestCard.svelte";
  import { accessChangesLine, publishReviewHref } from "./appBuilderParts";
  import { loadPublishRequest, publishRequestQueryKey } from "./publishRequests";

  const PENDING_REFRESH_MS = 30_000;

  interface Props {
    proposal: AppPublishProposal;
    iconAssetId: string | null;
  }

  const { proposal, iconAssetId }: Props = $props();

  const auth = useAuthContext();

  const query = createQuery(() =>
    eq.queryOptions({
      queryKey: publishRequestQueryKey(auth.orgId, proposal.requestId),
      queryFn: () => loadPublishRequest(proposal.requestId),
      retry: false,
      refetchInterval: ({ state }) =>
        state.data?._tag === "ready" && state.data.request.status === "pending"
          ? PENDING_REFRESH_MS
          : false,
    }),
  );

  const view = $derived.by((): PublishRequestView => {
    if (query.data) return query.data;
    if (query.isError) return { _tag: "failed" };

    return { _tag: "loading" };
  });
  const app = $derived({
    appId: proposal.appId,
    name: proposal.appName,
    iconAssetId: (view._tag === "ready" ? view.request.iconAssetId : null) ?? iconAssetId,
  });
</script>

<AppPublishRequestCard
  {app}
  versionNumber={proposal.versionNumber}
  accessLine={accessChangesLine(proposal)}
  {view}
  reviewHref={publishReviewHref(proposal.requestId)}
  onRetry={() => void query.refetch()}
/>
