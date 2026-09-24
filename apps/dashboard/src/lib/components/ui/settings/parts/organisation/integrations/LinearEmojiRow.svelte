<script lang="ts">
  import type { LinearEmojiStatus } from "./useLinearEmoji.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import {
    REINTERSECT_EMOJI_IMAGE_PATH,
    REINTERSECT_EMOJI_SHORTCODE,
  } from "@reintersect/effect/schema";
  import { Button, Skeleton } from "@reintersect/ui";

  const ACTION_CLASS = "ml-auto h-8 shrink-0 rounded-full px-3 text-[13px]";
  const DESCRIPTION = `Reintersect puts ${REINTERSECT_EMOJI_SHORTCODE} in front of the context heading it writes on Linear issues.`;
  const CHECK_FAILED_LINE = "Couldn't check your Linear workspace just now.";

  interface Props {
    status: LinearEmojiStatus;
    provisionedBefore: boolean;
    provisioning: boolean;
    onprovision: () => void;
  }

  const { status, provisionedBefore, provisioning, onprovision }: Props = $props();

  const actionLabel = $derived(
    provisionedBefore ? "Add it again" : `Add ${REINTERSECT_EMOJI_SHORTCODE} emoji`,
  );
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
  <div class="min-w-0 flex-1 basis-56">
    <p class="text-[13px] font-medium leading-tight">Custom emoji</p>
    <p class="mt-px text-[11px] leading-snug text-muted-foreground">{DESCRIPTION}</p>
    {#if status === "failed"}
      <p class="mt-px text-[11px] leading-snug text-destructive">{CHECK_FAILED_LINE}</p>
    {/if}
  </div>

  {#if status === "loading"}
    <Skeleton class="ml-auto h-8 w-36 shrink-0 rounded-full" />
  {:else if status === "present"}
    <p
      class="ml-auto flex shrink-0 items-center gap-1.5 text-[13px] tabular-nums text-muted-foreground"
    >
      <img src={REINTERSECT_EMOJI_IMAGE_PATH} alt="" class="size-4 object-contain">
      {REINTERSECT_EMOJI_SHORTCODE}
    </p>
  {:else}
    <Button
      variant="outline"
      size="sm"
      class={ACTION_CLASS}
      disabled={provisioning}
      onclick={onprovision}
    >
      {#if provisioning}
        <LoaderCircle class="size-3.5 animate-spin" />
        Adding
      {:else}
        {actionLabel}
      {/if}
    </Button>
  {/if}
</div>
