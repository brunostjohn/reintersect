<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CompareMessage } from "$lib/copy/types";
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import ConversationTag from "$lib/components/replica/chat/ConversationTag.svelte";
  import PaneStatusEvent from "$lib/components/replica/pane/PaneStatusEvent.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import { PEOPLE } from "$lib/story/fixtures";
  import CompareRelief from "./CompareRelief.svelte";

  interface Props {
    messages: readonly CompareMessage[];
    header: Snippet;
    conversation?: string;
    agreed?: { after: string; label: string; note: string };
    children?: Snippet;
  }

  const { messages, header, conversation, agreed, children }: Props = $props();
</script>

<div
  class={["compare-window", conversation ? "compare-window-reintersect" : "compare-window-slack"]}
>
  <ReplicaRoot compact={false}>
    <div class="flex h-11 items-center gap-2 border-b border-border/70 px-4">
      {@render header()}
    </div>
    <div class="py-2">
      {#each messages as message, index (message.id)}
        <div class="flex gap-3 px-4 py-1.5">
          <Avatar person={PEOPLE[message.person]} size={32} class="compare-thread-avatar" />
          <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-center gap-2">
              <p class="shrink-0 text-sm font-semibold leading-5">{message.name}</p>
              <p class="shrink-0 text-xs leading-none text-muted-foreground">
                <time>{message.time}</time>
              </p>
              {#if conversation && index === 0}
                <ConversationTag
                  messageId={message.id}
                  title={conversation}
                  phase="discussing"
                  placement="header"
                  progress={1}
                />
              {/if}
            </div>
            <p class="text-[15px] leading-[1.5] text-foreground">{message.text}</p>
          </div>
        </div>
        {#if agreed?.after === message.id}
          <div class="compare-flow-event px-4 py-1.5" style:--i={0}>
            <PaneStatusEvent phase="agreed" label={agreed.label} time={message.time} />
            <div class="ms-11"><CompareRelief text={agreed.note} /></div>
          </div>
        {/if}
      {/each}
      {@render children?.()}
    </div>
  </ReplicaRoot>
</div>
