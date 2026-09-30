<script module lang="ts">
  import type { MentionMemoryFact } from "#svelte/nodes/mention/memoryFacts.svelte.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleMentionCard from "./CircleMentionCard.svelte";
  import PersonMentionCard from "./PersonMentionCard.svelte";

  interface StoryFacts {
    readonly loading?: boolean;
    readonly error?: boolean;
    readonly facts?: readonly MentionMemoryFact[];
    readonly isSelf?: boolean;
    readonly timeZone?: string;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Mention Cards",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "w-[296px] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary shadow-lg";

  const NOW = Date.now();
  const HOUR_MS = 60 * 60 * 1000;
  const DAY_MS = 24 * HOUR_MS;

  const THREE_FACTS: readonly MentionMemoryFact[] = [
    {
      id: "fact-1",
      text: "Wants the code first and the reasoning after it, kept short.",
      createdAt: NOW - 2 * HOUR_MS,
    },
    {
      id: "fact-2",
      text: "Is rebuilding agent memory this week, starting with the extraction pass.",
      createdAt: NOW - 3 * DAY_MS,
    },
    {
      id: "fact-3",
      text: "Reviews every change that reaches the dashboard.",
      createdAt: NOW - 26 * DAY_MS,
    },
  ];

  const SHARED_FACTS: readonly MentionMemoryFact[] = [
    {
      id: "shared-fact-1",
      text: "Is holding the mobile shell until the settings rewrite lands.",
      createdAt: NOW - 5 * HOUR_MS,
    },
    {
      id: "shared-fact-2",
      text: "Promised the launch notes to Customer Support by Friday.",
      createdAt: NOW - 2 * DAY_MS,
    },
    {
      id: "shared-fact-3",
      text: "Runs the weekly retro for All Hands.",
      createdAt: NOW - 9 * DAY_MS,
    },
  ];

  const PERSON_ROLE = "owner";

  const SHARED_CIRCLES = [
    { emoji: "🚀", name: "All Hands", slug: "all-hands" },
    { emoji: "🎨", name: "Design systems", slug: "design-systems" },
  ];
</script>

<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";

  setIsPhoneContext();
</script>

{#snippet panel(options: StoryFacts)}
  <div class="flex flex-wrap gap-6">
    <div class={FRAME}>
      <PersonMentionCard
        id="member-bruno"
        name="Bruno St John"
        role={PERSON_ROLE}
        subtitle="Design systems"
        timeZone={options.timeZone}
        isSelf={options.isSelf ?? false}
        sharedCirclesLoading={options.loading}
        sharedCirclesError={options.error}
        sharedCircles={options.isSelf ? [] : SHARED_CIRCLES}
        href="/people/member-bruno"
        memoryFactsLoading={options.loading}
        memoryFactsError={options.error}
        memoryFacts={options.facts}
        memoryFactsNoun="agents"
      />
    </div>
    <div class={FRAME}>
      <CircleMentionCard
        name="Design systems"
        emoji="🎨"
        description="Owns the component library, the settings surfaces, and the motion work."
        hasAccess={true}
        href="/circles/design-systems"
        memoryFactsLoading={options.loading}
        memoryFactsError={options.error}
        memoryFacts={options.facts}
        memoryFactsNoun="agents"
      />
    </div>
  </div>
{/snippet}

{#snippet themed(options: StoryFacts)}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render panel(options)}</div>
    <div class="dark bg-background p-8 text-foreground">{@render panel(options)}</div>
  </div>
{/snippet}

<Story name="No facts"> {@render themed({ facts: [] })} </Story>

<Story name="Three facts"> {@render themed({ facts: THREE_FACTS })} </Story>

<Story name="Another member and circle">
  {@render themed({ facts: SHARED_FACTS, timeZone: "Europe/Lisbon" })}
</Story>

<Story name="Self card"> {@render themed({ facts: THREE_FACTS, isSelf: true })} </Story>

<Story name="With local time">
  {@render themed({ facts: THREE_FACTS, timeZone: "Asia/Kolkata" })}
</Story>

<Story name="Secondary details loading">{@render themed({ loading: true })}</Story>
<Story name="Secondary details error">{@render themed({ error: true })}</Story>
