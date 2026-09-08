<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLAnchorAttributes } from "svelte/elements";
  import { resolve } from "$app/paths";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import NewConversationPrefetches from "./NewConversationPrefetches.svelte";

  interface Props extends Omit<HTMLAnchorAttributes, "href" | "children"> {
    children: Snippet;
  }

  const { children, ...props }: Props = $props();

  const intent = usePrefetchIntent();
</script>

{#if intent.active}
  <NewConversationPrefetches />
{/if}

<a
  {...props}
  href={resolve("/agents")}
  data-sveltekit-preload-code="viewport"
  {@attach intent.attach}
>
  {@render children()}
</a>
