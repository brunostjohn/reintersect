<script lang="ts">
  import type { ChatStepRun } from "./chatBlocks";
  import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import ChatStepIcon from "./ChatStepIcon.svelte";

  interface Props {
    run: ChatStepRun;
    open?: boolean;
    onToggle?: (open: boolean) => void;
  }

  const { run, open = false, onToggle }: Props = $props();
</script>

{#snippet rows()}
  <ol class="flex min-w-0 flex-col text-sm leading-5 text-muted-foreground" data-chat-steps>
    {#each run.steps as step, index (index)}
      {@const last = index === run.steps.length - 1}
      <li class={["relative", !last && "pb-3"]}>
        {#if !last}
          <span
            aria-hidden="true"
            class="absolute start-2 top-5 bottom-0 w-px -translate-x-1/2 bg-muted-foreground/30"
          ></span>
        {/if}
        <div class="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-x-3">
          <ChatStepIcon icon={step.icon} />
          <span class="flex min-w-0 items-center gap-1.5">
            <span class="truncate" title={step.title}>{step.title}</span>
            {#if step.count > 1}
              <span class="shrink-0 tabular-nums text-muted-foreground/70">×{step.count}</span>
            {/if}
          </span>
        </div>
      </li>
    {/each}
  </ol>
{/snippet}

{#if run.collapsed}
  <details
    class="chat-steps group/steps min-w-0"
    {open}
    ontoggle={(event) => onToggle?.(event.currentTarget.open)}
  >
    <summary
      class="flex w-fit max-w-full cursor-pointer list-none items-start gap-1.5 rounded-sm text-sm leading-5 tabular-nums text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none [&::-webkit-details-marker]:hidden"
    >
      {m.public_links_viewer_steps({ count: run.total })}
      <ChevronDownIcon
        aria-hidden="true"
        class="mt-0.5 size-4 shrink-0 transition-transform group-open/steps:rotate-180 motion-reduce:transition-none"
      />
    </summary>
    <div class="min-h-0 overflow-hidden">
      <div class="pt-3">{@render rows()}</div>
    </div>
  </details>
{:else}
  {@render rows()}
{/if}

<style>
  .chat-steps::details-content {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition:
      grid-template-rows 200ms cubic-bezier(0.23, 1, 0.32, 1),
      opacity 200ms cubic-bezier(0.23, 1, 0.32, 1),
      content-visibility 200ms allow-discrete;
  }

  .chat-steps[open]::details-content {
    grid-template-rows: 1fr;
    opacity: 1;
    transition:
      grid-template-rows 200ms cubic-bezier(0.23, 1, 0.32, 1),
      opacity 500ms ease-out,
      content-visibility 200ms allow-discrete;
  }

  @media (prefers-reduced-motion: reduce) {
    .chat-steps::details-content,
    .chat-steps[open]::details-content {
      transition:
        opacity 500ms ease-out,
        content-visibility 500ms allow-discrete;
    }
  }
</style>
