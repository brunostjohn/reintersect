<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { Avatar, cn, Skeleton } from "@reintersect/ui";
  import StaggeredShow from "$lib/components/StaggeredShow.svelte";

  interface Props {
    src?: string | null;
    srcset?: string;
    sizes?: string;
    name?: string;
    orgId: string;
    class?: string;
    imageClass?: string;
    fallbackClass?: string;
  }

  const {
    src,
    srcset,
    sizes,
    name,
    orgId,
    class: className,
    imageClass,
    fallbackClass,
  }: Props = $props();

  const hash = $derived(stringHash(orgId));
  const bgColor = $derived(getColor(DEFAULT_COLORS, hash % DEFAULT_COLORS.length));
  const initials = $derived(name?.slice(0, 2).toUpperCase() ?? "");

  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  let droppedSrcset = $state<string>();
  const appliedSrcset = $derived(droppedSrcset === srcset ? undefined : srcset);
  const probeSrc = $derived.by(() => {
    if (!src || appliedSrcset == null) return src;
    return appliedSrcset.split(",")[0]?.trim().split(/\s+/)[0] ?? src;
  });
  const showFallback = $derived(!src || imageLoadingStatus === "error");
  const showRing = $derived(imageLoadingStatus === "loaded" || showFallback);
</script>

<Avatar.Root
  class={cn("rounded-md", showRing && "ring-1 ring-black/10 dark:ring-white/15", className)}
  onLoadingStatusChange={(status) => {
    if (status === "error" && appliedSrcset != null) {
      droppedSrcset = srcset;
      return;
    }
    imageLoadingStatus = status;
  }}
>
  <Avatar.Image src={probeSrc} srcset={appliedSrcset} {sizes} alt={name} class={imageClass} />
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
