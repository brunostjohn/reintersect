<script module lang="ts">
  export const CHAT_TYPING_SLOT_PX = 40;
</script>

<script lang="ts">
  import { CIRCLE_AGENT_ACTOR_ID, TYPING_TTL } from "@reintersect/effect/schema";
  import { cn } from "@reintersect/ui/utils";
  import { Duration } from "effect";
  import { watch } from "runed";
  import TypersWrapper from "$lib/components/TypersWrapper.svelte";
  import { useTyping } from "$lib/hooks";
  import { useChatInteraction } from "./chatInteraction.svelte";

  interface Props {
    shown?: boolean;
    latestAgentMessageId?: string | null;
    class?: string;
  }

  const { shown = true, latestAgentMessageId = null, class: className }: Props = $props();

  const interaction = useChatInteraction();
  const typing = useTyping(() => interaction.surface.typingScope);

  const agentTyping = $derived(shown && typing.activeTypers.includes(CIRCLE_AGENT_ACTOR_ID));
  let agentTypingSince = $state.raw<{ readonly messageId: string | null } | null>(null);
  const agentReplied = $derived(
    agentTypingSince !== null && agentTypingSince.messageId !== latestAgentMessageId,
  );
  const typers = $derived(
    agentReplied
      ? typing.activeTypers.filter((id) => id !== CIRCLE_AGENT_ACTOR_ID)
      : typing.activeTypers,
  );

  watch.pre(
    () => agentTyping,
    (typingNow) => {
      agentTypingSince = typingNow ? { messageId: latestAgentMessageId } : null;
    },
  );

  watch(
    () => agentReplied,
    (replied) => {
      if (!replied) return;

      const reshow = setTimeout(() => {
        agentTypingSince = { messageId: latestAgentMessageId };
      }, Duration.toMillis(TYPING_TTL));

      return () => clearTimeout(reshow);
    },
  );
</script>

<div
  class={cn(
    "pointer-events-none flex items-end overflow-hidden pb-0.5 pl-5 pr-4 [contain:strict]",
    className,
  )}
  style:height="{CHAT_TYPING_SLOT_PX}px"
  data-chat-typing-slot=""
>
  {#if shown}
    <TypersWrapper {typers} inPlace />
  {/if}
</div>
