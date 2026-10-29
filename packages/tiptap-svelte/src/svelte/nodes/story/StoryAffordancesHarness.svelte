<script module lang="ts">
  import type { ReactiveQuery } from "#svelte/adapters/reactiveQuery.ts";
  import type { StoryAgentNoun, StoryBlockRun } from "./types.ts";
  import { getBaseExtensions } from "@reintersect/tiptap/isomorphic";
  import { getSchema } from "@tiptap/core";

  export type StoryAffordancesMode = "static" | "live" | "both";

  const AGENT_NOUN: StoryAgentNoun = {
    lower: "agent",
    lowerPlural: "agents",
    title: "Agent",
    titlePlural: "Agents",
    indefinite: "an agent",
  };

  const BASE_EXTENSIONS = getBaseExtensions({ type: "story" });
  const SCHEMA = getSchema(BASE_EXTENSIONS);
</script>

<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import { Render } from "@humanspeak/svelte-render";
  import { Node } from "@tiptap/pm/model";
  import { Record } from "effect";
  import { untrack } from "svelte";
  import { settledQuery } from "#svelte/adapters/reactiveQuery.ts";
  import { createTiptap } from "#svelte/editor/createTiptap.svelte.ts";
  import Tiptap from "#svelte/editor/Tiptap.svelte";
  import StoryBubblePanel from "#svelte/editor/ui/storyBubbleMenu/StoryBubblePanel.svelte";
  import { setCitationDataAdapter } from "#svelte/marks/provenance/citationAdapter.ts";
  import MessageRunGoneStub from "#svelte/nodes/story/messageRun/MessageRunGoneStub.svelte";
  import MessageRunStub from "#svelte/nodes/story/messageRun/MessageRunStub.svelte";
  import StoryLiveStub from "#svelte/nodes/story/storyLive/StoryLiveStub.svelte";
  import { renderToSvelteComponent } from "#svelte/staticRenderer/svelteStaticRenderer.ts";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { setStoryEditorAdapter } from "./adapter.ts";
  import { CITED_REPLY, GATE_CHOICES } from "./affordanceFixtures.ts";
  import { STORY_FIXTURE_GATE_LABELS } from "./storiesFixtures.ts";

  interface Props {
    content: JSONContent;
    mode?: StoryAffordancesMode;
    adapter?: boolean;
    ask?: boolean;
    runs?: Record.ReadonlyRecord<string, StoryBlockRun>;
    blocks?: boolean;
    goneRuns?: boolean;
    citations?: boolean;
    narrow?: boolean;
    editable?: boolean;
    select?: { readonly from: string; readonly to?: string };
  }

  const {
    content,
    mode = "both",
    adapter = true,
    ask = true,
    runs: initialRuns = {},
    blocks = false,
    goneRuns = false,
    citations = false,
    narrow = true,
    editable = true,
    select,
  }: Props = $props();

  const messageRunStub = untrack(() => (goneRuns ? MessageRunGoneStub : MessageRunStub));

  let runs = $state.raw(untrack(() => initialRuns));
  let log = $state.raw<ReadonlyArray<string>>([]);

  const record = (entry: string) => {
    log = [...log, entry];
  };

  const runFor = (blockId: () => string | null): ReactiveQuery<StoryBlockRun> => {
    const current = () => {
      const id = blockId();

      return id === null ? undefined : runs[id];
    };

    return {
      get current() {
        return current();
      },
      get status() {
        return current() === undefined ? "notFound" : "complete";
      },
      stale: false,
      error: undefined,
      details: { source: "static" },
    };
  };

  if (untrack(() => adapter)) {
    setStoryEditorAdapter({
      storyId: "story-mobile-launch",
      audienceLabel: "Acme",
      useGateLabel: (gate) => settledQuery(STORY_FIXTURE_GATE_LABELS[gate()]),
      agentNoun: AGENT_NOUN,
      liveBlock: untrack(() => blocks) ? StoryLiveStub : undefined,
      messageRun: untrack(() => blocks) ? messageRunStub : undefined,
      ask: untrack(() => ask)
        ? (input) => {
            record(`ask ${input.blockId} "${input.prompt}" ${input.gate ?? "audience"}`);
            runs = { ...runs, [input.blockId]: { runId: `run-${log.length}`, state: "queued" } };
          }
        : undefined,
      retry: untrack(() => ask)
        ? ({ runId }) => {
            record(`retry ${runId}`);
            runs = Record.map(
              runs,
              (run): StoryBlockRun => (run.runId === runId ? { runId, state: "queued" } : run),
            );
          }
        : undefined,
      runFor,
      steer: ({ anchor, instruction, gate }) =>
        record(`steer "${anchor.exact}" "${instruction}" ${gate ?? "audience"}`),
      react: ({ anchor, emoji, gate }) =>
        record(`react ${emoji} "${anchor.exact}" ${gate ?? "audience"}`),
      narrowGate: untrack(() => narrow)
        ? ({ gate, blockIds, ranges }) =>
            record(
              `narrow ${gate} blocks [${blockIds.join(", ")}] ranges [${ranges
                .map(({ blockId, anchor }) => `${blockId} "${anchor.exact}"`)
                .join(", ")}]`,
            )
        : undefined,
      useGateChoices: untrack(() => narrow) ? () => settledQuery(GATE_CHOICES) : undefined,
    });
  }

  if (untrack(() => citations)) {
    setCitationDataAdapter({ useCitationSource: () => settledQuery(CITED_REPLY) });
  }

  const tiptap = createTiptap({
    type: "story",
    content: untrack(() => content),
    editable: untrack(() => editable),
  });

  const textStart = (doc: Node, needle: string) => {
    const starts: number[] = [];

    doc.descendants((node, pos) => {
      const index = node.isText ? (node.text ?? "").indexOf(needle) : -1;

      if (index >= 0) starts.push(pos + index);
    });

    return starts.at(0);
  };

  $effect(() => {
    if (!(tiptap.isAttached && select)) return;

    const { doc } = tiptap.editor.state;
    const target = untrack(() => select);
    const end = target.to ?? target.from;
    const from = textStart(doc, target.from);
    const to = textStart(doc, end);

    if (from === undefined || to === undefined) return;

    untrack(() => tiptap.editor.commands.setTextSelection({ from, to: to + end.length }));
  });

  const renderer = $derived(
    renderToSvelteComponent({
      content: Node.fromJSON(SCHEMA, content),
      extensions: BASE_EXTENSIONS,
    }),
  );
</script>

<div class="flex w-full max-w-2xl flex-col gap-8 bg-background p-6 pt-12 text-base text-foreground">
  {#if mode !== "live"}
    <section class="flex flex-col gap-2">
      {#if mode === "both"}
        <p class="m-0 text-xs font-medium text-muted-foreground">Static first paint</p>
      {/if}
      <div class={tiptapContentClass({ contentType: "story" })}><Render of={renderer} /></div>
    </section>
  {/if}

  {#if mode !== "static"}
    <section class="flex flex-col gap-2">
      {#if mode === "both"}
        <p class="m-0 text-xs font-medium text-muted-foreground">Live editor</p>
      {/if}
      <Tiptap controller={tiptap} />
    </section>
  {/if}

  {#if select && tiptap.isAttached}
    <section class="flex flex-col items-start gap-2">
      <p class="m-0 text-xs font-medium text-muted-foreground">Bubble menu for the selection</p>
      <StoryBubblePanel editor={tiptap.editor} />
    </section>
  {/if}

  {#if log.length > 0}
    <ol class="m-0 list-none p-0 font-mono text-xs text-muted-foreground">
      {#each log as entry, index (index)}
        <li>{entry}</li>
      {/each}
    </ol>
  {/if}
</div>
