<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import BlocksIcon from "@lucide/svelte/icons/blocks";
  import { cn } from "@reintersect/ui/utils";
  import ToolkitLogo from "$lib/components/connections/ToolkitLogo.svelte";

  interface Props {
    avatar: AppAvatar;
    class?: string;
  }

  const { avatar, class: className }: Props = $props();

  let failedUrl = $state<string | undefined>();

  const imageUrl = $derived(
    avatar.kind === "image" && avatar.url !== failedUrl ? avatar.url : undefined,
  );

  const showsGlyph = $derived(avatar.kind !== "toolkit" && imageUrl === undefined);

  const surfaceClass = $derived(
    showsGlyph ? "bg-muted" : "bg-card ring-1 ring-black/10 dark:ring-white/15",
  );
</script>

<span
  aria-hidden="true"
  class={cn(
    "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full",
    surfaceClass,
    className,
  )}
>
  {#if avatar.kind === "toolkit"}
    <ToolkitLogo
      slug={avatar.slug}
      size="lg"
      class="size-full rounded-full bg-transparent ring-0 dark:ring-0"
    />
  {:else if imageUrl !== undefined}
    <img
      src={imageUrl}
      alt=""
      decoding="async"
      class="size-full rounded-full object-cover"
      onerror={() => {
        failedUrl = imageUrl;
      }}
    >
  {:else}
    <BlocksIcon class="text-muted-foreground size-1/2" />
  {/if}
</span>
