<script lang="ts">
  import type { CircleChatView } from "./types";
  import { CIRCLE_CHAT_VIEW_ITEMS } from "./circleViewItems";

  interface Props {
    view: CircleChatView;
    paneConversationId?: string;
  }

  const { view, paneConversationId }: Props = $props();

  const titleId = $props.id();
  const item = $derived(CIRCLE_CHAT_VIEW_ITEMS[view]);
</script>

<section
  aria-labelledby={titleId}
  data-circle-chat-view={view}
  data-pane-conversation={paneConversationId}
  class="flex h-full min-h-0 flex-col items-center justify-center gap-3 overflow-y-auto px-6 py-16 text-center"
>
  <item.icon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
  <div class="flex max-w-xs flex-col gap-1">
    <h2 id={titleId} class="text-sm font-medium text-foreground">{item.label()}</h2>
    <p class="text-pretty text-[13px] leading-5 text-muted-foreground">{item.placeholder()}</p>
  </div>
</section>
