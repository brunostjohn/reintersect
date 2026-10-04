<script lang="ts">
  import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
  import Blocks from "@lucide/svelte/icons/blocks";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import ReintersectMarkAvatar from "@reintersect/ui/components/ReintersectMarkAvatar";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    id: string;
    name?: string;
    imageUrl?: string | null;
    srcset?: string;
    sizes?: string;
    kind?: ActorIdentityKind;
    class?: string;
  }

  const { id, name, imageUrl, srcset, sizes, kind = "member", class: className }: Props = $props();

  let failedImageUrl = $state<string | null>(null);
  const plainImageUrl = $derived(imageUrl && imageUrl !== failedImageUrl ? imageUrl : null);

  const appSurfaceClass = $derived(
    plainImageUrl ? "bg-card ring-1 ring-black/10 dark:ring-white/15" : "bg-muted",
  );

  const initials = $derived(
    name
      ?.split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join(""),
  );
</script>

{#if kind === "agent"}
  <ReintersectMarkAvatar class={className} />
{:else if kind === "app"}
  <span
    class={cn(
      "flex items-center justify-center overflow-hidden rounded-full",
      appSurfaceClass,
      className,
    )}
  >
    {#if plainImageUrl}
      <img
        src={plainImageUrl}
        alt=""
        class="size-full rounded-full object-cover"
        onerror={() => (failedImageUrl = plainImageUrl)}
      >
    {:else}
      <Blocks class="size-1/2 text-muted-foreground" aria-hidden="true" />
    {/if}
  </span>
{:else if kind === "external"}
  <span
    aria-hidden="true"
    class={cn(
      "flex items-center justify-center overflow-hidden rounded-full bg-muted ring-1 ring-black/10 [container-type:inline-size] dark:ring-white/15",
      className,
    )}
  >
    {#if plainImageUrl}
      <img
        src={plainImageUrl}
        alt=""
        {sizes}
        class="size-full rounded-full object-cover"
        onerror={() => (failedImageUrl = plainImageUrl)}
      >
    {:else}
      <span class="text-[length:40cqi] font-medium leading-none text-muted-foreground">
        {initials}
      </span>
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
