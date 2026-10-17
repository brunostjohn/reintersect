<script module lang="ts">
  import type { AlbumShape } from "./trayLayout";

  const GRID_CLASS: Record<Exclude<AlbumShape, "single">, string> = {
    pair: "grid-cols-2 aspect-[2/1]",
    trio: "grid-cols-2 grid-rows-2 aspect-[3/2]",
    quad: "grid-cols-2 grid-rows-2 aspect-[3/2]",
  };
</script>

<script lang="ts">
  import type { MessageAttachmentView } from "$lib/components/agents/model";
  import { cn } from "@reintersect/ui/utils";
  import ChatAlbumTile from "./ChatAlbumTile.svelte";
  import { albumLayout, singleAspect, singleWidth } from "./trayLayout";

  interface Props {
    views: ReadonlyArray<MessageAttachmentView>;
    class?: string;
  }

  const { views, class: className }: Props = $props();

  const layout = $derived(albumLayout(views.length));
  const shown = $derived(views.slice(0, layout.visible));
  const hidden = $derived(views.slice(layout.visible));
  const [first] = $derived(views);
</script>

{#if layout.shape === "single" && first}
  <div
    class={cn(
      "isolate overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding",
      className,
    )}
    style:aspect-ratio={singleAspect(first)}
    style:width={singleWidth(first)}
    data-album={layout.shape}
  >
    <ChatAlbumTile view={first} class="size-full" />
  </div>
{:else if layout.shape !== "single"}
  <div
    class={cn(
      "isolate grid w-full gap-0.5 overflow-hidden rounded-xl border border-border/70 bg-border/70 bg-clip-padding",
      GRID_CLASS[layout.shape],
      className,
    )}
    data-album={layout.shape}
  >
    {#each shown as view, index (view.fileUploadId)}
      <ChatAlbumTile
        {view}
        overflow={index === layout.visible - 1 ? layout.overflow : 0}
        class={cn("size-full min-h-0", layout.shape === "trio" && index === 0 && "row-span-2")}
      />
    {/each}
  </div>

  {#if hidden.length > 0}
    <div hidden>
      {#each hidden as view (view.fileUploadId)}
        <ChatAlbumTile {view} />
      {/each}
    </div>
  {/if}
{/if}
