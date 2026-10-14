<script lang="ts">
  import type { ContextAgentChat } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { relativeAge } from "@reintersect/ui";
  import { conversationTitle } from "$lib/components/agents/model";
  import { KindGlyph } from "$lib/components/circleChat/primitives";
  import { useAgentNoun } from "$lib/preferences";
  import ContextRow from "./ContextRow.svelte";
  import ContextSection from "./ContextSection.svelte";

  const AGENT_CHATS_LIMIT = 5;

  interface Props {
    agentChats: ReadonlyArray<ContextAgentChat>;
    partnerName: string;
    nowMs: number;
  }

  const { agentChats, partnerName, nowMs }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<ContextSection
  name="agentChats"
  label={m.dm_context_section_agent_chats({ nounTitle: agentNoun.title })}
  items={agentChats}
  key={({ id }) => id}
  limit={AGENT_CHATS_LIMIT}
>
  {#snippet row(item)}
    <ContextRow href={item.href} title={conversationTitle(item.title)}>
      {#snippet leading()}
        <KindGlyph kind="agentRun" />
      {/snippet}

      {#snippet line()}
        {#if item.mine}
          {m.dm_context_agent_chat_yours()}
        {:else if partnerName}
          {m.dm_context_agent_chat_theirs({ name: partnerName })}
        {/if}
      {/snippet}

      {#snippet trailing()}
        {relativeAge(item.lastMessageAt, nowMs, "narrow")}
      {/snippet}
    </ContextRow>
  {/snippet}
</ContextSection>
