<script module lang="ts">
  import type { ConversationsEmptyKind } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";

  type EmptyKind = ConversationsEmptyKind | "error";

  interface EmptyCopy {
    readonly title: string;
    readonly body: string | null;
  }

  const COPY: Record<EmptyKind, (agent: string) => EmptyCopy> = {
    circle: () => ({
      title: m.circle_chat_views_conversations_empty_title(),
      body: m.circle_chat_views_conversations_empty_body(),
    }),
    needsMe: () => ({
      title: m.circle_chat_views_conversations_empty_needs_me(),
      body: m.circle_chat_views_conversations_empty_needs_me_body(),
    }),
    agentWorking: (agent) => ({
      title: m.circle_chat_views_conversations_empty_agent_working({ agent }),
      body: null,
    }),
    doneSince: () => ({ title: m.circle_chat_views_conversations_empty_done(), body: null }),
    filtered: () => ({
      title: m.circle_chat_views_conversations_empty_filtered(),
      body: m.circle_chat_views_conversations_empty_filtered_body(),
    }),
    error: () => ({ title: m.circle_chat_views_conversations_load_failed(), body: null }),
  };
</script>

<script lang="ts">
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { Button } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    kind: EmptyKind;
    onclearfilters?: () => void;
    onretry?: () => void;
  }

  const { kind, onclearfilters, onretry }: Props = $props();

  const agentNoun = useAgentNoun();

  const copy = $derived(COPY[kind](agentNoun.lower));
</script>

<div
  class="flex flex-col items-center gap-2 px-6 py-16 text-center"
  role={kind === "error" ? "alert" : "status"}
  data-conversations-empty={kind}
>
  <p class="text-sm font-medium text-foreground">{copy.title}</p>
  {#if copy.body}
    <p class="max-w-sm text-[13px] leading-5 text-muted-foreground [text-wrap:balance]">
      {copy.body}
    </p>
  {/if}

  {#if kind === "filtered" && onclearfilters}
    <Button variant="outline" size="sm" class="mt-2 h-8 text-[13px]" onclick={onclearfilters}>
      {m.circle_chat_views_conversations_clear_filters()}
    </Button>
  {:else if kind === "error" && onretry}
    <Button variant="outline" size="sm" class="mt-2 h-8 gap-1.5 text-[13px]" onclick={onretry}>
      <RotateCw />
      {m.common_actions_try_again()}
    </Button>
  {/if}
</div>
