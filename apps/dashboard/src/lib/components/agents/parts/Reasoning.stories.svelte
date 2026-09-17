<script module lang="ts">
  import type { PartByType } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import Reasoning from "./Reasoning.svelte";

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

  interface ReasoningFixture {
    text: string;
    state: "streaming" | "done";
    startedAt?: number;
    finishedAt?: number;
  }

  const part = (fixture: ReasoningFixture): PartByType<"reasoning"> => ({
    type: "reasoning",
    ...fixture,
  });

  interface Block {
    title: string;
    note: string;
    part: PartByType<"reasoning">;
    shimmer?: boolean;
  }

  const MOUNTED_AT = Date.now();

  const BLOCKS: Block[] = [
    {
      title: "Populated, prose with timing",
      note: "Claude's summarized thinking has no heading, so the settled row reads the time it took.",
      part: part({
        text: PROSE,
        state: "done",
        startedAt: MOUNTED_AT - 44_000,
        finishedAt: MOUNTED_AT - 20_000,
      }),
    },
    {
      title: "Populated, prose without timing",
      note: "Rows persisted before timestamps existed fall back to a plain settled label.",
      part: part({ text: PROSE, state: "done" }),
    },
    {
      title: "Empty, nothing has arrived",
      note: "The placeholder before the first delta. In the app a blank streaming part renders through the group row. Reasoning parts have no error state.",
      part: part({ text: "", state: "streaming", startedAt: MOUNTED_AT }),
      shimmer: true,
    },
  ];
</script>

<script lang="ts">
  let nowMs = $state(Date.now());

  $effect(() => {
    const timer = setInterval(() => (nowMs = Date.now()), 1000);

    return () => clearInterval(timer);
  });

  const streamingPart = part({
    text: [PROSE, PROSE, PROSE].join("\n\n"),
    state: "streaming",
    startedAt: MOUNTED_AT - 12_000,
  });
</script>

{#snippet card(entry: Block)}
  <section class="mb-8">
    <h2 class="text-foreground text-xs font-medium tracking-wide uppercase">{entry.title}</h2>
    <p class="text-muted-foreground mt-1 mb-3 text-xs leading-5">{entry.note}</p>
    <div class="border-border/70 bg-background rounded-lg border px-4 py-3">
      <Reasoning part={entry.part} isLast shimmer={entry.shimmer ?? false} {nowMs} />
    </div>
  </section>
{/snippet}

<Story name="States">
  <QueryClientProvider client={queryClient}>
    <main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
      <div class="mx-auto max-w-2xl">
        <h1 class="text-foreground mb-6 text-base font-medium">Reasoning row</h1>
        {#each BLOCKS as entry (entry.title)}
          {@render card(entry)}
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
          <Reasoning part={streamingPart} isLast shimmer {nowMs} />
        </div>
      </div>
    </main>
  </QueryClientProvider>
</Story>
