<script lang="ts">
  import { toMentionable } from "@reintersect/tiptap/isomorphic";
  import { InteractiveMention } from "@reintersect/tiptap-svelte";
  import AgentCircleMention from "./AgentCircleMention.svelte";
  import AgentConversationMention from "./AgentConversationMention.svelte";
  import AgentPersonMention from "./AgentPersonMention.svelte";

  interface Props {
    props: Record<string, string | undefined>;
  }

  const { props: attributes }: Props = $props();

  const itemType = $derived(toMentionable(attributes.type ?? ""));
  const id = $derived(attributes.id);
  const slug = $derived(attributes.slug);
</script>

{#if itemType === "circle" && (id || slug)}
  <AgentCircleMention {id} {slug} />
{:else if itemType === "person" && id}
  <AgentPersonMention {id} />
{:else if itemType === "post" && id}
  <AgentConversationMention {id} />
{:else}
  <InteractiveMention id={id ?? null} itemType={null} />
{/if}
