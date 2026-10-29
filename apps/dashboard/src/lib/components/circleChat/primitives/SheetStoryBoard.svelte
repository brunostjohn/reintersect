<script lang="ts">
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { Timestamp } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import KindGlyph from "./KindGlyph.svelte";
  import MachineText from "./MachineText.svelte";
  import SmartLine from "./SmartLine.svelte";
  import StatusChip from "./StatusChip.svelte";
  import { phaseLabel } from "./statusLabel";
  import { MACHINE_TITLE_TONE } from "./viewControls";

  interface Props {
    cards: ReadonlyArray<ConversationCard>;
  }

  const { cards }: Props = $props();

  const columns = $derived(
    LOOP_PHASES.filter((phase) => phase !== "quiet")
      .map((phase) => ({ phase, cards: cards.filter((card) => card.status.phase === phase) }))
      .filter((column) => column.cards.length > 0),
  );
</script>

<div
  class="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-3"
  data-sheet-board=""
>
  {#each columns as column (column.phase)}
    <section class="flex min-w-0 flex-col gap-2">
      <h4 class="flex items-center gap-1.5 px-1 text-[13px] font-medium leading-5">
        <PhaseGlyph phase={column.phase} />
        {phaseLabel(column.phase)}
        <span class="text-xs font-normal tabular-nums text-muted-foreground">
          {column.cards.length}
        </span>
      </h4>

      {#each column.cards as card (card.postId)}
        {@const showChip = card.status.label !== null || card.status.phase === "waiting"}
        <article
          class="relative flex flex-col gap-1.5 rounded-lg border border-border/70 bg-background p-2.5 transition-colors hover:border-border"
        >
          <div class="flex min-w-0 items-start gap-1.5">
            <span class="flex h-[18px] items-center"><KindGlyph kind={card.kind} labelled /></span>
            <a
              href={card.href}
              class="min-w-0 rounded-sm text-[13px] font-medium leading-[18px] after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onclick={(event) => event.preventDefault()}
            >
              {#if card.titleSource === "machine"}
                <MachineText wrap class={MACHINE_TITLE_TONE}>
                  <span class="line-clamp-2">{card.title}</span>
                </MachineText>
              {:else}
                <span class="line-clamp-2">{card.title}</span>
              {/if}
            </a>
          </div>

          <div class="relative z-10 flex min-w-0">
            <SmartLine text={card.whereStands} why={card.whereStandsWhy} size="card" />
          </div>

          <div class="flex min-w-0 items-center gap-2 pt-0.5">
            {#if showChip}
              <StatusChip status={card.status} size="card" class="relative z-10 min-w-0" />
            {/if}
            <span class="ml-auto flex shrink-0 items-center gap-2">
              <ConversationPeople people={card.participants} />
              <Timestamp
                size="xs"
                time={card.lastMessageAt}
                format="compact"
                live={false}
                class="shrink-0 text-[11px] tabular-nums sm:text-[11px]"
              />
            </span>
          </div>
        </article>
      {/each}
    </section>
  {/each}
</div>
