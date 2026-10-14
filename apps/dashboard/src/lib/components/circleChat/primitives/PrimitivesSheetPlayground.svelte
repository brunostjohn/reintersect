<script lang="ts">
  import type { ConversationKind, LoopStripKind } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { LOOP_PHASES } from "@reintersect/effect/schema";
  import { useAgentNoun } from "$lib/preferences";
  import KindGlyph from "./KindGlyph.svelte";
  import LoopStripChip from "./LoopStripChip.svelte";
  import PrimitiveStoryFrame, { type StoryTheme } from "./PrimitiveStoryFrame.svelte";
  import {
    LONG_CUSTOM,
    PERSON_SET,
    STATUSES,
    WAITING_ON_GROUP,
    WAITING_ON_YOU,
  } from "./primitiveStoryFixtures";
  import SheetStoryBoard from "./SheetStoryBoard.svelte";
  import SheetStoryChat from "./SheetStoryChat.svelte";
  import SheetStoryList from "./SheetStoryList.svelte";
  import StatusChip from "./StatusChip.svelte";
  import { SHEET_CARDS, SHEET_LOOP, SHEET_STREAM } from "./sheetStoryFixtures";

  interface Props {
    initialFocus?: string | null;
    theme?: StoryTheme;
    width?: "main" | "narrow";
  }

  const { initialFocus = null, theme, width = "main" }: Props = $props();

  const agentNoun = useAgentNoun();

  const LOOP_KINDS: ReadonlyArray<LoopStripKind> = ["waitingOnYou", "agreed", "new", "done"];
  const KINDS: ReadonlyArray<ConversationKind> = [
    "message",
    "call",
    "agentRun",
    "pullRequest",
    "decision",
    "writeUp",
    "video",
    "screenshots",
  ];
  const EXTRA_STATUSES = [
    { name: "Waiting on you", status: WAITING_ON_YOU },
    { name: "Waiting on a group", status: WAITING_ON_GROUP },
    { name: "Generated, set by Mira", status: PERSON_SET },
    { name: "Long generated label", status: LONG_CUSTOM },
  ];

  let pressedKind = $state<LoopStripKind | null>(null);
</script>

{#snippet heading(text: string, note: string)}
  <div class="flex flex-col gap-0.5 px-4">
    <h3 class="text-xs font-medium text-muted-foreground">{text}</h3>
    <p class="text-[11px] text-muted-foreground/70">{note}</p>
  </div>
{/snippet}

<PrimitiveStoryFrame {theme} {width} class="gap-10">
  <section class="flex flex-col gap-3">
    {@render heading(
      "Chat",
      "The circle's main area at 1440px with the sidebar open; the chat column caps at 768px like the chat archive. Click a tag or a label to focus that conversation, hover to preview, Esc clears.",
    )}

    <div class="rounded-lg border border-border/70 py-2" data-sheet-main-area="">
      <div class="mx-auto flex w-full max-w-3xl flex-col">
        <div class="flex flex-wrap items-center gap-x-0.5 gap-y-1 px-3 pb-1">
          <span class="px-1 text-xs text-muted-foreground">Since yesterday</span>
          {#each LOOP_KINDS as kind (kind)}
            <LoopStripChip
              {kind}
              count={SHEET_LOOP.counts[kind]}
              pressed={pressedKind === kind}
              onclick={() => {
                pressedKind = pressedKind === kind ? null : kind;
              }}
            />
          {/each}
        </div>

        <SheetStoryChat messages={SHEET_STREAM} {initialFocus} />
      </div>
    </div>
  </section>

  <section class="flex flex-col gap-3">
    {@render heading("Status chips", "Label line, list row and board card sizes. Hover for the why.")}

    <div class="grid grid-cols-[repeat(3,minmax(0,1fr))] items-center gap-x-4 gap-y-2.5 px-4">
      {#each LOOP_PHASES as phase (phase)}
        <StatusChip status={STATUSES[phase]} size="line" />
        <StatusChip status={STATUSES[phase]} size="row" />
        <span class="flex"><StatusChip status={STATUSES[phase]} size="card" /></span>
      {/each}

      {#each EXTRA_STATUSES as extra (extra.name)}
        <StatusChip status={extra.status} size="line" />
        <StatusChip status={extra.status} size="row" />
        <span class="flex min-w-0"><StatusChip status={extra.status} size="card" /></span>
      {/each}
    </div>
  </section>

  <section class="flex flex-col gap-3">
    {@render heading("Conversation rows", "Kind, title, where it stands, status, people, last activity.")}
    <div class="px-1"><SheetStoryList cards={SHEET_CARDS} /></div>
  </section>

  <section class="flex flex-col gap-3">
    {@render heading("Board cards", "Columns by phase, wrapped here so no card is cut; the real Board scrolls. The chip shows only when it adds a name or a generated label.")}
    <div class="px-4"><SheetStoryBoard cards={SHEET_CARDS} /></div>
  </section>

  <section class="flex flex-col gap-3">
    {@render heading("Kinds", "One glyph per kind, muted.")}

    <div class="flex flex-wrap gap-x-5 gap-y-2 px-4">
      {#each KINDS as kind (kind)}
        <span class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <KindGlyph {kind} />
          {m.circle_chat_kind({ kind, agent: agentNoun.title })}
        </span>
      {/each}
    </div>
  </section>
</PrimitiveStoryFrame>
