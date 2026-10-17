<script lang="ts">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    content: string;
    class?: string;
    onOpen?: () => void;
  }

  const { content, class: className, onOpen }: Props = $props();

  const PROSE =
    "compactProse pt-0 [&_:is(ol,ul)]:my-1 [&_pre]:my-1 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:text-[0.85em]";

  const handOffOnLink = (node: Element) => {
    const handle = (event: Event) => {
      if (!(event instanceof MouseEvent)) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }

      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;

      if (target instanceof HTMLAnchorElement && target.target !== "_blank") onOpen?.();
    };

    node.addEventListener("click", handle);

    return () => node.removeEventListener("click", handle);
  };
</script>

<div class={cn("answerProse min-w-0 [overflow-wrap:anywhere]", className)} {@attach handOffOnLink}>
  {#await import("$lib/components/agents/mdx/AgentMarkdown.svelte")}
    <p class="whitespace-pre-wrap">{content}</p>
  {:then { default: AgentMarkdown }}
    <AgentMarkdown {content} class={PROSE} />
  {:catch}
    <p class="whitespace-pre-wrap">{content}</p>
  {/await}
</div>

<style>
  .answerProse :global(a),
  .answerProse :global(button) {
    position: relative;
    z-index: 20;
  }
</style>
