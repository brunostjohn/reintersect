<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "@reintersect/ui/utils";
  import { useListGrid } from "./BlockUiListGrid.svelte";
  import BlockUiTitleLink from "./BlockUiTitleLink.svelte";

  interface Props {
    leading?: Snippet;
    title: Snippet;
    description?: Snippet;
    trailing?: Snippet;
    href?: string;
    titleId: string;
    linkTitle?: string;
    dataType?: string;
  }

  const { leading, title, description, trailing, href, titleId, linkTitle, dataType }: Props =
    $props();

  const grid = useListGrid();
  const { kind } = grid;
</script>

{#if kind === "facts"}
  <div
    class={cn(
      "col-span-full grid grid-cols-subgrid gap-y-0.5",
      grid.density === "compact" ? "@[240px]/list:gap-y-0" : "@[320px]/list:gap-y-0",
    )}
    data-type={dataType}
  >
    <dt
      id={titleId}
      class={cn(
        "min-w-0",
        grid.density === "compact"
          ? "@[240px]/list:min-w-[var(--list-label-min)]"
          : "@[320px]/list:min-w-[var(--list-label-min)]",
      )}
    >
      {@render title()}
    </dt>
    <dd class="m-0 min-w-0">{@render description?.()}</dd>
  </div>
{:else if kind === "steps"}
  <li
    class="group/row relative col-span-full m-0 grid grid-cols-subgrid grid-rows-[auto_auto] p-0"
    data-type={dataType}
  >
    <span class="relative row-span-full me-3 flex w-[var(--list-glyph)] justify-center">
      <span class="flex h-5 items-center">{@render leading?.()}</span>
      <span
        class="absolute top-[calc(10px_+_var(--list-glyph)/2_+_var(--list-connector-gap))] bottom-[calc(var(--list-connector-gap)_-_var(--list-row-gap)_-_(20px_-_var(--list-glyph))/2)] left-1/2 w-px -translate-x-1/2 bg-[color:var(--thread-rule,hsl(var(--border)))] group-last/row:hidden"
        aria-hidden="true"
        data-step-connector
      ></span>
    </span>
    <div id={titleId} class="col-start-2 row-start-1 min-w-0">{@render title()}</div>
    {#if description}
      <div class="col-start-2 row-start-2 min-w-0">{@render description()}</div>
    {/if}
  </li>
{:else}
  <li
    class={cn(
      "group/row col-span-full m-0 grid grid-cols-subgrid grid-rows-[repeat(3,auto)] rounded-md px-2 py-1",
      href !== undefined && "transition-colors hover:bg-foreground/[0.04]",
    )}
    data-type={dataType}
  >
    {#if leading}
      <div
        class="row-span-full me-[var(--list-column-gap)] flex w-[var(--list-leading)] items-center justify-center self-center"
        data-block-slot="leading"
      >
        {@render leading()}
      </div>
    {/if}
    <div id={titleId} class="col-start-2 row-start-1 min-w-0">
      {#if href === undefined}
        {@render title()}
      {:else}
        <BlockUiTitleLink {href} text={linkTitle}>{@render title()}</BlockUiTitleLink>
      {/if}
    </div>
    {#if description}
      <div class="col-start-2 row-start-3 min-w-0 @[320px]/list:row-start-2">
        {@render description()}
      </div>
    {/if}
    {#if trailing}
      <div
        class="col-start-2 row-start-2 flex min-w-0 items-center gap-1.5 tabular-nums @[320px]/list:col-start-3 @[320px]/list:row-span-full @[320px]/list:ms-[var(--list-column-gap)] @[320px]/list:justify-end @[320px]/list:self-center"
        data-block-slot="trailing"
      >
        {@render trailing()}
      </div>
    {/if}
  </li>
{/if}
