<script lang="ts">
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { getComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const composerSend = getComposerSendContext();
  const label = $derived(stringAttr(attributes.label) ?? "");
  const disabled = $derived(composerSend === undefined || !composerSend.canSend);
</script>

{#if label.length > 0}
  <button
    type="button"
    class="border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring inline-flex min-h-9 items-center rounded-full border px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
    {disabled}
    onclick={() => composerSend?.sendText(label)}
  >
    {label}
  </button>
{/if}
