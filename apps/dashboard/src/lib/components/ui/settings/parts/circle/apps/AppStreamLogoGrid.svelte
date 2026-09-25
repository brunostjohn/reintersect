<script lang="ts">
  import type { ToolkitSummary } from "@reintersect/backend/schema";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import ToolkitLogo from "$lib/components/connections/ToolkitLogo.svelte";

  type LogoGridStatus = "loading" | "error" | "ready";

  interface Props {
    status: LogoGridStatus;
    toolkits: ReadonlyArray<ToolkitSummary>;
    search: string;
    selectedSlug?: string;
    onselect: (toolkit: ToolkitSummary) => void;
  }

  const { status, toolkits, search, selectedSlug, onselect }: Props = $props();

  const SKELETON_TILES = Array.from({ length: 18 }, (_, index) => `tile-${index}`);
</script>

{#if status === "error"}
  <p class="px-2 py-6 text-center text-[13px] text-muted-foreground" role="alert">
    {m.settings_circle_apps_logos_load_failed()}
  </p>
{:else if status === "loading"}
  <div
    class="grid grid-cols-6 gap-1"
    role="status"
    aria-label={m.settings_circle_apps_logos_loading()}
    aria-busy="true"
  >
    {#each SKELETON_TILES as tile (tile)}
      <div class="flex size-10 items-center justify-center">
        <Skeleton class="size-8 rounded-lg" />
      </div>
    {/each}
  </div>
{:else if toolkits.length === 0}
  <p class="px-2 py-6 text-center text-[13px] text-muted-foreground">
    {m.settings_circle_apps_logos_no_match({ search })}
  </p>
{:else}
  <div class="grid grid-cols-6 gap-1">
    {#each toolkits as toolkit (toolkit.slug)}
      <button
        type="button"
        aria-label={toolkit.name}
        aria-pressed={toolkit.slug === selectedSlug}
        title={toolkit.name}
        class={cn(
          "flex size-10 items-center justify-center rounded-md outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
          toolkit.slug === selectedSlug && "bg-muted",
        )}
        onclick={() => onselect(toolkit)}
      >
        <ToolkitLogo slug={toolkit.slug} size="lg" />
      </button>
    {/each}
  </div>
{/if}
