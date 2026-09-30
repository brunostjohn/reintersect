<script lang="ts">
  import type { ConversationCore } from "./conversationCore.svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useInlineRename } from "$lib/components/agents/hooks";
  import { ShareConversationPopover } from "$lib/components/agents/sharing";
  import ConversationMenu from "./ConversationMenu.svelte";
  import ConversationTitle from "./ConversationTitle.svelte";
  import CopiedFromChip from "./CopiedFromChip.svelte";
  import StartedFromChip from "./StartedFromChip.svelte";

  interface Props {
    core: ConversationCore;
    reserveToggleSpace?: boolean;
  }

  const { core, reserveToggleSpace = true }: Props = $props();

  const rename = useInlineRename(() => ({
    id: core.conversationId,
    title: core.convo.current?.title,
  }));

  const copiedFromId = $derived(core.convo.current?.copiedFromId ?? null);
  const initiatedFromPostId = $derived(core.convo.current?.initiatedFromPostId ?? null);
  const initiatedFromReplyId = $derived(core.convo.current?.initiatedFromReplyId ?? undefined);
</script>

<header
  data-desktop-titlebar-controls
  class="relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3"
>
  <div class="flex min-w-0 flex-1 items-center gap-2">
    <ConversationTitle {core} {rename} class="flex-initial" />

    {#if copiedFromId !== null || initiatedFromPostId !== null}
      <div class="hidden min-w-0 max-w-[40%] items-center gap-2 xl:flex">
        {#if copiedFromId !== null}
          <CopiedFromChip {copiedFromId} />
        {/if}
        {#if initiatedFromPostId !== null}
          <StartedFromChip postId={initiatedFromPostId} replyId={initiatedFromReplyId} />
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
    {#if core.conversationId !== undefined}
      <ShareConversationPopover
        conversationId={core.conversationId}
        onLeft={() => goto(resolve("/agents"))}
      />
    {/if}
    <ConversationMenu {core} {rename} />
  </div>
</header>
