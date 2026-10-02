<script module lang="ts">
  import type { ReasoningGroupItem } from "./reasoningGroups";
  import type { ChainPart, IndexedChainPart, PartByType } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { groupCodingChainParts } from "./chainGroups";
  import ReasoningDetailStoryHost from "./ReasoningDetailStoryHost.svelte";
  import ReasoningGroupActivity from "./ReasoningGroupActivity.svelte";
  import { reasoningFixture, reasoningPreviewFixture } from "./reasoningFixtures";
  import { groupHeadedReasoning } from "./reasoningGroups";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Reasoning group",
    parameters: { layout: "fullscreen" },
  });

  const reasoning = (text: string, state: "streaming" | "done" = "done") =>
    ({ type: "reasoning", state, text }) as unknown as ChainPart;

  const indexed = (parts: ReadonlyArray<ChainPart>): IndexedChainPart[] =>
    parts.map((part, partIndex) => ({ part, partIndex }));

  const groupOf = (parts: ReadonlyArray<ChainPart>): ReasoningGroupItem["parts"] => {
    const [row] = groupHeadedReasoning(groupCodingChainParts(indexed(parts)));

    if (row?.kind !== "reasoning") throw new Error("the fixture must fold into one group");

    return row.parts;
  };

  interface Summary {
    heading: string;
    body: string;
  }

  const SUMMARIES: Summary[] = [
    {
      heading: "**Scoping the change**",
      body: "Codex sends a heading and a short body in the same part. The rail draws one row per part today. A run of them should read as one thought instead.",
    },
    {
      heading: "**Checking the token ramp**",
      body: "The muted foreground already carries the marker colour. Nothing else in the rail sets a list marker, so the dots inherit it.",
    },
    {
      heading: "**Confirming the override order**",
      body: "The group title is the latest heading. The previous one settles from an ellipsis to a full stop without animating.",
    },
    {
      heading: "**Reading the terminal surface**",
      body: "Every sentence of every summary becomes its own dot. The heading sentence leads, then the body in the order it arrived.",
    },
    {
      heading: "**Weighing the reflow cost**",
      body: "Appending a sentence grows the list by one line. The row itself never changes height while it is closed.",
    },
  ];

  const summary = (entry: Summary, state: "streaming" | "done" = "done") =>
    reasoning(`${entry.heading}\n\n${entry.body}`, state);

  interface Block {
    title: string;
    note: string;
    parts: ReadonlyArray<ChainPart>;
    shimmer?: boolean;
  }

  const BLOCKS: Block[] = [
    {
      title: "Populated, settled",
      note: "Three adjacent summaries in one row, titled by the latest heading. Expanded, every sentence of every summary takes its own dot.",
      parts: SUMMARIES.slice(0, 3).map((entry) => summary(entry)),
    },
    {
      title: "Populated, headings only",
      note: "Summaries that never grew a body group the same way and expand to the headings alone.",
      parts: SUMMARIES.slice(0, 3).map((entry) => reasoning(entry.heading)),
    },
    {
      title: "Loading, heading still streaming",
      note: "The last heading has no closing stars yet, so the title holds the previous heading until they land; the row still shimmers.",
      parts: [
        ...SUMMARIES.slice(0, 2).map((entry) => summary(entry)),
        reasoning("**Confirming the override", "streaming"),
      ],
      shimmer: true,
    },
    {
      title: "Empty, waiting for the first heading",
      note: "The part opened at reasoning-start carries no text, so the group reads Thinking… until its heading lands and the title cascades once.",
      parts: [reasoning("", "streaming")],
      shimmer: true,
    },
    {
      title: "Long heading",
      note: "A title that outruns one line truncates against the rail like every other step label.",
      parts: [
        ...SUMMARIES.slice(0, 1).map((entry) => summary(entry)),
        reasoning(
          "**Deciding whether the scrollbar slider should be styled through the overview ruler width option or through author-important CSS overrides**\n\nBoth reach the same pixels. Only one of them survives a theme change.",
        ),
      ],
    },
  ];

  const REPLAY_TICK_MS = 1600;

  type PreviewDetail = "loading" | "error" | "loaded";

  interface PreviewBlock {
    title: string;
    note: string;
    conversationId: string;
    parts: ReadonlyArray<PartByType<"reasoning">>;
    detail: PreviewDetail;
    opened: boolean;
  }

  const settledSummaries = SUMMARIES.slice(0, 3).map(({ heading, body }) =>
    reasoningFixture({ text: `${heading}\n\n${body}` }),
  );

  const PREVIEW_BLOCKS: PreviewBlock[] = [
    {
      title: "Collapsed, from previews",
      note: "Persisted summaries arrive as slim previews that keep only their heading line. The title reads from them and nothing is fetched.",
      conversationId: "reasoning-group-collapsed",
      parts: settledSummaries,
      detail: "loaded",
      opened: false,
    },
    {
      title: "Expanded, detail loading",
      note: "Opened before the bodies synced: the row keeps its collapsed look and marks the trigger busy.",
      conversationId: "reasoning-group-loading",
      parts: settledSummaries,
      detail: "loading",
      opened: true,
    },
    {
      title: "Expanded, detail loaded",
      note: "Every body landed, so each summary lays its sentences under its own heading.",
      conversationId: "reasoning-group-loaded",
      parts: settledSummaries,
      detail: "loaded",
      opened: true,
    },
    {
      title: "Expanded, detail failed",
      note: "A failed body fetch leaves the row closed.",
      conversationId: "reasoning-group-error",
      parts: settledSummaries,
      detail: "error",
      opened: true,
    },
    {
      title: "Expanded, headings only",
      note: "Summaries without a body have nothing to fetch, so the row opens straight onto the headings from the previews.",
      conversationId: "reasoning-group-headings",
      parts: SUMMARIES.slice(0, 3).map(({ heading }) => reasoningFixture({ text: heading })),
      detail: "loading",
      opened: true,
    },
  ];

  const previewGroupOf = ({ parts }: PreviewBlock) => groupOf(parts.map(reasoningPreviewFixture));

  const detailsOf = ({ parts, detail }: PreviewBlock) =>
    Object.fromEntries(
      parts.map((part, partIndex) => [partIndex, detail === "loaded" ? part : detail]),
    );
</script>

<script lang="ts">
  let shown = $state(2);

  $effect(() => {
    const timer = setInterval(
      () => (shown = shown >= SUMMARIES.length ? 2 : shown + 1),
      REPLAY_TICK_MS,
    );

    return () => clearInterval(timer);
  });

  const replayParts = $derived(
    SUMMARIES.slice(0, shown).map((entry, index) =>
      summary(entry, index === shown - 1 ? "streaming" : "done"),
    ),
  );
</script>

{#snippet card(entry: Block)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.title}</h2>
    <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{entry.note}</p>
    <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
      <ReasoningGroupActivity
        parts={groupOf(entry.parts)}
        isLast
        shimmer={entry.shimmer ?? false}
      />
    </div>
  </section>
{/snippet}

<Story name="States">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-2 text-base font-medium">Grouped Codex reasoning</h1>
      <p class="text-muted-foreground mb-6 text-xs leading-5">
        Every run of adjacent summaries is one row, down to a run of one, so the group has no empty
        state beyond the part that has not been written to yet. Reasoning parts carry no error
        state, and the row is never timed.
      </p>
      {#each BLOCKS as entry (entry.title)}
        {@render card(entry)}
      {/each}
    </div>
  </main>
</Story>

<Story name="From previews">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-2 text-base font-medium">Persisted summaries</h1>
      <p class="text-muted-foreground mb-6 text-xs leading-5">
        Chain items arrive as slim previews. The group fetches the bodies of its summaries only when
        its own disclosure opens, and only for the summaries that have one.
      </p>
      {#each PREVIEW_BLOCKS as entry (entry.title)}
        <section class="mb-8">
          <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.title}</h2>
          <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{entry.note}</p>
          <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
            <ReasoningDetailStoryHost
              conversationId={entry.conversationId}
              details={detailsOf(entry)}
              opened={entry.opened ? ["summaries"] : []}
            >
              <ReasoningGroupActivity
                parts={previewGroupOf(entry)}
                isLast
                shimmer={false}
                disclosureKey="summaries"
              />
            </ReasoningDetailStoryHost>
          </div>
        </section>
      {/each}
    </div>
  </main>
</Story>

<Story name="Replay">
  <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
    <div class="mx-auto max-w-2xl">
      <h1 class="text-foreground mb-2 text-base font-medium">Summaries landing on a loop</h1>
      <p class="text-muted-foreground mb-6 text-xs leading-5">
        A new summary arrives every {REPLAY_TICK_MS / 1000}s: the title cascades to its heading
        while the previous one settles, and the sentence list underneath grows with it.
      </p>
      <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
        <ReasoningGroupActivity parts={groupOf(replayParts)} isLast shimmer />
      </div>
    </div>
  </main>
</Story>
