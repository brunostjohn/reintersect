<script lang="ts">
  import type { useInlineEdit } from "$lib/components/agents/hooks";
  import type { ConversationCore } from "./conversationCore.svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { conversationTurnState } from "@reintersect/zero/helpers";
  import {
    conversationTitle,
    isConversationGenerating,
    isUntitledConversation,
  } from "$lib/components/agents/model";
  import { AgentAvatar } from "$lib/components/agents/rows";

  interface Props {
    core: ConversationCore;
    rename: ReturnType<typeof useInlineEdit>;
    surface?: "desktop" | "mobile";
    class?: string;
  }

  const { core, rename, surface = "desktop", class: className }: Props = $props();

  const conversation = $derived(core.convo.current);
  const title = $derived(conversationTitle(conversation?.title));
  const canRename = $derived(!isUntitledConversation(conversation?.title));
  const showsEditHint = $derived(surface === "desktop" && canRename);
</script>

<div class={cn("flex min-w-0 flex-1 items-center", surface === "desktop" && "gap-2", className)}>
  {#if conversation !== undefined}
    <AgentAvatar
      conversationId={conversation.id}
      animated={isConversationGenerating(conversationTurnState(conversation))}
      class={cn("shrink-0", surface === "desktop" ? "size-6" : "size-7")}
    />
  {/if}

  {#if rename.isEditing}
    <span
      class={cn(
        "flex min-w-0 items-center rounded-md",
        surface === "desktop" ? "-mx-1.5 bg-muted/50 px-1.5 py-1" : "px-2",
      )}
    >
      <input
        type="text"
        aria-label={m.common_a11y_conversation_title()}
        size={Math.max(4, rename.draft.length)}
        class={cn(
          "h-5 min-w-[4ch] max-w-full border-0 bg-transparent p-0 text-sm font-medium leading-5 text-foreground caret-foreground shadow-none outline-none ring-0 [field-sizing:content] focus:outline-none focus-visible:ring-0",
          surface === "mobile" && "max-md:text-base",
        )}
        onblur={rename.commit}
        onkeydown={rename.handleKeyDown}
        bind:value={rename.draft}
        {@attach rename.selectOnMount}
      >
    </span>
  {:else if showsEditHint}
    <h1 class="flex min-w-0 text-sm font-medium leading-5 text-foreground">
      <button
        type="button"
        class="-mx-1.5 min-w-0 cursor-text truncate rounded-md px-1.5 py-1 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        {title}
        onclick={rename.start}
      >
        {title}
      </button>
    </h1>
  {:else}
    <h1
      class={cn(
        "min-w-0 truncate text-sm font-medium text-foreground",
        surface === "mobile" && "px-2",
      )}
      {title}
      ondblclick={canRename ? rename.start : undefined}
    >
      {title}
    </h1>
  {/if}
</div>
