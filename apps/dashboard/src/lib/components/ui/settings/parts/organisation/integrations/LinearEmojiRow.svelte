<script lang="ts">
  import type { LinearEmojiStatus } from "./useLinearEmoji.svelte";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    REINTERSECT_EMOJI_IMAGE_PATH,
    REINTERSECT_EMOJI_SHORTCODE,
  } from "@reintersect/effect/schema";
  import { Button, Skeleton } from "@reintersect/ui";

  const ACTION_CLASS = "ml-auto h-8 shrink-0 rounded-full px-3 text-[13px]";
  const DESCRIPTION = m.settings_workspace_linear_emoji_description({
    shortcode: REINTERSECT_EMOJI_SHORTCODE,
  });
  const CHECK_FAILED_LINE = m.settings_workspace_linear_emoji_check_failed();

  interface Props {
    status: LinearEmojiStatus;
    provisionedBefore: boolean;
    provisioning: boolean;
    onprovision: () => void;
  }

  const { status, provisionedBefore, provisioning, onprovision }: Props = $props();

  const actionLabel = $derived(
    provisionedBefore
      ? m.settings_workspace_linear_emoji_add_again()
      : m.settings_workspace_linear_emoji_add({ shortcode: REINTERSECT_EMOJI_SHORTCODE }),
  );
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
  <div class="min-w-0 flex-1 basis-56">
    <p class="text-[13px] font-medium leading-tight">
      {m.settings_workspace_linear_emoji_title()}
    </p>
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
        {m.settings_workspace_linear_emoji_adding()}
      {:else}
        {actionLabel}
      {/if}
    </Button>
  {/if}
</div>
