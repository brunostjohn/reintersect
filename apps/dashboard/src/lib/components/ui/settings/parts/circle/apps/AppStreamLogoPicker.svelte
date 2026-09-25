<script module lang="ts">
  export const appStreamLogosQueryKey = (search: string) => ["appStreamLogos", search] as const;
</script>

<script lang="ts">
  import Blocks from "@lucide/svelte/icons/blocks";
  import Search from "@lucide/svelte/icons/search";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, Popover } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { Debounced } from "runed";
  import { ConnectionsRPCClient, eq } from "$lib/effect";
  import AppStreamLogoGrid from "./AppStreamLogoGrid.svelte";

  interface Props {
    selectedSlug?: string;
    disabled?: boolean;
    open?: boolean;
    class?: string;
    onselect: (slug: string) => void;
  }

  let {
    selectedSlug,
    disabled = false,
    open = $bindable(false),
    class: className,
    onselect,
  }: Props = $props();

  let search = $state("");

  const debouncedSearch = new Debounced(() => search.trim(), 250);
  const logosQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: appStreamLogosQueryKey(debouncedSearch.current),
      enabled: open,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* ConnectionsRPCClient;

        return yield* client.ListAvailableToolkits({
          search: debouncedSearch.current || undefined,
        });
      }),
    }),
  );
  const status = $derived.by(() => {
    if (logosQuery.isError) return "error";
    if (logosQuery.data === undefined) return "loading";

    return "ready";
  });
</script>

<Popover.Root bind:open>
  <Popover.Trigger {disabled}>
    {#snippet child({ props })}
      <Button {...props} type="button" variant="outline" size="sm" class={className}>
        <Blocks />
        {m.settings_circle_apps_logos_pick()}
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="start" sideOffset={6} class="w-[17rem] p-2">
    <div class="relative mb-2">
      <Search
        class="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        bind:value={search}
        placeholder={m.settings_circle_apps_logos_search_placeholder()}
        aria-label={m.settings_circle_apps_logos_search_label()}
        class="h-9 pl-8 md:text-[13px]"
      />
    </div>
    <div class="max-h-64 overflow-y-auto">
      <AppStreamLogoGrid
        {status}
        toolkits={logosQuery.data?.items ?? []}
        search={debouncedSearch.current}
        {selectedSlug}
        onselect={(toolkit) => {
          onselect(toolkit.slug);
          open = false;
        }}
      />
    </div>
  </Popover.Content>
</Popover.Root>
