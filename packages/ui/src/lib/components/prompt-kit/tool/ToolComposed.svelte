<script lang="ts">
  import type { ToolPart } from "#lib/components/prompt-kit/tool/types.js";
  import {
    Tool,
    ToolHeader,
    ToolContent,
    ToolDetails,
  } from "#lib/components/prompt-kit/tool/index.js";

  let {
    toolPart,
    defaultOpen = false,
    class: className,
  }: {
    toolPart: ToolPart;
    defaultOpen?: boolean;
    class?: string;
  } = $props();
</script>

<Tool {toolPart} {defaultOpen} class={className}>
  {#snippet children(toolPart)}
    <ToolHeader {toolPart} />
    <ToolContent> <ToolDetails {toolPart} /> </ToolContent>
  {/snippet}
</Tool>
