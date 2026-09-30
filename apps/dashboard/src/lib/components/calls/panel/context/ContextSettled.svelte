<script lang="ts">
  import type { SearchSettled } from "@reintersect/backend/schema";
  import type { CallContextClickKind } from "./types";
  import { m } from "@reintersect/copy/messages";
  import SettledDecisionRow from "$lib/components/composer/beforePost/SettledDecisionRow.svelte";
  import ContextCallDecisionRow from "./ContextCallDecisionRow.svelte";
  import ContextOwnerRow from "./ContextOwnerRow.svelte";
  import { CONTEXT_SECTION_LIMIT } from "./callContextModel";

  interface Props {
    settled: SearchSettled;
    onopen: (kind: CallContextClickKind) => void;
  }

  const { settled, onopen }: Props = $props();

  let allDecisions = $state(false);
  let allOwners = $state(false);

  const decisions = $derived(
    allDecisions ? settled.decisions : settled.decisions.slice(0, CONTEXT_SECTION_LIMIT),
  );
  const owners = $derived(
    allOwners ? settled.owners : settled.owners.slice(0, CONTEXT_SECTION_LIMIT),
  );
</script>

{#snippet showAll(total: number, expanded: boolean, toggle: () => void)}
  {#if total > CONTEXT_SECTION_LIMIT}
    <button
      type="button"
      class="-mx-1 mt-0.5 self-start rounded-md px-1 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-expanded={expanded}
      onclick={toggle}
    >
      {expanded ? m.common_actions_show_fewer() : m.calls_panel_context_show_all({ total })}
    </button>
  {/if}
{/snippet}

{#if decisions.length > 0}
  <div class="flex flex-col">
    <ul class="-mx-2 flex flex-col @container" aria-label={m.calls_panel_context_settled_label()}>
      {#each decisions as decision (decision.kind === "decision" ? decision.decisionId : decision.memoryId)}
        <li class="min-w-0">
          {#if decision.kind === "decision"}
            <SettledDecisionRow citation={decision} onopen={() => onopen("decision")} />
          {:else}
            <ContextCallDecisionRow citation={decision} onopen={() => onopen("decision")} />
          {/if}
        </li>
      {/each}
    </ul>

    {@render showAll(settled.decisions.length, allDecisions, () => (allDecisions = !allDecisions))}
  </div>
{/if}

{#if owners.length > 0}
  <div class="flex flex-col">
    <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_owners_label()}>
      {#each owners as owner (owner.memoryId)}
        <li class="min-w-0">
          <ContextOwnerRow {owner} onopen={() => onopen("owner")} />
        </li>
      {/each}
    </ul>

    {@render showAll(settled.owners.length, allOwners, () => (allOwners = !allOwners))}
  </div>
{/if}
