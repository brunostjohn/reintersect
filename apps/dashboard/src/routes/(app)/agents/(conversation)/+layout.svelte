<script lang="ts">
  import type { LayoutProps } from "./$types";
  import { afterNavigate } from "$app/navigation";
  import { page } from "$app/state";
  import { Conversation } from "$lib/components/agents";
  import DiffsPrefetch from "$lib/prefetches/DiffsPrefetch.svelte";

  const { children }: LayoutProps = $props();

  const id = $derived(page.params.id);

  let resetToken = $state(0);
  let arrived = $state(false);

  afterNavigate((navigation) => {
    if (!arrived) {
      arrived = true;
      return;
    }

    if (navigation.to?.params?.id === undefined && navigation.from?.params?.id === undefined) {
      resetToken += 1;
    }
  });
</script>

<Conversation {id} {resetToken} />

<DiffsPrefetch />

{@render children()}
