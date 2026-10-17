<script lang="ts">
  import type { AppAvatar } from "$lib/identity/actorIdentity";
  import WebhookIcon from "@lucide/svelte/icons/webhook";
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
</script>

<span
  aria-hidden="true"
  class={cn(
    "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-card ring-1 ring-black/10 dark:ring-white/15",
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
    <WebhookIcon class="text-muted-foreground size-[55%]" />
  {/if}
</span>
