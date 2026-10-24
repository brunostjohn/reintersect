<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { ConversationLabel } from "$lib/components/circleChat/types";
  import Bot from "@lucide/svelte/icons/bot";
  import { m } from "@reintersect/copy/messages";
  import { getConversationPermalink } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import ExecuteConversationDialog from "$lib/components/teams/postView/ExecuteConversationDialog.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useFeatureFlag } from "$lib/hooks/useFeatureFlag.svelte";
  import { triageRunBrief } from "./machineRows";

  interface Props {
    text: string;
    conversation: ConversationLabel;
    class?: string;
  }

  const { text, conversation, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const writable = useCircleWritable();
  const agents = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );

  let open = $state(false);
  let note = $state.raw<JSONContent>();

  const circleQuery = useZeroQuery(() =>
    open ? queries.circles.findBySlug({ teamSlug: interaction.teamSlug }) : undefined,
  );
  const circle = $derived(
    circleQuery.current
      ? { emoji: circleQuery.current.emoji, name: circleQuery.current.name }
      : null,
  );

  const start = () => {
    note = triageRunBrief({
      text,
      title: conversation.title,
      href: getConversationPermalink({
        origin: window.location.origin,
        teamSlug: interaction.teamSlug,
        postId: conversation.conversationId,
      }),
    });
    open = true;
  };
</script>

{#if agents.flagValue && writable.current}
  <button
    type="button"
    class={cn(
      "inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium leading-none text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      className,
    )}
    onclick={start}
    data-proactive-run=""
  >
    <Bot class="size-3.5 shrink-0" aria-hidden="true" />
    {m.circle_agent_notepad_start_run()}
  </button>
{/if}

{#if open}
  <ExecuteConversationDialog
    bind:open
    postId={conversation.conversationId}
    teamId={interaction.teamId}
    {circle}
    source="proactive_triage"
    {note}
    failureMessage={m.circle_agent_notepad_start_run_failed()}
  />
{/if}
