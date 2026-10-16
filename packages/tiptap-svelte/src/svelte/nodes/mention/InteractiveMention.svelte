<script lang="ts">
  import AgentConversationMention from "./AgentConversationMention.svelte";
  import CircleMention from "./CircleMention.svelte";
  import { useMentionDataAdapter } from "./dataAdapter";
  import { normalizeMentionType } from "./mentionType";
  import PersonMention from "./PersonMention.svelte";
  import PostMention from "./PostMention.svelte";
  import StaticMention from "./StaticMention.svelte";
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

  const data = useMentionDataAdapter();
  const type = $derived(normalizeMentionType(itemType));
  const resolvedId = $derived(id ?? "");
  const label = $derived(text ?? id ?? "");
</script>

{#if !data}
  <StaticMention {id} {text} {itemType} {emoji} {contextLabel} class={className} />
{:else if type === "person"}
  <PersonMention
    {data}
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "circle"}
  <CircleMention
    {data}
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "post"}
  <PostMention
    {data}
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {emoji}
    {contextLabel}
    class={className}
  />
{:else if type === "agentConversation"}
  <AgentConversationMention
    {data}
    id={resolvedId}
    {label}
    serializedType={itemType ?? "unknown"}
    {contextLabel}
    class={className}
  />
{:else if type === "reintersect" || type === "app"}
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
