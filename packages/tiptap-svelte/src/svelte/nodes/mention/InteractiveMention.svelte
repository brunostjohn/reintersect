<script lang="ts">
  import AgentConversationMention from "./AgentConversationMention.svelte";
  import CircleMention from "./CircleMention.svelte";
  import { normalizeMentionType } from "./mentionType";
  import PersonMention from "./PersonMention.svelte";
  import PostMention from "./PostMention.svelte";
  import StaticMention from "./StaticMention.svelte";
  import { useMentionAdapter } from "./searchContext";
  import UnknownMention from "./UnknownMention.svelte";

  interface Props {
    id: string | null;
    text?: string | null;
    itemType?: string | null;
    emoji?: string | null;
    contextLabel?: string | null;
    class?: string;
  }

  const { id, text, itemType, emoji, contextLabel, class: className }: Props = $props();

  const type = $derived(normalizeMentionType(itemType));
  const resolvedId = $derived(id ?? "");
  const label = $derived(text ?? id ?? "");

  // Interactive mentions depend on the host for search and image URL policy.
  // Reading the required context here gives every mention type the same clear
  // integration failure instead of silently degrading its behavior.
  useMentionAdapter();
</script>

{#if type === "person"}
  <PersonMention
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "circle"}
  <CircleMention
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "post"}
  <PostMention
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "agentConversation"}
  <AgentConversationMention
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {contextLabel}
    class={className}
  />
{:else if type === "reintersect"}
  <StaticMention id={resolvedId} text={label} {itemType} class={className} />
{:else}
  <UnknownMention
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{/if}
