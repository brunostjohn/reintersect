<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationsTab } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { HorizontalOverflow } from "$lib/components/circleChat/board/horizontalOverflow.svelte";
  import { viewPillClass } from "$lib/components/circleChat/primitives/viewControls";
  import { useAgentNoun } from "$lib/preferences";
  import { CONVERSATIONS_TABS } from "./conversationsFilters";

  interface Props {
    tab: ConversationsTab;
    needsMeCount?: string;
    class?: string;
    intentFor?: (tab: ConversationsTab) => Attachment<HTMLElement>;
    ontab: (tab: ConversationsTab) => void;
  }

  const { tab, needsMeCount, class: className, intentFor, ontab }: Props = $props();

  const agentNoun = useAgentNoun();
  const overflow = new HorizontalOverflow();
</script>

<fieldset
  aria-label={m.circle_chat_views_conversations_tabs_label()}
  class={cn(
    "conversations-tabs -mx-3 flex min-w-0 max-w-[calc(100%+1.5rem)] scroll-px-3 items-center gap-0.5 overflow-x-auto overscroll-x-contain px-3",
    className,
  )}
  data-conversations-tabs=""
  data-overflow-start={overflow.start ? "" : undefined}
  data-overflow-end={overflow.end ? "" : undefined}
  {@attach overflow.attach}
>
  {#each CONVERSATIONS_TABS as option (option)}
    <button
      type="button"
      class={viewPillClass(tab === option)}
      aria-pressed={tab === option}
      onclick={() => ontab(option)}
      {@attach intentFor?.(option)}
    >
      <span>{m.circle_chat_views_conversations_tab({ tab: option, agent: agentNoun.title })}</span>
      {#if option === "needsMe" && needsMeCount}
        <span class="tabular-nums text-muted-foreground">{needsMeCount}</span>
      {/if}
    </button>
  {/each}
</fieldset>

<style>
  .conversations-tabs {
    scrollbar-width: none;
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--conversations-tabs-fade-start),
      #000 calc(100% - var(--conversations-tabs-fade-end)),
      transparent
    );
    transition:
      --conversations-tabs-fade-start 200ms cubic-bezier(0.23, 1, 0.32, 1),
      --conversations-tabs-fade-end 200ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .conversations-tabs::-webkit-scrollbar {
    display: none;
  }

  .conversations-tabs[data-overflow-start] {
    --conversations-tabs-fade-start: 2rem;
  }

  .conversations-tabs[data-overflow-end] {
    --conversations-tabs-fade-end: 2rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .conversations-tabs {
      transition: none;
    }
  }
</style>
