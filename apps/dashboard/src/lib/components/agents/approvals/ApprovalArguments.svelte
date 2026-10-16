<script lang="ts">
  import type { ToolApprovalArgument } from "@reintersect/background-jobs/ai/approvals";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import { isLongArgumentValue, VISIBLE_APPROVAL_ARGUMENTS } from "./approvalRequest";

  interface Props {
    entries: ReadonlyArray<ToolApprovalArgument>;
  }

  const { entries }: Props = $props();

  const listId = $props.id();
  const expanded = new SvelteSet<number>();

  let showingAll = $state(false);

  const shown = $derived(
    showingAll || entries.length <= VISIBLE_APPROVAL_ARGUMENTS + 1
      ? entries
      : Array.take(entries, VISIBLE_APPROVAL_ARGUMENTS),
  );
  const hiddenCount = $derived(entries.length - shown.length);

  const toggle = (index: number) => {
    if (expanded.has(index)) expanded.delete(index);
    else expanded.add(index);
  };
</script>

<div class="flex flex-col gap-1.5">
  <dl
    id={listId}
    aria-label={m.agent_approvals_arguments_label()}
    class="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] gap-x-4 gap-y-1.5"
  >
    {#each shown as argument, index (index)}
      {@const long = isLongArgumentValue(argument.value)}
      {@const open = expanded.has(index)}
      <dt class="text-muted-foreground max-w-48 [overflow-wrap:anywhere]">{argument.label}</dt>
      <dd class="flex min-w-0 flex-col items-start gap-0.5">
        <p
          id={`${listId}-value-${index}`}
          class={[
            "text-foreground/90 w-full whitespace-pre-wrap [overflow-wrap:anywhere]",
            long && !open && "line-clamp-3",
          ]}
        >
          {argument.value}
        </p>
        {#if long}
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-xs underline underline-offset-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
            aria-expanded={open}
            aria-controls={`${listId}-value-${index}`}
            onclick={() => toggle(index)}
          >
            {open ? m.agent_approvals_show_less() : m.agent_approvals_show_all()}
          </button>
        {/if}
      </dd>
    {/each}
  </dl>

  {#if hiddenCount > 0}
    <button
      type="button"
      class="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit rounded-sm text-xs underline underline-offset-2 transition-colors focus-visible:ring-2 focus-visible:outline-none"
      aria-expanded={false}
      aria-controls={listId}
      onclick={() => (showingAll = true)}
    >
      {m.agent_approvals_more_arguments({ count: hiddenCount })}
    </button>
  {/if}
</div>
