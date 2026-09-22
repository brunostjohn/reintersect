<script lang="ts">
  import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
  import type { ExternalReferenceAdapter, ExternalReferenceProps } from "./types";
  import { createQuery } from "@tanstack/svelte-query";
  import ChipContent from "./ChipContent.svelte";
  import { referenceRefreshInterval, retryReference } from "./presentation";

  interface Props {
    attrs: ExternalReferenceProps;
    target: ExternalReferenceTarget;
    adapter: ExternalReferenceAdapter;
    open: boolean;
  }

  const { attrs, target, adapter, open }: Props = $props();

  const query = createQuery(() => ({
    ...adapter.queryOptions(target),
    enabled: (state) =>
      !open &&
      (!state.state.error ||
        retryReference(0, state.state.error) ||
        referenceRefreshInterval({
          details: state.state.data,
          error: state.state.error,
          interval: 60_000,
        }) !== false),
    retry: retryReference,
    retryDelay: 5000,
    refetchInterval: (state) =>
      !open &&
      referenceRefreshInterval({
        details: state.state.data,
        error: state.state.error,
        interval: 60_000,
      }),
    refetchIntervalInBackground: false,
  }));
  const inaccessible = $derived(
    query.error &&
      "_tag" in query.error &&
      [
        "ExternalReferenceDisconnected",
        "ExternalReferenceNotFound",
        "ExternalReferenceWorkspaceMismatch",
        "ExternalReferenceInvalidTarget",
      ].includes(String(query.error._tag)),
  );
</script>

<ChipContent {...attrs} details={inaccessible ? undefined : query.data} />
