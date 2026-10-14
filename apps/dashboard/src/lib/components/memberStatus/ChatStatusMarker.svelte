<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import Moon from "@lucide/svelte/icons/moon";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import { on } from "svelte/events";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import { usePresence } from "$lib/presence";
  import {
    describeCustomStatus,
    STATUS_TOOLTIP_DELAY_MS,
    toStatusView,
  } from "$lib/presence/memberStatus";

  interface Props {
    memberId: string | null | undefined;
    live: boolean;
    size?: "sm" | "xs";
    class?: string;
  }

  const { memberId, live, size = "sm", class: className }: Props = $props();

  const presence = usePresence();

  const status = $derived(memberId ? (presence?.statusOf(memberId) ?? null) : null);
  const view = $derived(status === null ? null : toStatusView(status));
  const statusDescription = $derived(view === null ? null : describeCustomStatus(view));
  const dnd = $derived(memberId ? presence?.presenceOf(memberId) === "dnd" : false);
  const dndDescription = $derived(
    dnd && memberId
      ? describeCustomStatus({
          text: m.member_status_presence_dnd(),
          until: presence?.overrideOf(memberId)?.until ?? null,
        })
      : null,
  );
  const emojiPx = $derived(size === "sm" ? 14 : 12);
  const rootClass = $derived(cn("inline-flex shrink-0 items-center gap-1", className));

  let armed = $state(false);

  const armOnHover: Attachment<HTMLElement> = (node) => {
    if (!live) return;

    return on(node, "pointerenter", () => {
      armed = true;
    });
  };
</script>

{#snippet marks()}
  {#if view}
    <span aria-hidden="true" class="flex shrink-0 items-center" data-chat-status-emoji="">
      <TextReactionGlyph emoji={view.emoji} sizePx={emojiPx} />
    </span>
    <span class="sr-only"
      >{m.member_status_sr_label({ status: statusDescription ?? view.emoji })}</span
    >
  {/if}
  {#if dnd}
    <Moon
      aria-hidden="true"
      data-chat-status-dnd=""
      class={cn("shrink-0 text-muted-foreground", size === "sm" ? "size-3.5" : "size-3")}
    />
    <span class="sr-only">{dndDescription}</span>
  {/if}
{/snippet}

{#if view || dnd}
  {#if live && armed}
    <Tooltip.Root delayDuration={STATUS_TOOLTIP_DELAY_MS}>
      <Tooltip.Trigger tabindex={-1}>
        {#snippet child({ props })}
          <span {...props} data-chat-status-marker="" class={rootClass}>{@render marks()}</span>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content
        side="top"
        class="flex max-w-72 flex-col gap-0.5 px-2.5 py-1 text-[13px] leading-snug"
      >
        {#if view}
          <span class="flex items-center gap-1.5">
            <span aria-hidden="true" class="flex shrink-0 items-center">
              <TextReactionGlyph emoji={view.emoji} sizePx={14} />
            </span>
            {#if statusDescription}
              <span class="min-w-0">{statusDescription}</span>
            {/if}
          </span>
        {/if}
        {#if dnd}
          <span class="flex items-center gap-1.5">
            <Moon aria-hidden="true" class="size-3.5 shrink-0" />
            <span class="min-w-0">{dndDescription}</span>
          </span>
        {/if}
      </Tooltip.Content>
    </Tooltip.Root>
  {:else}
    <span data-chat-status-marker="" class={rootClass} {@attach armOnHover}>
      {@render marks()}
    </span>
  {/if}
{/if}
