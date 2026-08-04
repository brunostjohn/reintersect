<script lang="ts">
  import { cn } from "#lib/utils.js";
  import type { HTMLAttributes } from "svelte/elements";
  import {
    getMessageBranchContext,
    type MessageVersion,
  } from "#lib/components/ai-elements/message/context/message-context.svelte.js";
  import MessageContent from "#lib/components/ai-elements/message/core/MessageContent.svelte";
  import MessageResponse from "#lib/components/ai-elements/message/response/MessageResponse.svelte";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    versions: MessageVersion[];
    class?: string;
  }

  let { versions, class: className, ...restProps }: Props = $props();

  const branchContext = getMessageBranchContext();

  $effect(() => {
    branchContext.setTotalBranches(versions.length);
  });
</script>

{#each versions as version, index (version.id)}
  <div
    class={cn(
			"grid gap-2 overflow-hidden [&>div]:pb-0",
			index === branchContext.currentBranch ? "block" : "hidden",
			className
		)}
    {...restProps}
  >
    <MessageContent> <MessageResponse content={version.content} /> </MessageContent>
  </div>
{/each}
