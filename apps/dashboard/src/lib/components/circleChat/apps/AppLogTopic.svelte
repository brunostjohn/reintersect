<script module lang="ts">
  const TOPIC_TOOLTIP_DELAY_MS = 700;

  const CONVERSATION_TOPIC_CLASS =
    "inline-flex h-5 min-w-0 max-w-full items-center gap-0.5 rounded-full border border-border/70 pe-1 ps-2 text-[11px] font-medium leading-none text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const RAIL_CLASS =
    "app-log-topic relative -my-1 hidden self-stretch before:absolute before:inset-y-0 before:start-1 before:w-px before:bg-border @[36rem]/log-row:block";
</script>

<script lang="ts">
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { mergeProps, Tooltip } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import AppLogTopicTag from "./AppLogTopicTag.svelte";

  interface Props {
    teamId: string;
    threadId: string;
    title: string;
    moved: boolean;
    shown: boolean;
    focused: boolean;
    href: string;
    onopen: (click: MouseEvent) => void;
  }

  const { teamId, threadId, title, moved, shown, focused, href, onopen }: Props = $props();

  const interaction = useChatInteraction();
</script>

{#if !shown}
  <span class={RAIL_CLASS} aria-hidden="true" data-app-log-rail=""></span>
{:else if moved}
  <span
    class="app-log-topic relative z-10 flex min-w-0 flex-1 items-center"
    data-app-log-topic="conversation"
  >
    <Tooltip.Root delayDuration={TOPIC_TOOLTIP_DELAY_MS}>
      <Tooltip.Trigger>
        {#snippet child({ props })}
          <a
            {...mergeProps(props, { onclick: onopen })}
            {href}
            class={CONVERSATION_TOPIC_CLASS}
            tabindex={-1}
            aria-label={m.circle_chat_label_open({ title })}
            data-app-log-open=""
            data-sveltekit-preload-data="off"
            {@attach interaction.paneIntent?.attach({ postId: threadId })}
          >
            <span class="min-w-0 truncate">{title}</span>
            <ChevronRight class="size-3 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{m.circle_chat_stream_action_open_conversation()}</Tooltip.Content>
    </Tooltip.Root>
  </span>
{:else}
  <span
    class="app-log-topic relative z-10 flex min-w-0 flex-1 items-center"
    data-app-log-topic="topic"
  >
    <AppLogTopicTag
      {teamId}
      {threadId}
      {title}
      {focused}
      onselect={() => interaction.toggleFocus(threadId, "tag")}
      onpreview={(previewing) => interaction.preview(threadId, previewing)}
    />
  </span>
{/if}
