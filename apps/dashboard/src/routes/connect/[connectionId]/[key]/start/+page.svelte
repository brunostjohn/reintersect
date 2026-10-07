<script lang="ts">
  import type { ConversionMethod, ViewerStartFailure } from "$lib/components/connect/viewer/types";
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { connectViewUrl } from "@reintersect/effect/schema/permalinkUrls";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect, Match, Option } from "effect";
  import { inviteInvalidReason } from "$lib/components/connect/join/joinErrors";
  import ConversionStart from "$lib/components/connect/viewer/ConversionStart.svelte";
  import { continueConversion } from "$lib/components/connect/viewer/conversionStart";
  import { SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useTitle } from "$lib/hooks";

  const { data }: PageProps = $props();

  let started = $state(false);

  const link = $derived({ connectionId: data.connectionId, key: data.key });
  const viewerHref = $derived(connectViewUrl({ shareUrl: SHARE_URL, ...link }));

  const inviteQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["connectInvite", data.inviteToken],
      enabled: data.inviteToken !== null,
      retry: false,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        const token = yield* Option.fromNullable(data.inviteToken);

        return yield* client.ConnectInvite.getConnectInvite({ path: { token } });
      }),
    }),
  );

  const openInvite = $derived(inviteQuery.data?._tag === "open" ? inviteQuery.data : undefined);
  const failure = $derived.by((): ViewerStartFailure | undefined => {
    if (data.startFailure !== null) return data.startFailure;
    if (data.inviteToken === null) return "failed";
    if (Option.isSome(inviteInvalidReason(inviteQuery.error))) return "failed";

    return inviteQuery.data?._tag === "closed"
      ? Match.value(inviteQuery.data.reason).pipe(
          Match.when("revoked", (): ViewerStartFailure => "ended"),
          Match.orElse((): ViewerStartFailure => "failed"),
        )
      : undefined;
  });

  const start = (method: ConversionMethod) => {
    const { inviteToken } = data;

    if (inviteToken === null) return;

    started = true;
    void continueConversion({ inviteToken, method });
  };

  useTitle((titleStore) => {
    titleStore.title = openInvite
      ? m.connect_viewer_start_title({ workspace: openInvite.hostWorkspaceName })
      : null;
  });
</script>

<ConversionStart
  invite={openInvite}
  failed={inviteQuery.isError}
  pending={started}
  {failure}
  backHref={viewerHref}
  retryHref={viewerHref}
  onRetry={() => void inviteQuery.refetch()}
  onStart={start}
/>
