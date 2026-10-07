<script lang="ts">
  import CornerDownRightIcon from "@lucide/svelte/icons/corner-down-right";
  import { m } from "@reintersect/copy/messages";
  import { AgentMarkdown } from "$lib/components/agents/mdx";

  interface Props {
    text: string;
  }

  const { text }: Props = $props();

  const labelId = $props.id();

  const content = $derived(text.trim());
</script>

{#if content}
  <div class="pt-3.5 pb-1.5">
    <section
      aria-labelledby={labelId}
      class="border-border/70 bg-muted/30 rounded-lg border px-3.5 py-2.5"
      data-main-agent-message
    >
      <p
        id={labelId}
        class="text-muted-foreground mb-1 flex items-center gap-1.5 text-xs font-medium"
      >
        <CornerDownRightIcon class="size-3.5 shrink-0" aria-hidden="true" />
        {m.agents_activity_main_agent_message()}
      </p>
      <AgentMarkdown
        {content}
        class="compactProse text-muted-foreground text-[13px] [&_:is(p,ol,ul,li,blockquote)]:text-muted-foreground"
      />
    </section>
  </div>
{/if}
