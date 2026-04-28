<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { Avatar, cn, Skeleton } from "@reintersect/ui";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  interface Props {
    src?: string | null;
    name?: string;
    orgId: string;
    class?: string;
    imageClass?: string;
    fallbackClass?: string;
  }

  const { src, name, orgId, class: className, imageClass, fallbackClass }: Props = $props();

  const hash = $derived(stringHash(orgId));
  const bgColor = $derived(getColor(DEFAULT_COLORS, hash % DEFAULT_COLORS.length));
  const initials = $derived(name?.slice(0, 2).toUpperCase() ?? "");

  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  const showFallback = $derived(!src || imageLoadingStatus === "error");
  const showRing = $derived(imageLoadingStatus === "loaded" || showFallback);
</script>

<Avatar.Root
  class={cn("rounded-md", showRing && "ring-1 ring-black/10 dark:ring-white/15", className)}
  onLoadingStatusChange={(status) => {
    imageLoadingStatus = status;
  }}
>
  <Avatar.Image {src} alt={name} class={imageClass} />
  <Avatar.Fallback class={cn("rounded-md bg-transparent", fallbackClass)}>
    <StaggeredShow delay={100}>
      {#if showFallback}
        <span
          class="flex size-full items-center justify-center rounded-md font-medium text-white"
          style="background-color: {bgColor}"
        >
          {initials}
        </span>
      {:else}
        <Skeleton class="size-full rounded-md" />
      {/if}
    </StaggeredShow>
  </Avatar.Fallback>
</Avatar.Root>
