<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import type { PanePlacement } from "./ConversationPaneLayout.svelte";
  import type { PaneDecision } from "./paneRows";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import ConversationTitleInput from "$lib/components/circleChat/corrections/ConversationTitleInput.svelte";
  import { MachineText, StatusChip, statusChipLabel } from "$lib/components/circleChat/primitives";
  import PaneActions from "./PaneActions.svelte";
  import PaneDecisionJump from "./PaneDecisionJump.svelte";

  interface Props {
    card: ConversationCard;
    decision: PaneDecision | null;
    decisionJump: (() => void) | null;
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>> | undefined;
    teamSlug: string;
    placement: PanePlacement;
    live?: boolean;
    writable: boolean;
    renaming: boolean;
    summary: ReadonlyArray<string>;
    sectionsOpen: boolean;
    sectionsId: string;
    closeButton: Snippet;
    menu: Snippet;
    publicChip?: Snippet;
    ontop: () => void;
    onrenamed: () => void;
    ontogglesections: () => void;
    onjump: (messageId: string) => void;
    reason?: Snippet;
    actions?: Snippet;
    leading?: Snippet;
  }

  const {
    card,
    decision,
    decisionJump,
    post,
    teamSlug,
    placement,
    live = true,
    writable,
    renaming,
    summary,
    sectionsOpen,
    sectionsId,
    closeButton,
    menu,
    publicChip,
    ontop,
    onrenamed,
    ontogglesections,
    onjump,
    reason,
    actions,
    leading,
  }: Props = $props();

  const decided = $derived(decision !== null && card.status.phase === "decided");
</script>

<div class="flex min-w-0 items-center gap-1" data-pane-header-bar="">
  {@render leading?.()}
  {#if placement === "drawer"}
    {@render closeButton()}
  {/if}

  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    {#if renaming}
      <ConversationTitleInput postId={card.postId} title={card.title} onclose={onrenamed} />
    {:else}
      <button
        type="button"
        class="group -mx-1 min-w-0 rounded-md px-1 text-start transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={ontop}
        data-pane-header-top=""
      >
        {#if card.titleSource === "machine"}
          <MachineText class="text-sm font-semibold leading-5 text-primary">
            {card.title}
          </MachineText>
        {:else}
          <span class="block truncate text-sm font-semibold leading-5 text-primary">
            {card.title}
          </span>
        {/if}
        <span class="sr-only">{m.circle_chat_pane_header_to_top()}</span>
      </button>
    {/if}

    <div class="flex min-h-6 min-w-0 items-center gap-1.5 [&:not(:has(>*))]:hidden">
      {#if reason}
        {@render reason()}
      {:else if decision && decided}
        <PaneDecisionJump
          {decision}
          label={statusChipLabel(card.status)}
          onjump={decisionJump}
          class="ms-0 h-6 shrink px-1"
        />
      {:else}
        <StatusChip status={card.status} size="row" class="min-w-0 shrink" {onjump} />
      {/if}
      {@render publicChip?.()}
      {#if summary.length > 0}
        <button
          type="button"
          class="flex h-6 min-w-0 items-center gap-1 rounded-md px-1 text-xs leading-4 text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-expanded={sectionsOpen}
          aria-controls={sectionsOpen ? sectionsId : undefined}
          onclick={ontogglesections}
          data-pane-header-summary=""
        >
          <span class="min-w-0 truncate">
            {#each summary as part, index (part)}
              {#if index > 0}
                <span class="px-0.5 text-muted-foreground/60" aria-hidden="true">·</span>
              {/if}
              <span>{part}</span>
            {/each}
          </span>
          <ChevronDown
            class={cn(
              "size-3 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
              sectionsOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
      {/if}
    </div>
  </div>

  {#if live && post && writable}
    <PaneActions {post} {teamSlug} compact />
  {/if}

  {@render actions?.()}
  {#if live}
    {@render menu()}
  {/if}

  {#if placement === "side"}
    {@render closeButton()}
  {/if}
</div>
