<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import BlocksIcon from "@lucide/svelte/icons/blocks";
  import { cn } from "@reintersect/ui/utils";
  import { onDestroy } from "svelte";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import ToolkitLogo from "$lib/components/connections/ToolkitLogo.svelte";

  interface Props {
    avatar: AppAvatar;
    sizes?: string;
    class?: string;
  }

  const { avatar, sizes = "40px", class: className }: Props = $props();

  let destroyed = $state(false);
  let failedUrl = $state<string | undefined>();
  let droppedSrcsetUrl = $state<string | undefined>();
  let loadedSrcset = $state<{ url: string; value: string | undefined } | undefined>();

  onDestroy(() => {
    destroyed = true;
  });

  const imageUrl = $derived(
    avatar.kind === "image" && avatar.url !== failedUrl ? avatar.url : undefined,
  );
  const srcset = $derived(
    avatar.kind === "image"
      ? buildAvatarSrcset({ image: avatar.url, imageTransformedAt: avatar.imageTransformedAt })
      : undefined,
  );
  const appliedSrcset = $derived.by(() => {
    if (imageUrl === undefined || droppedSrcsetUrl === imageUrl) return undefined;
    if (loadedSrcset?.url === imageUrl) return loadedSrcset.value;

    return srcset;
  });
  const imageSrc = $derived(appliedSrcset?.trim().split(/\s+/)[0]?.replace(/,+$/, "") ?? imageUrl);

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
      src={imageSrc}
      srcset={appliedSrcset}
      {sizes}
      alt=""
      decoding="async"
      class="size-full rounded-full object-cover"
      onload={() => {
        if (destroyed || imageUrl === undefined) return;

        loadedSrcset = { url: imageUrl, value: appliedSrcset };
      }}
      onerror={() => {
        if (destroyed || imageUrl === undefined) return;
        if (appliedSrcset !== undefined) {
          droppedSrcsetUrl = imageUrl;
          return;
        }

        failedUrl = imageUrl;
      }}
    >
  {:else}
    <BlocksIcon class="text-muted-foreground size-1/2" />
  {/if}
</span>
