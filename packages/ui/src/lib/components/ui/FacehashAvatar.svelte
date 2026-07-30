<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { Facehash } from "@reintersect/facehash";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";
  import { cn } from "#lib/utils.js";

  interface Props extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    id: string;
    name: string;
    imageUrl?: string | null;
    /** While true, the fallback shows a skeleton instead of the Facehash. */
    loading?: boolean;
    imageClass?: string;
    placeholderClass?: string;
  }

  let {
    id,
    name,
    imageUrl,
    loading = false,
    imageClass,
    placeholderClass,
    class: className,
    ...rest
  }: Props = $props();

  const initials = $derived(
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  );

  let imageLoadingStatus = $state<"loading" | "loaded" | "error">("loading");
  const showFacehash = $derived(!loading && (!imageUrl || imageLoadingStatus === "error"));
  const showRing = $derived(imageLoadingStatus === "loaded" || showFacehash);

  let fallbackVisible = $state(false);
  $effect(() => {
    const timeout = setTimeout(() => {
      fallbackVisible = true;
    }, 0);
    return () => clearTimeout(timeout);
  });
</script>

<Avatar.Root
  class={cn(className, showRing && "ring-1 ring-black/10 dark:ring-white/15")}
  onLoadingStatusChange={(status) => {
    imageLoadingStatus = status;
  }}
  {...rest}
>
  {#if imageUrl}
    <Avatar.Image src={imageUrl} alt={name} class={cn("object-cover", imageClass)} />
  {/if}
  <Avatar.Fallback class={cn("bg-transparent", placeholderClass)}>
    {#if fallbackVisible}
      {#if showFacehash}
        <Facehash {id} {initials} intensity3d="medium" interactive={false} size="100%" />
      {:else}
        <Skeleton class="size-full" />
      {/if}
    {/if}
  </Avatar.Fallback>
</Avatar.Root>
