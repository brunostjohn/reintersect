<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    ExternalReferenceNode,
    ReferenceBlockNode,
    resolveSharedCall,
    useExternalReferenceAdapter,
  } from "@reintersect/tiptap-svelte";
  import { createQuery } from "@tanstack/svelte-query";
  import { UNPERSISTED_QUERY_META } from "$lib/queryPersistence";

  interface Props {
    href: string;
    label: string | undefined;
    standalone: boolean;
    fallback: Snippet;
  }

  const { href, label, standalone, fallback }: Props = $props();

  const SHARE_LOOKUP_STALE_MS = 300_000;

  const adapter = useExternalReferenceAdapter();

  const lookup = createQuery(() => ({
    queryKey: ["agentSharedCallLink", adapter?.scopeKey("reintersect"), href],
    queryFn: () => resolveSharedCall(adapter, href).then((resolved) => resolved ?? null),
    enabled: adapter?.resolveCallShare !== undefined,
    staleTime: SHARE_LOOKUP_STALE_MS,
    meta: UNPERSISTED_QUERY_META,
    refetchOnWindowFocus: false,
    retry: false,
  }));

  const attrs = $derived(lookup.data?.attrs);
</script>

{#if attrs && standalone}
  <span class="my-2 block">
    <ReferenceBlockNode {...attrs} />
  </span>
{:else if attrs}
  <ExternalReferenceNode {...attrs} {label} />
{:else}
  {@render fallback()}
{/if}
