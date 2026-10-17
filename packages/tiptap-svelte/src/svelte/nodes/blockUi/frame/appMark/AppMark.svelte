<script module lang="ts">
  export type AppMarkSize = "inline" | "chip" | "label" | "row";

  const SIZE_CLASS: { readonly [Size in AppMarkSize]: string } = {
    inline: "size-[1.1em] rounded-[3px] align-[-0.2em]",
    chip: "size-3.5 rounded-[3px]",
    label: "size-4 rounded-[4px]",
    row: "size-6 rounded-md",
  };

  const SIZES: { readonly [Size in AppMarkSize]: string } = {
    inline: "1.1em",
    chip: "14px",
    label: "16px",
    row: "24px",
  };
</script>

<script lang="ts">
  import Blocks from "@lucide/svelte/icons/blocks";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    src: string | null | undefined;
    srcset?: string;
    size: AppMarkSize;
    label?: string;
    class?: string;
  }

  const { src, srcset, size, label, class: className }: Props = $props();

  let failedSrc = $state<string>();
  let droppedSrcsetFor = $state<string>();

  const shown = $derived(src && failedSrc !== src ? src : undefined);
  const appliedSrcset = $derived(shown && droppedSrcsetFor !== shown ? srcset : undefined);
</script>

{#if shown}
  <img
    src={shown}
    srcset={appliedSrcset}
    sizes={appliedSrcset ? SIZES[size] : undefined}
    alt={label ?? ""}
    loading="lazy"
    decoding="async"
    class={cn("inline-block shrink-0 object-cover", SIZE_CLASS[size], className)}
    data-app-mark="icon"
    onerror={() => {
      if (appliedSrcset) {
        droppedSrcsetFor = shown;
        return;
      }

      failedSrc = shown;
    }}
  >
{:else}
  <span
    class={cn(
      size === "inline" ? "inline-block overflow-hidden" : "flex",
      "shrink-0 bg-muted text-muted-foreground",
      SIZE_CLASS[size],
      className,
    )}
    aria-hidden="true"
    data-app-mark="fallback"
  >
    <span class="flex size-full items-center justify-center">
      <Blocks class="size-[70%]" />
    </span>
  </span>
  {#if label}
    <span class="sr-only">{label}</span>
  {/if}
{/if}
