<script lang="ts">
  import { TanstackQueryDevtoolsPanel } from "@tanstack/query-devtools";
  import { onlineManager, useQueryClient } from "@tanstack/svelte-query";

  const queryClient = useQueryClient();

  const devtools = $state(
    new TanstackQueryDevtoolsPanel({
      client: queryClient,
      queryFlavor: "Svelte Query",
      version: "5",
      onlineManager,
      buttonPosition: "bottom-left",
      position: "bottom",
      initialIsOpen: true,
      hideDisabledQueries: true,
      theme: "dark",
    }),
  );

  let ref = $state<HTMLDivElement | null>(null);

  $effect(() => {
    devtools.setClient(queryClient);
  });

  $effect(() => {
    if (!ref) return;

    devtools.mount(ref);

    return () => {
      devtools.unmount();
    };
  });
</script>

<div bind:this={ref} class="tsqd-parent-container h-[500px] max-h-full"></div>
