<script module lang="ts">
  const MEDIA_ROWS = [
    ["flex-[1.5]", "flex-1", "flex-[1.3]", "flex-[0.8]"],
    ["flex-1", "flex-[1.7]", "flex-1"],
    ["flex-[0.8]", "flex-[1.2]", "flex-1", "flex-[1.4]"],
  ] as const;

  const STRIP = ["w-36", "w-24", "w-32", "w-28"] as const;

  const FILE_ROWS = 4;

  const NAME_WIDTHS = ["w-48", "w-36", "w-56", "w-40"] as const;

  const LINK_ROWS = 6;

  const WHY_WIDTHS = ["w-72", null, "w-60", "w-80", null, "w-64"] as const;
</script>

<script lang="ts">
  import type { FilesType } from "./filesModel";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    type: FilesType;
  }

  const { type }: Props = $props();
</script>

{#snippet heading(width: string)}
  <div class="flex h-9 items-center">
    <Skeleton class={cn("h-3", width)} />
  </div>
{/snippet}

<div
  role="status"
  aria-busy="true"
  aria-label={type === "links"
    ? m.circle_chat_views_files_links_loading()
    : m.circle_chat_views_files_loading()}
  class="overflow-hidden"
  data-files-skeleton={type}
>
  {#if type === "links"}
    {@render heading("w-12")}
    <div class="-mx-2 flex flex-col">
      {#each Array.from({ length: LINK_ROWS }, (_, index) => index) as index (index)}
        {@const why = WHY_WIDTHS[index % WHY_WIDTHS.length]}
        <div class="flex items-center gap-3 px-2 py-2" data-link-skeleton-row="">
          <Skeleton class="mx-0.5 size-4 shrink-0 rounded-[3px]" />
          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <div class="flex h-5 items-center gap-2">
              <Skeleton class={cn("h-3.5", NAME_WIDTHS[index % NAME_WIDTHS.length])} />
              <Skeleton class="h-3 w-16" />
            </div>
            {#if why !== null}
              <Skeleton class={cn("h-3 max-w-full", why)} />
            {/if}
          </div>
          <Skeleton class="hidden h-3 w-24 shrink-0 md:block" />
          <Skeleton class="size-7 shrink-0 rounded-full" />
        </div>
      {/each}
    </div>
  {:else if type === "media"}
    {@render heading("w-12")}
    <div class="flex flex-col gap-1">
      {#each MEDIA_ROWS as row, rowIndex (rowIndex)}
        <div class="flex h-[120px] gap-1 md:h-[184px]">
          {#each row as grow, index (index)}
            <Skeleton class={cn("h-full min-w-0 rounded-md", grow)} />
          {/each}
        </div>
      {/each}
    </div>
  {:else}
    {@render heading("w-12")}
    {#if type === "all"}
      <div class="flex h-[88px] gap-1 md:h-28">
        {#each STRIP as width (width)}
          <Skeleton class={cn("h-full shrink-0 rounded-md", width)} />
        {/each}
      </div>
    {/if}
    <div class="-mx-2 flex flex-col">
      {#each Array.from({ length: FILE_ROWS }, (_, index) => index) as index (index)}
        <div class="flex items-center gap-3 px-2 py-2">
          <Skeleton class="size-10 shrink-0 rounded-md" />
          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton class={cn("h-3.5", NAME_WIDTHS[index % NAME_WIDTHS.length])} />
            <Skeleton class="h-3 w-52" />
          </div>
          <Skeleton class="size-8 shrink-0 rounded-md" />
        </div>
      {/each}
    </div>
  {/if}
</div>
