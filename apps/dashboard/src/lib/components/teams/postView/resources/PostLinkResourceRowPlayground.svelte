<script lang="ts">
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { SvelteSet } from "svelte/reactivity";
  import PostLinkResourceRow from "./PostLinkResourceRow.svelte";

  interface Props {
    rows: readonly PostLinkRowData[];
    canManage?: boolean;
  }

  const { rows, canManage = false }: Props = $props();

  setIsPhoneContext();

  const unlinked = new SvelteSet<string>();

  const shown = $derived(rows.filter(({ id }) => !unlinked.has(id)));
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background text-foreground">
    <div class="@container mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
      <div class="flex flex-col gap-1.5">
        {#each shown as row (row.id)}
          <PostLinkResourceRow
            {row}
            {canManage}
            onopen={() => undefined}
            onunlink={({ id }) => unlinked.add(id)}
          />
        {/each}
      </div>
    </div>
  </main>
</Tooltip.Provider>
