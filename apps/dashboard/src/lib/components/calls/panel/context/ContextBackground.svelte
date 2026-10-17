<script lang="ts">
  import type { CallContext, CallContextClickKind } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ContextLastCall from "./ContextLastCall.svelte";
  import ContextOpenRow from "./ContextOpenRow.svelte";
  import ContextSection from "./ContextSection.svelte";
  import ContextSettled from "./ContextSettled.svelte";
  import { hasBackground, orderOpenCommitments } from "./callContextModel";
  import { CONTEXT_HEADING, CONTEXT_REVEAL } from "./contextStyles";

  interface Props {
    context: CallContext;
    expanded?: boolean;
    onopen: (kind: CallContextClickKind) => void;
  }

  let { context, expanded = $bindable(false), onopen }: Props = $props();

  const headingId = $props.id();
  const contentId = `${headingId}-content`;

  const open = $derived(orderOpenCommitments(context.open));
  const settledCount = $derived(context.settled.decisions.length + context.settled.owners.length);
</script>

{#if hasBackground(context)}
  <section class="flex flex-col" aria-labelledby={headingId}>
    <h3 class="-mx-1 flex">
      <button
        id={headingId}
        type="button"
        class={cn(
          CONTEXT_HEADING,
          "flex items-center gap-1 rounded-md px-1 transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        aria-expanded={expanded}
        aria-controls={contentId}
        onclick={() => (expanded = !expanded)}
      >
        {m.calls_panel_context_section_background()}
        <ChevronRight
          class={cn(
            "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
            expanded && "rotate-90",
          )}
          aria-hidden="true"
        />
      </button>
    </h3>

    <div
      id={contentId}
      class={cn(CONTEXT_REVEAL, expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
      inert={!expanded}
    >
      <div class="min-h-0 overflow-hidden">
        <div class="flex flex-col gap-6 pt-4">
          <ContextSection title={m.calls_panel_context_section_settled()} count={settledCount}>
            <ContextSettled settled={context.settled} {onopen} />
          </ContextSection>

          <ContextSection title={m.calls_panel_context_section_open()} count={open.length}>
            <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_open_label()}>
              {#each open as commitment (commitment.memoryId)}
                <li class="min-w-0">
                  <ContextOpenRow {commitment} onopen={() => onopen("commitment")} />
                </li>
              {/each}
            </ul>
          </ContextSection>

          {#if context.lastCall}
            <ContextSection title={m.calls_panel_context_section_last_call()} count={1}>
              <ContextLastCall lastCall={context.lastCall} {onopen} />
            </ContextSection>
          {/if}
        </div>
      </div>
    </div>
  </section>
{/if}
