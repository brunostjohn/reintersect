<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { type QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import LivePoll from "./LivePoll.svelte";

  interface Props extends ComponentProps<typeof LivePoll> {
    client: QueryClient;
  }

  const { client, ...props }: Props = $props();

  // svelte-ignore state_referenced_locally -- the provider owns this client for its lifetime
  setQueryClientContext(client);
  let active = $state(true);
  export const setActive = (value: boolean) => {
    active = value;
  };
</script>

{#if active}
  <LivePoll {...props} />
{/if}
