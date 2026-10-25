<script module lang="ts">
  import type {
    AgentChatReveal,
    NudgeDisplay,
    PaneDisplay,
    RunDisplay,
    TextStream,
  } from "$lib/components/replica/types";
  import { SETTLED_STREAM } from "$lib/components/replica/base/stream";
  import {
    CONVERSATIONS,
    HINT,
    NUDGE,
    PEOPLE,
    PRODUCT_MESSAGES,
    REFERENCES,
    SHEET,
  } from "$lib/story/fixtures";

  const ELAPSED_MS = 1400;

  const OPENING_STREAMING: TextStream = { elapsedMs: 700, durationMs: 1000 };

  const LAYOUTS = [
    { name: "desktop", compact: false },
    { name: "compact", compact: true },
  ] as const;

  const HINTS = [
    { name: "appearing", progress: 0.5, clamped: false },
    { name: "shown", progress: 1, clamped: false },
    { name: "clamped", progress: 1, clamped: true },
  ];

  const SHEET_DIALOGS = [
    { name: "opening", progress: 0.5, activeSheet: SHEET.sheets[0] },
    { name: "steps", progress: 1, activeSheet: SHEET.sheets[0] },
    { name: "raw", progress: 1, activeSheet: SHEET.sheets[1] },
  ];

  const NUDGES: readonly { name: string; display: NudgeDisplay }[] = [
    { name: "arriving", display: { nudge: NUDGE, progress: 0.5, phase: "offer" } },
    { name: "offer", display: { nudge: NUDGE, progress: 1, phase: "offer" } },
    {
      name: "writing, crossfading",
      display: { nudge: NUDGE, progress: 1, phase: "writing", writingProgress: 0.5 },
    },
    { name: "writing", display: { nudge: NUDGE, progress: 1, phase: "writing" } },
  ];

  const RUNS: readonly { name: string; display: RunDisplay }[] = [
    { name: "starting", display: { status: "starting", elapsed: "1s", beam: 1 } },
    { name: "reading", display: { status: "reading", elapsed: "42s", beam: 0.7 } },
    { name: "done", display: { status: "done", elapsed: "", beam: 0, age: "6 minutes ago" } },
  ];

  const DECISION_STATES = [
    { name: "collapsed", expanded: 0, provenance: 0 },
    { name: "expanding", expanded: 0.5, provenance: 0 },
    { name: "expanded", expanded: 1, provenance: 0 },
    { name: "provenance", expanded: 1, provenance: 1 },
  ];

  const PANE_PEOPLE = [PEOPLE.maya, PEOPLE.leo, PEOPLE.sam];

  const PANES: readonly { name: string; display: PaneDisplay }[] = [
    {
      name: "agreed",
      display: {
        conversation: CONVERSATIONS.checklist,
        phase: "agreed",
        progress: 1,
        decision: null,
      },
    },
    {
      name: "decided",
      display: {
        conversation: CONVERSATIONS.checklist,
        phase: "decided",
        progress: 1,
        decision: { progress: 1, expanded: 0, provenance: 0 },
      },
    },
    {
      name: "expanded with provenance",
      display: {
        conversation: CONVERSATIONS.checklist,
        phase: "decided",
        progress: 1,
        decision: { progress: 1, expanded: 1, provenance: 1 },
      },
    },
  ];

  interface AgentGalleryState {
    name: string;
    reveal: AgentChatReveal;
    chainOpen: number;
    elapsedMs: number;
  }

  const AGENT_STATES: readonly AgentGalleryState[] = [
    {
      name: "opening",
      reveal: {
        opening: OPENING_STREAMING,
        activities: [0, 0, 0, 0],
        teammates: [0, 0],
        reaction: 0,
        result: 0,
      },
      chainOpen: 0,
      elapsedMs: 900,
    },
    {
      name: "working, collapsed",
      reveal: {
        opening: SETTLED_STREAM,
        activities: [1, 0, 0, 0],
        teammates: [0, 0],
        reaction: 0,
        result: 0,
      },
      chainOpen: 0,
      elapsedMs: 2600,
    },
    {
      name: "working, expanded",
      reveal: {
        opening: SETTLED_STREAM,
        activities: [1, 1, 1, 0.5],
        teammates: [0, 0],
        reaction: 0,
        result: 0,
      },
      chainOpen: 1,
      elapsedMs: 3400,
    },
    {
      name: "teammates",
      reveal: {
        opening: SETTLED_STREAM,
        activities: [1, 1, 1, 1],
        teammates: [1, 1],
        reaction: 1,
        result: 0,
      },
      chainOpen: 1,
      elapsedMs: 6200,
    },
    {
      name: "settled",
      reveal: {
        opening: SETTLED_STREAM,
        activities: [1, 1, 1, 1],
        teammates: [1, 1],
        reaction: 1,
        result: 1,
      },
      chainOpen: 0,
      elapsedMs: 8000,
    },
  ];
</script>

<script lang="ts">
  import AgentChat from "$lib/components/replica/agent/AgentChat.svelte";
  import FileCard from "$lib/components/replica/files/FileCard.svelte";
  import SheetDialog from "$lib/components/replica/files/SheetDialog.svelte";
  import AgreedNudge from "$lib/components/replica/machine/AgreedNudge.svelte";
  import ReplyHint from "$lib/components/replica/machine/ReplyHint.svelte";
  import RunCard from "$lib/components/replica/machine/RunCard.svelte";
  import ConversationPane from "$lib/components/replica/pane/ConversationPane.svelte";
  import DecisionCard from "$lib/components/replica/pane/DecisionCard.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import PullRequestCard from "$lib/components/replica/references/PullRequestCard.svelte";
  import ReferenceChip from "$lib/components/replica/references/ReferenceChip.svelte";
  import ReferenceHoverCard from "$lib/components/replica/references/ReferenceHoverCard.svelte";
  import { DECISION, PULL_REQUEST, RUN } from "$lib/story/fixtures";
</script>

<div class="flex flex-col gap-16 p-8 text-sm text-zinc-300">
  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">ReplyHint</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each HINTS as hint (hint.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {hint.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={["p-4", layout.compact ? "w-[300px]" : "w-[640px]"]}>
                <ReplyHint hint={HINT} progress={hint.progress} clamped={hint.clamped} />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">FileCard</h2>
    <div class="flex flex-wrap items-start gap-6">
      {#each [false, true] as ready (ready)}
        <figure class="flex flex-col gap-2">
          <figcaption>{ready ? "ready" : "loading"}</figcaption>
          <ReplicaRoot compact={false}>
            <div class="p-4"><FileCard sheet={SHEET} {ready} /></div>
          </ReplicaRoot>
        </figure>
      {/each}
    </div>
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">SheetDialog</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each SHEET_DIALOGS as dialog (dialog.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {dialog.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div
                class={["relative", layout.compact ? "h-[600px] w-[390px]" : "h-[772px] w-[992px]"]}
              >
                <SheetDialog
                  sheet={SHEET}
                  progress={dialog.progress}
                  activeSheet={dialog.activeSheet}
                  compact={layout.compact}
                />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">AgreedNudge</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each NUDGES as nudge (nudge.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {nudge.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={["py-4", layout.compact ? "w-[390px]" : "w-[768px]"]}>
                <AgreedNudge display={nudge.display} elapsedMs={ELAPSED_MS} />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">RunCard</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each RUNS as run (run.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {run.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={["p-6", layout.compact ? "w-[310px]" : "w-[680px]"]}>
                <RunCard run={RUN} display={run.display} elapsedMs={ELAPSED_MS} />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">DecisionCard</h2>
    <div class="flex flex-wrap items-start gap-6">
      {#each DECISION_STATES as state (state.name)}
        <figure class="flex flex-col gap-2">
          <figcaption>{state.name}</figcaption>
          <ReplicaRoot compact={false}>
            <div class="w-[420px] p-4 pb-48">
              <DecisionCard
                decision={DECISION}
                expanded={state.expanded}
                provenance={state.provenance}
                viewer="maya"
                conversationTitle={CONVERSATIONS.checklist.title}
              />
            </div>
          </ReplicaRoot>
        </figure>
      {/each}
    </div>
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">ConversationPane</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each PANES as pane (pane.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {pane.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={layout.compact ? "h-[700px] w-[390px]" : "h-[772px] w-[446px]"}>
                <ConversationPane
                  display={pane.display}
                  people={PANE_PEOPLE}
                  compact={layout.compact}
                  viewer="maya"
                />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">AgentChat</h2>
    {#each LAYOUTS as layout (layout.name)}
      <div class="flex flex-wrap items-start gap-6">
        {#each AGENT_STATES as agent (agent.name)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, {agent.name}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={layout.compact ? "h-[700px] w-[390px]" : "h-[772px] w-[992px]"}>
                <AgentChat
                  run={RUN}
                  reveal={agent.reveal}
                  chainOpen={agent.chainOpen}
                  elapsedMs={agent.elapsedMs}
                  compact={layout.compact}
                />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      </div>
    {/each}
  </section>

  <section class="flex flex-col gap-4">
    <h2 class="text-lg font-semibold text-zinc-100">References</h2>
    <div class="flex flex-wrap items-start gap-6">
      <figure class="flex flex-col gap-2">
        <figcaption>chips, decision hovered</figcaption>
        <ReplicaRoot compact={false}>
          <div class="w-[640px] p-4 pb-64">
            <p class="leading-[1.5]">
              {#each PRODUCT_MESSAGES.because.body as segment, index (index)}
                {#if segment.kind === "reference"}
                  <ReferenceChip
                    reference={REFERENCES[segment.reference]}
                    hover={segment.reference === "decision" ? 1 : 0}
                  />
                {:else if segment.kind === "text"}
                  {segment.text}
                {/if}
              {/each}
            </p>
            <p class="mt-3 leading-[1.5]"><ReferenceChip reference={REFERENCES.pullRequest} /></p>
          </div>
        </ReplicaRoot>
      </figure>

      {#each [REFERENCES.decision, REFERENCES.dropOff] as reference (reference.id)}
        <figure class="flex flex-col gap-2">
          <figcaption>hover card, {reference.id}</figcaption>
          <ReplicaRoot compact={false}>
            <div class="p-4"><ReferenceHoverCard {reference} progress={1} /></div>
          </ReplicaRoot>
        </figure>
      {/each}

      {#each LAYOUTS as layout (layout.name)}
        {#each [0.5, 1] as progress (progress)}
          <figure class="flex flex-col gap-2">
            <figcaption>{layout.name}, pull request {progress}</figcaption>
            <ReplicaRoot compact={layout.compact}>
              <div class={["px-4", layout.compact ? "w-[310px]" : "w-[640px]"]}>
                <PullRequestCard pullRequest={PULL_REQUEST} {progress} />
              </div>
            </ReplicaRoot>
          </figure>
        {/each}
      {/each}
    </div>
  </section>
</div>
