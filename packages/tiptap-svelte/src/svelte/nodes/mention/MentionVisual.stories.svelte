<script module lang="ts">
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MentionVisual from "./MentionVisual.svelte";

  interface StoryRow {
    readonly id: string;
    readonly itemType: string;
    readonly text: string;
    readonly emoji?: string | null;
    readonly subtitle?: string | null;
    readonly selected?: boolean;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Mention Suggestion Rows",
    parameters: { layout: "fullscreen" },
  });

  const POPUP_CLASS = cn(COMPACT_MENU_CONTENT_CLASS, "group w-[min(22rem,calc(100vw-1rem))]");

  const ROW_CLASS =
    "group/mention flex min-h-12 items-center gap-2.5 rounded-lg px-2 py-2 text-primary transition-colors";

  const PRICING_ROW: StoryRow = {
    id: "conversation-pricing-rethink",
    itemType: "agentConversation",
    text: "Pricing rethink",
    subtitle: "Work out what the new tiers should cost before the board call.",
  };

  const REINTERSECT_ROW: StoryRow = {
    id: "reintersect",
    itemType: "reintersect",
    text: "Reintersect",
    subtitle: "Ask a question, start a run or draft a decision",
    selected: true,
  };

  const AGENT_ROWS: readonly StoryRow[] = [
    { ...PRICING_ROW, selected: true },
    {
      id: "conversation-migration-audit",
      itemType: "agentConversation",
      text: "Migration audit",
      subtitle: "Replay the hand-written migrations against a clean Postgres.",
    },
    {
      id: "conversation-new-chat",
      itemType: "agentConversation",
      text: "New Chat",
    },
  ];

  const MIXED_ROWS: readonly StoryRow[] = [
    REINTERSECT_ROW,
    { id: "member-ada", itemType: "person", text: "Ada Lovelace", subtitle: "Design systems" },
    { id: "team-design", itemType: "circle", text: "Design systems", emoji: "🎨" },
    {
      id: "post-compass",
      itemType: "post",
      text: "Where the compass points next",
      emoji: "🧭",
      subtitle: "by Ada Lovelace · Design systems",
    },
    PRICING_ROW,
  ];
</script>

{#snippet popup(rows: readonly StoryRow[])}
  <div class={POPUP_CLASS}>
    <div class="flex items-center gap-1 px-1 py-1.5">
      <span class="rounded-md bg-muted/70 px-2 py-1 text-[0.7rem] font-medium text-primary">
        Agents
      </span>
    </div>

    <div class="p-0.5 pt-1">
      {#each rows as row (row.id)}
        <div class={cn(ROW_CLASS, row.selected && "bg-muted/50")}>
          <MentionVisual id={row.id} itemType={row.itemType} text={row.text} emoji={row.emoji} />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium leading-tight">{row.text}</p>
            {#if row.subtitle}
              <p class="truncate text-xs leading-tight text-muted-foreground">{row.subtitle}</p>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </div>
{/snippet}

{#snippet themed(rows: readonly StoryRow[])}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="flex justify-center bg-background p-8 text-foreground">{@render popup(rows)}</div>
    <div class="dark flex justify-center bg-background p-8 text-foreground">
      {@render popup(rows)}
    </div>
  </div>
{/snippet}

<Story name="Agents tab">{@render themed(AGENT_ROWS)}</Story>

<Story name="Reintersect at list size">{@render themed([REINTERSECT_ROW])}</Story>

<Story name="All types">{@render themed(MIXED_ROWS)}</Story>
