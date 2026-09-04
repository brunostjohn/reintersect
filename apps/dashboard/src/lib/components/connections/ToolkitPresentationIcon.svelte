<script lang="ts">
  import SearchIcon from "@lucide/svelte/icons/search";
  import { cn } from "@reintersect/ui";
  import { presentToolkit } from "./providerPresentation";
  import ToolkitLogo from "./ToolkitLogo.svelte";

  interface Props {
    slug: string;
    name?: string;
    size?: "sm" | "md" | "lg";
    class?: string;
  }

  const ICON_SIZE_CLASSES = { sm: "size-3", md: "size-3.5", lg: "size-[18px]" } as const;
  const SIZE_CLASSES = {
    sm: "size-4 rounded-sm",
    md: "size-6 rounded-md",
    lg: "size-8 rounded-lg",
  } as const;

  const { slug, name = slug, size = "md", class: className }: Props = $props();

  const presentation = $derived(presentToolkit({ slug, name }));
  const sizeClass = $derived(SIZE_CLASSES[size]);
</script>

{#if presentation.kind === "webSearch"}
  <span
    aria-hidden="true"
    class={cn(
      "bg-card ring-black/10 dark:ring-white/15 relative grid shrink-0 place-items-center ring-1",
      sizeClass,
      className,
    )}
  >
    <SearchIcon class={ICON_SIZE_CLASSES[size]} />
  </span>
{:else}
  <ToolkitLogo {slug} {size} class={className} />
{/if}
