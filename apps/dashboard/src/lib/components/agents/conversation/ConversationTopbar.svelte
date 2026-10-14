<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useInlineRename } from "$lib/components/agents/hooks";
  import { ShareConversationPopover } from "$lib/components/agents/sharing";
  import ConversationMenu from "./ConversationMenu.svelte";
  import ConversationTitle from "./ConversationTitle.svelte";
  import CopiedFromChip from "./CopiedFromChip.svelte";
  import StartedFromChip from "./StartedFromChip.svelte";
  import StartedFromDirectMessageChip from "./StartedFromDirectMessageChip.svelte";

  interface Props {
    core: ConversationCore;
    reserveToggleSpace?: boolean;
    reason?: Snippet;
    actions?: Snippet;
    leading?: Snippet;
  }

  const { core, reserveToggleSpace = true, reason, actions, leading }: Props = $props();

  const rename = useInlineRename(() => ({
    id: core.conversationId,
    title: core.convo.current?.title,
  }));

  const copiedFromId = $derived(core.convo.current?.copiedFromId ?? null);
  const initiatedFromPostId = $derived(core.convo.current?.initiatedFromPostId ?? null);
  const initiatedFromReplyId = $derived(core.convo.current?.initiatedFromReplyId ?? undefined);
  const directMessageId = $derived(core.convo.current?.initiatedFromDirectMessageId ?? null);
</script>

<header
  data-desktop-titlebar-controls
  class={reason
    ? "relative z-20 flex min-h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3 py-2"
    : "relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3"}
>
  {@render leading?.()}
  <div class="flex min-w-0 flex-1 items-center gap-2">
    {#if reason}
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <ConversationTitle {core} {rename} class="flex-initial" />
        {@render reason()}
      </div>
    {:else}
      <ConversationTitle {core} {rename} class="flex-initial" />
    {/if}

    {#if copiedFromId !== null || initiatedFromPostId !== null || directMessageId !== null}
      <div class="hidden min-w-0 max-w-[40%] items-center gap-2 xl:flex">
        {#if copiedFromId !== null}
          <CopiedFromChip {copiedFromId} />
        {/if}
        {#if initiatedFromPostId !== null}
          <StartedFromChip postId={initiatedFromPostId} replyId={initiatedFromReplyId} />
        {/if}
        {#if directMessageId !== null}
          <StartedFromDirectMessageChip messageId={directMessageId} />
        {/if}
      </div>
    {/if}
  </div>

  <div
    class="flex shrink-0 items-center gap-1 motion-reduce:transition-none"
    style:padding-right={reserveToggleSpace ? "2.25rem" : "0px"}
    style:transition={reserveToggleSpace
      ? "padding-right 180ms cubic-bezier(0.65, 0, 0.35, 1)"
      : "padding-right 220ms cubic-bezier(0.33, 1, 0.68, 1)"}
  >
    {@render actions?.()}
    {#if core.conversationId !== undefined}
      <ShareConversationPopover
        conversationId={core.conversationId}
        onLeft={() => goto(resolve("/agents"))}
      />
    {/if}
    <ConversationMenu {core} {rename} />
  </div>
</header>
