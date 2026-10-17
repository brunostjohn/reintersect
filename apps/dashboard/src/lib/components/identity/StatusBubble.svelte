<script lang="ts">
  import type { MemberStatusSource } from "$lib/presence/types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import TextReactionGlyph from "$lib/components/textReactions/TextReactionGlyph.svelte";
  import { useMemberStatus } from "$lib/presence/customStatus.svelte";
  import {
    DEFAULT_STATUS_EMOJI,
    describeStatusUntil,
    toStatusView,
  } from "$lib/presence/memberStatus";

  interface Props {
    status: MemberStatusSource;
    tail: "left" | "top";
    class?: string;
  }

  const { status, tail, class: className }: Props = $props();

  const memberStatus = useMemberStatus(() => status);

  const displayed = $derived(memberStatus.displayed);
  const view = $derived(displayed ? toStatusView(displayed) : null);
  const until = $derived(describeStatusUntil(view?.until ?? null));
</script>

{#if displayed && view}
  <p
    class={cn(
      "relative flex min-h-7 min-w-0 max-w-full items-center gap-1.5 rounded-[14px] border border-card-foreground/15 bg-primary-foreground px-2.5 py-1 text-[13px] leading-[18px] text-primary shadow-sm",
      className,
    )}
    data-member-status={displayed.kind}
    data-status-bubble={tail}
  >
    <span
      aria-hidden="true"
      class={cn(
        "absolute size-2 rotate-45 border-card-foreground/15 bg-primary-foreground",
        tail === "left" && "-left-[4.5px] top-1/2 -mt-1 border-b border-l",
        tail === "top" && "-top-[4.5px] left-5 border-l border-t",
      )}
    ></span>
    <span class="sr-only">{m.member_profile_status_label()}</span>
    <span class="flex h-[18px] w-4 shrink-0 items-center justify-center self-start">
      <TextReactionGlyph emoji={view.emoji ?? DEFAULT_STATUS_EMOJI} sizePx={15} />
    </span>
    {#if view.text || until}
      <span class="min-w-0">
        {#if view.text}
          <span class="line-clamp-2 break-words">{view.text}</span>
        {/if}
        {#if until}
          <span class="block text-[11px] leading-4 text-muted-foreground" data-status-until="">
            {until}
          </span>
        {/if}
      </span>
    {/if}
  </p>
{/if}
