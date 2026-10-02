<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { ReasoningPart } from "./reasoningActivity";
  import type { ReasoningRunItem } from "./reasoningGroups";
  import type { PartByType } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import Reasoning from "./Reasoning.svelte";
  import ReasoningDetailStoryHost from "./ReasoningDetailStoryHost.svelte";
  import { reasoningFixture, reasoningPreviewFixture } from "./reasoningFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Reasoning row",
    parameters: { layout: "fullscreen" },
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const PROSE = `The terminal renders three stacked backgrounds and only one of them is mine to set.
The bundled stylesheet paints the viewport black, the viewport writes the theme background inline
onto the scrollable element, and the host div inherits whatever card it sits in.

That last one is counterintuitive enough that I want to write it down before I forget it.`;

  const FOLLOW_UP = `Checking the card surface next, because the overlay inherits it too.
If the overlay paints the card colour, the seam disappears without a second override.`;

  const run = (first: ReasoningPart, ...rest: ReadonlyArray<ReasoningPart>) =>
    Array.map(Array.prepend(rest, first), (part, partIndex) => ({ part, partIndex }));

  interface Block {
    title: string;
    note: string;
    parts: ReasoningRunItem["parts"];
    shimmer?: boolean;
  }

  const MOUNTED_AT = Date.now();

  const settledProse = reasoningFixture({
    text: PROSE,
    startedAt: MOUNTED_AT - 44_000,
    finishedAt: MOUNTED_AT - 20_000,
  });
  const settledFollowUp = reasoningFixture({
    text: FOLLOW_UP,
    startedAt: MOUNTED_AT - 20_000,
    finishedAt: MOUNTED_AT - 12_000,
  });

  const BLOCKS: Block[] = [
    {
      title: "Populated, prose with timing",
      note: "Claude's summarized thinking has no heading, so the settled row reads the time it took.",
      parts: run(settledProse),
    },
    {
      title: "Populated, prose without timing",
      note: "Rows persisted before timestamps existed fall back to a plain settled label.",
      parts: run(reasoningFixture({ text: PROSE })),
    },
    {
      title: "Populated, adjacent thoughts",
      note: "Two headingless parts in a row read as one thought, timed from the first start to the last finish, with one body.",
      parts: run(settledProse, settledFollowUp),
    },
    {
      title: "Empty, nothing has arrived",
      note: "The placeholder before the first delta. In the app a blank streaming part renders through the group row. Reasoning parts have no error state.",
      parts: run(reasoningFixture({ text: "", state: "streaming", startedAt: MOUNTED_AT })),
      shimmer: true,
    },
  ];

  interface PreviewBlock {
    title: string;
    note: string;
    conversationId: string;
    part: PartByType<"reasoning">;
    detail: "loading" | "error" | "loaded";
    opened: boolean;
  }

  const PREVIEW_BLOCKS: PreviewBlock[] = [
    {
      title: "Collapsed, from the preview",
      note: "A persisted thought arrives as a slim preview. The row labels itself from the preview's flags and timing, and nothing is fetched until it opens.",
      conversationId: "reasoning-preview-collapsed",
      part: settledProse,
      detail: "loaded",
      opened: false,
    },
    {
      title: "Expanded, detail loading",
      note: "The row was opened but its body has not synced yet, so it keeps its collapsed look and marks the trigger busy. No skeleton.",
      conversationId: "reasoning-preview-loading",
      part: settledProse,
      detail: "loading",
      opened: true,
    },
    {
      title: "Expanded, detail loaded",
      note: "Once the body lands the row opens onto the full text.",
      conversationId: "reasoning-preview-loaded",
      part: settledProse,
      detail: "loaded",
      opened: true,
    },
    {
      title: "Expanded, detail failed",
      note: "A failed body fetch leaves the row closed rather than opening onto nothing.",
      conversationId: "reasoning-preview-error",
      part: settledProse,
      detail: "error",
      opened: true,
    },
    {
      title: "Empty, nothing to fetch",
      note: "A persisted thought with no text is not expandable, so it never asks for a body.",
      conversationId: "reasoning-preview-empty",
      part: reasoningFixture({ text: "" }),
      detail: "loading",
      opened: false,
    },
  ];

  const detailOf = ({ detail, part }: PreviewBlock) => (detail === "loaded" ? part : detail);

  const mergedParts = run(
    reasoningPreviewFixture(settledProse),
    reasoningPreviewFixture(settledFollowUp),
  );
</script>

<script lang="ts">
  let nowMs = $state(Date.now());

  $effect(() => {
    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const streamingParts = run(
    reasoningFixture({
      text: [PROSE, PROSE, PROSE].join("\n\n"),
      state: "streaming",
      startedAt: MOUNTED_AT - 12_000,
    }),
  );
</script>

{#snippet card(title: string, note: string, body: Snippet)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{title}</h2>
    <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{note}</p>
    <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
      {@render body()}
    </div>
  </section>
{/snippet}

<Story name="States">
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-6 text-base font-medium">Reasoning row</h1>
        {#each BLOCKS as entry (entry.title)}
          {#snippet row()}
            <Reasoning parts={entry.parts} isLast shimmer={entry.shimmer ?? false} {nowMs} />
          {/snippet}
          {@render card(entry.title, entry.note, row)}
        {/each}
      </div>
    </main>
  </QueryClientProvider>
</Story>

<Story name="Loading, counting up">
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-2 text-base font-medium">A thought in progress</h1>
        <p class="text-muted-foreground mb-6 text-xs leading-5">
          The label counts up once a second from the part's start stamp. While the row is live the
          body is a height-capped peek of its last lines; click the row to see everything.
        </p>
        <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
          <Reasoning parts={streamingParts} isLast shimmer {nowMs} />
        </div>
      </div>
    </main>
  </QueryClientProvider>
</Story>

<Story name="From previews">
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-2 text-base font-medium">Persisted reasoning</h1>
        <p class="text-muted-foreground mb-6 text-xs leading-5">
          Chain items arrive as slim previews. Each row fetches its full body only when its own
          disclosure opens.
        </p>
        {#each PREVIEW_BLOCKS as entry (entry.title)}
          {#snippet row()}
            <ReasoningDetailStoryHost
              conversationId={entry.conversationId}
              details={{ 0: detailOf(entry) }}
              opened={entry.opened ? ["thought"] : []}
            >
              <Reasoning
                parts={run(reasoningPreviewFixture(entry.part))}
                isLast
                shimmer={false}
                disclosureKey="thought"
              />
            </ReasoningDetailStoryHost>
          {/snippet}
          {@render card(entry.title, entry.note, row)}
        {/each}
        {#snippet merged()}
          <ReasoningDetailStoryHost
            conversationId="reasoning-preview-merged"
            details={{ 0: settledProse, 1: settledFollowUp }}
            opened={["thought"]}
          >
            <Reasoning parts={mergedParts} isLast shimmer={false} disclosureKey="thought" />
          </ReasoningDetailStoryHost>
        {/snippet}
        {@render card(
          "Expanded, adjacent previews",
          "Two headingless previews render as one row and fetch both bodies before opening onto them as one text.",
          merged,
        )}
      </div>
    </main>
  </QueryClientProvider>
</Story>
