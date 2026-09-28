<script lang="ts">
  import Blocks from "@lucide/svelte/icons/blocks";
  import { cn, FacehashAvatar, ReintersectMarkAvatar } from "@reintersect/ui";

  interface Props {
    id: string;
    name?: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
    isApp?: boolean;
    isAgent?: boolean;
    class?: string;
  }

  const {
    id,
    name,
    imageUrl,
    srcset,
    sizes,
    isApp = false,
    isAgent = false,
    class: className,
  }: Props = $props();

  let failedImageUrl = $state<string | null>(null);
  const appImageUrl = $derived(imageUrl && imageUrl !== failedImageUrl ? imageUrl : null);

  const appSurfaceClass = $derived(
    appImageUrl ? "bg-card ring-1 ring-black/10 dark:ring-white/15" : "bg-muted",
  );
</script>

{#if isAgent}
  <ReintersectMarkAvatar class={className} />
{:else if isApp}
  <span
    class={cn(
      "flex items-center justify-center overflow-hidden rounded-full",
      appSurfaceClass,
      className,
    )}
  >
    {#if appImageUrl}
      <img
        src={appImageUrl}
        alt=""
        class="size-full rounded-full object-cover"
        onerror={() => (failedImageUrl = appImageUrl)}
      >
    {:else}
      <Blocks class="size-1/2 text-muted-foreground" aria-hidden="true" />
    {/if}
  </span>
{:else}
  <FacehashAvatar
    loading={!name}
    {id}
    name={name ?? ""}
    imageUrl={imageUrl ?? undefined}
    {srcset}
    {sizes}
    class={className}
  />
{/if}
