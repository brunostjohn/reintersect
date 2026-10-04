<script lang="ts">
  import type { ViewerLink } from "@reintersect/connect-svelte/types";
  import type { ConversionMethod } from "$lib/components/connect/viewer/types";
  import type { PageProps } from "./$types";
  import ViewerInvalid from "@reintersect/connect-svelte/components/ViewerInvalid";
  import { viewerQueryFailure } from "@reintersect/connect-svelte/failure";
  import { viewerCircleQuery } from "@reintersect/connect-svelte/queries";
  import { m } from "@reintersect/copy/messages";
  import { connectViewUrl } from "@reintersect/effect/schema/permalinkUrls";
  import { createMutation, createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { analytics } from "$lib/analytics";
  import ConversionStart from "$lib/components/connect/viewer/ConversionStart.svelte";
  import { viewerStartFailure } from "$lib/components/connect/viewer/conversionFailure";
  import { continueConversion } from "$lib/components/connect/viewer/conversionStart";
  import { API_URL, SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  const link = $derived({ connectionId: data.connectionId, key: data.key });
  const viewerHref = $derived(connectViewUrl({ shareUrl: SHARE_URL, ...link }));

  const circleQuery = createQuery(() => viewerCircleQuery({ backendUrl: API_URL, fetch, ...link }));

  interface ConversionRequest {
    readonly target: ViewerLink;
    readonly method: ConversionMethod;
  }

  const start = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["connect-view", "start"],
      mutationFn: ({ target }: ConversionRequest) =>
        Effect.gen(function* () {
          const client = yield* APIClient;

          return yield* client.ConnectView.start({ path: target });
        }),
      onSuccess: ({ inviteToken }, { target, method }) => {
        analytics.capture("connect_conversion_started", {
          target_connection_id: target.connectionId,
        });

        return continueConversion({ inviteToken, method });
      },
    }),
  );

  const startFailure = $derived(start.isError ? viewerStartFailure(start.error) : undefined);
  const invalid = $derived(
    (circleQuery.isError && viewerQueryFailure(circleQuery.error) === "invalid") ||
      startFailure === "invalid",
  );

  useTitle((titleStore) => {
    titleStore.title = circleQuery.data
      ? m.connect_viewer_start_title({ workspace: circleQuery.data.hostWorkspaceName })
      : null;
  });
</script>

{#if invalid}
  <ViewerInvalid />
{:else}
  <ConversionStart
    circle={circleQuery.data}
    failed={circleQuery.isError}
    pending={start.isPending || start.isSuccess}
    failure={startFailure}
    backHref={viewerHref}
    onRetry={() => void circleQuery.refetch()}
    onStart={(method) => start.mutate({ target: link, method })}
  />
{/if}
