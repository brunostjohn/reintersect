<script module lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { ChainPartItem } from "./chainGroups";
  import type { CodingToolPart, CommandOutput } from "./codingActivity";
  import type { CodingShowcaseGroup, CodingShowcaseItem } from "./codingShowcaseFixtures";
  import type { ChainPart, IndexedChainPart } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { HARNESS_CODING_FIXTURES } from "$lib/components/agents/harness/harnessShowcaseFixtures";
  import AgentDiffBlock from "./AgentDiffBlock.svelte";
  import BrowserGroupActivity from "./BrowserGroupActivity.svelte";
  import ChainItemDetailPlayground from "./ChainItemDetailPlayground.svelte";
  import CodingToolActivity from "./CodingToolActivity.svelte";
  import CommandActivity from "./CommandActivity.svelte";
  import CommandGroupActivity from "./CommandGroupActivity.svelte";
  import { groupCodingChainParts } from "./chainGroups";
  import { previewOf } from "./chainPreviewFixtures";
  import { getCodingToolPart } from "./codingActivity";
  import {
    codingChainParts,
    codingGroupShowcases,
    codingShowcaseGroups,
    commandControlsPart,
    LIVE_SETUP_CONVERSATION_IDS,
    liveSetupPart,
    liveSetupTasks,
    standaloneDiff,
    standaloneTerminalOutput,
  } from "./codingShowcaseFixtures";
  import ExplorationGroupActivity from "./ExplorationGroupActivity.svelte";
  import FileChangeGroupActivity from "./FileChangeGroupActivity.svelte";
  import ReadGroupActivity from "./ReadGroupActivity.svelte";
  import TerminalOutput from "./TerminalOutput.svelte";

  const PARTIAL_OUTPUTS: ReadonlyArray<CodingToolPart> = [
    {
      type: "tool-EditFile",
      toolCallId: "partial-file",
      state: "output-available",
      output: {
        summary: "Editing",
        changes: [undefined, {}, { path: "src/a.ts", status: "modified", patch: undefined }],
      },
    },
    {
      type: "tool-CommitChanges",
      toolCallId: "partial-commit",
      state: "output-available",
      output: {
        repository: "org/repo",
        sha: "123456789",
        message: "Update dashboard",
        files: [undefined, {}, { path: "src/a.ts" }],
      },
    },
    {
      type: "tool-CheckPullRequest",
      toolCallId: "partial-check",
      state: "output-available",
      output: {
        number: 1,
        url: "https://github.com/org/repo/pull/1",
        checks: {
          failing: [undefined, {}, { name: "build" }, { name: "test", conclusion: "failure" }],
        },
        reviews: {},
      },
    },
    {
      type: "tool-OpenRepository",
      toolCallId: "partial-setup",
      state: "output-available",
      preliminary: true,
      output: {
        repositoryId: "repo",
        fullName: "org/repo",
        setup: {
          taskId: "task",
          state: "running",
          steps: [undefined, {}, { command: "pnpm install" }],
        },
      },
    },
  ];

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Coding UI",
    parameters: {
      layout: "fullscreen",
    },
  });

  const groupsByTitle = new Map(codingShowcaseGroups.map((group) => [group.title, group]));

  const showcaseGroup = (title: string): CodingShowcaseGroup => {
    const group = groupsByTitle.get(title);
    if (!group) throw new Error(`Unknown showcase group: ${title}`);

    return group;
  };

  const shimmers = (item: CodingShowcaseItem) =>
    item.part.state === "input-streaming" ||
    item.part.state === "input-available" ||
    item.part.state === "approval-requested";

  const toIndexed = (parts: ReadonlyArray<CodingToolPart>): IndexedChainPart[] =>
    parts.map((part, partIndex) => ({ part: part as unknown as ChainPart, partIndex }));

  const toPreviews = (parts: ReadonlyArray<CodingToolPart>): IndexedChainPart[] =>
    toIndexed(parts).map(({ part, partIndex }) => ({
      part: previewOf(part, partIndex),
      partIndex,
    }));

  const codingPreview = (part: CodingToolPart) =>
    getCodingToolPart(previewOf(part as unknown as ChainPart)) ?? part;

  const asDetail = (part: CodingToolPart) => part as unknown as TranscriptPart;

  const showcasePart = (title: string, label: string) => {
    const item = showcaseGroup(title).items.find((entry) => entry.label === label);
    if (!item) throw new Error(`Unknown showcase item: ${title} / ${label}`);

    return item.part;
  };

  interface DetailShowcase {
    label: string;
    note: string;
    part: CodingToolPart;
    openKey: string;
  }

  const DETAIL_SHOWCASES: ReadonlyArray<DetailShowcase> = [
    {
      label: "Command",
      note: "The terminal output lives in the item detail",
      part: showcasePart("Commands", "Completed"),
      openKey: "step",
    },
    {
      label: "File change",
      note: "The patch lives in the item detail",
      part: showcasePart("File changes", "Edited"),
      openKey: "step/change-0",
    },
    {
      label: "Repository setup",
      note: "Each setup step's output lives in the item detail",
      part: showcasePart("Repository and delivery", "Set up"),
      openKey: "step",
    },
    {
      label: "Structured error",
      note: "The hashes and recovery guidance live in the item detail",
      part: showcasePart("Errors", "Stale file"),
      openKey: "step",
    },
  ];

  const noop = () => undefined;

  const DETACHED_COMMAND = "pnpm --filter @reintersect/dashboard test --watch";

  const detachedCommandPart: CodingToolPart = {
    type: "tool-RunCommand",
    state: "output-available",
    toolCallId: "showcase-detached-command",
    input: { command: DETACHED_COMMAND },
    output: {
      commandId: "showcase-detached-command",
      command: DETACHED_COMMAND,
      status: "running",
      startedAt: new Date(Date.now() - 95_000).toISOString(),
      output: " RUN  v3 dashboard\n Waiting for file changes...\n",
      detached: true,
    } satisfies CommandOutput,
  };

  const DEMO_TICK_MS = 1400;

  const HARNESS_GROUP: CodingShowcaseGroup = {
    title: "Claude Code and Codex",
    description:
      "Harness file and shell steps normalised into coding parts, from captured turns where possible. Shell commands are detached: their output is saved on the part and nothing is fetched.",
    items: HARNESS_CODING_FIXTURES,
  };
</script>

<script lang="ts">
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_COMPLETE, STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  const tasksFor = (args: unknown) => {
    if (typeof args !== "object" || args === null || !("conversationId" in args)) return [];

    return liveSetupTasks[String(args.conversationId) as keyof typeof liveSetupTasks] ?? [];
  };

  setQueryClientContext(new QueryClient());
  setContext(AUTH_CTX_KEY, STORY_ZERO_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: (_query: unknown, _refetch: () => void, _options: unknown, args: unknown) => ({
      current: tasksFor(args),
      details: STORY_COMPLETE,
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  const demoSequence = [
    ...(codingGroupShowcases.find(({ title }) => title === "Read run")?.parts ?? []),
    ...(codingGroupShowcases.find(({ title }) => title === "Edit run")?.parts ?? []),
  ];

  let demoCount = $state(1);

  $effect(() => {
    const timer = setInterval(() => {
      demoCount = demoCount >= demoSequence.length ? 1 : demoCount + 1;
    }, DEMO_TICK_MS);

    return () => clearInterval(timer);
  });

  const demoParts = $derived(demoSequence.slice(0, demoCount));
</script>

{#snippet showcaseItem(item: CodingShowcaseItem)}
  <article>
    <div class="mb-2 flex items-center justify-between gap-3">
      <h3 class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {item.label}
      </h3>
      {#if item.note}
        <span class="text-[11px] text-muted-foreground">{item.note}</span>
      {/if}
    </div>
    <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
      <CodingToolActivity part={item.part} partIndex={0} isLast shimmer={shimmers(item)} />
    </div>
  </article>
{/snippet}

{#snippet groupCard(group: CodingShowcaseGroup)}
  <section class="rounded-xl border border-border bg-card/40 p-5 sm:p-6">
    <div class="border-b border-border pb-4">
      <h2 class="text-base font-medium">{group.title}</h2>
      <p class="mt-1 text-xs leading-5 text-muted-foreground">{group.description}</p>
    </div>

    <div class="mt-5 space-y-5">
      {#each group.items as item (item.label)}
        {@render showcaseItem(item)}
      {/each}
    </div>
  </section>
{/snippet}

{#snippet groupPage(title: string)}
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-3xl">
        {@render groupCard(showcaseGroup(title))}
      </div>
    </main>
  </Tooltip.Provider>
{/snippet}

{#snippet chainPartRow(row: ChainPartItem, isLast: boolean)}
  {@const codingPart = getCodingToolPart(row.part)}
  {#if codingPart}
    <CodingToolActivity
      part={codingPart}
      partIndex={row.partIndex}
      {isLast}
      shimmer={codingPart.state === "input-streaming" || codingPart.state === "input-available"}
    />
  {/if}
{/snippet}

{#snippet chainItems(parts: ReadonlyArray<CodingToolPart>, previews = false)}
  {@const items = groupCodingChainParts(previews ? toPreviews(parts) : toIndexed(parts))}
  {#each items as item, index (item.kind === "part" ? item.partIndex : `${item.kind}-${item.partIndex}`)}
    {@const isLast = index === items.length - 1}
    {#if item.kind === "reads"}
      <ReadGroupActivity parts={item.parts} {isLast} shimmer={false} />
    {:else if item.kind === "mutations"}
      <FileChangeGroupActivity parts={item.parts} {isLast} shimmer={false} />
    {:else if item.kind === "exploration"}
      <ExplorationGroupActivity parts={item.parts} {isLast} shimmer={false} />
    {:else if item.kind === "commands"}
      <CommandGroupActivity parts={item.parts} {isLast} shimmer={false} />
    {:else if item.kind === "browser"}
      <BrowserGroupActivity parts={item.parts} {isLast} shimmer={false} />
    {:else}
      {@render chainPartRow(item, isLast)}
    {/if}
  {/each}
{/snippet}

{#snippet detailRow(entry: DetailShowcase, detail: "loading" | "error" | "loaded", open: boolean)}
  <article>
    <div class="mb-2 flex items-center justify-between gap-3">
      <h3 class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {entry.label}
      </h3>
      <span class="text-[11px] text-muted-foreground">{entry.note}</span>
    </div>
    <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
      <ChainItemDetailPlayground
        detail={detail === "loaded" ? asDetail(entry.part) : detail}
        openKey={open ? entry.openKey : undefined}
      >
        <CodingToolActivity
          part={codingPreview(entry.part)}
          partIndex={0}
          isLast
          shimmer={false}
          disclosureKey="step"
        />
      </ChainItemDetailPlayground>
    </div>
  </article>
{/snippet}

{#snippet detailPage(
  title: string,
  description: string,
  detail: "loading" | "error" | "loaded",
  open: boolean,
)}
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl space-y-8">
        <header>
          <h1 class="text-base font-medium">{title}</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
        </header>

        {#each DETAIL_SHOWCASES as entry (entry.label)}
          {@render detailRow(entry, detail, open)}
        {/each}
      </div>
    </main>
  </Tooltip.Provider>
{/snippet}

<Story name="All parts">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8 lg:px-12">
      <div class="mx-auto max-w-7xl">
        <header class="max-w-3xl">
          <p class="text-xs font-medium tracking-[0.16em] text-muted-foreground uppercase">
            Coding agent UI
          </p>
          <h1 class="mt-2 text-3xl font-semibold tracking-tight">Component showcase</h1>
          <p class="mt-3 text-sm leading-6 text-muted-foreground">
            Every coding part rendered from the example data in codingShowcaseFixtures.ts. Expand
            activity rows to inspect their diff, terminal, repository, commit, and pull-request
            details, or open one of the focused stories in the sidebar.
          </p>
        </header>

        <div class="mt-10 grid gap-6 xl:grid-cols-2">
          {#each codingShowcaseGroups as group (group.title)}
            {@render groupCard(group)}
          {/each}
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Files and search"> {@render groupPage("Files and search")} </Story>

<Story name="File changes"> {@render groupPage("File changes")} </Story>

<Story name="Commands"> {@render groupPage("Commands")} </Story>

<Story name="Repository and delivery"> {@render groupPage("Repository and delivery")} </Story>

<Story name="Errors"> {@render groupPage("Errors")} </Story>

<Story name="Browser"> {@render groupPage("Browser")} </Story>

<Story name="Retired tools"> {@render groupPage("Retired tools")} </Story>

<Story name="Claude Code and Codex">
  <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
    <div class="mx-auto max-w-3xl">{@render groupCard(HARNESS_GROUP)}</div>
  </main>
</Story>

<Story name="Conversation chain">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">A full run, end to end</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            Parts stacked the way a transcript renders them, grouped exactly as the chain renderer
            groups them, with the timeline rail connecting every step until the last.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          {@render chainItems(codingChainParts)}
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Grouped activity">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl space-y-8">
        <header>
          <h1 class="text-base font-medium">Grouped runs</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            Consecutive reads, file changes, and settled browser steps collapse into single
            expandable rows; failures stand alone and split the run.
          </p>
        </header>

        {#each codingGroupShowcases as showcase (showcase.title)}
          <article>
            <div class="mb-2 flex items-center justify-between gap-3">
              <h3 class="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {showcase.title}
              </h3>
              <span class="text-[11px] text-muted-foreground">{showcase.note}</span>
            </div>
            <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
              {@render chainItems(showcase.parts)}
            </div>
          </article>
        {/each}
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Grouped activity replay">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">Streaming replay</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            Parts land every {DEMO_TICK_MS / 1000}s on a loop — watch the read count climb and the
            pooled line totals pop as edits arrive.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          {@render chainItems(demoParts)}
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Async setup streaming">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">Setup running in the background</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            The tool call returned the moment the checkout existed. Expand the row to watch the
            setup task's own steps, their durations, and the elapsed time counting up from the task
            row.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          <CodingToolActivity
            part={liveSetupPart}
            partIndex={0}
            isLast
            shimmer={false}
            conversationId={LIVE_SETUP_CONVERSATION_IDS.running}
          />
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Async setup failed">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">Setup that failed after the call returned</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            The same part once its background task failed: the label flips, the duration freezes at
            the recorded run, and the card names the failing step with its output excerpt.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          <CodingToolActivity
            part={liveSetupPart}
            partIndex={0}
            isLast
            shimmer={false}
            conversationId={LIVE_SETUP_CONVERSATION_IDS.failed}
          />
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Command controls">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">Running command with controls</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            Expand the row to see the Send input and Stop controls and the live elapsed timer. Both
            buttons are wired to no-op handlers here, so nothing leaves the page.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          <CommandActivity
            part={commandControlsPart}
            partIndex={0}
            isLast
            shimmer={false}
            onStop={noop}
            onSendInput={noop}
          />
        </div>

        <header class="mt-10 mb-6">
          <h2 class="text-base font-medium">Detached command from Claude Code or Codex</h2>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            The command runs inside the agent's own session, so the row shows its saved output and
            the elapsed timer without Send input or Stop, even with handlers wired, and nothing is
            fetched for it.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          <CommandActivity
            part={detachedCommandPart}
            partIndex={1}
            isLast
            shimmer={false}
            onStop={noop}
            onSendInput={noop}
          />
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Renderers">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8 lg:px-12">
      <div class="mx-auto max-w-7xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">Renderers in isolation</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            The underlying Pierre diff and xterm surfaces without their activity-row wrappers.
          </p>
        </header>

        <div class="grid gap-6 xl:grid-cols-2">
          <article>
            <h3 class="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Unified diff
            </h3>
            <AgentDiffBlock patch={standaloneDiff} path="src/routes/+page.svelte" />
          </article>

          <article>
            <h3 class="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              ANSI terminal
            </h3>
            <div class="overflow-hidden rounded-lg border border-border">
              <TerminalOutput output={standaloneTerminalOutput} />
            </div>
          </article>
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Preview chain">
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-5 py-8 text-foreground sm:px-8">
      <div class="mx-auto max-w-2xl">
        <header class="mb-6">
          <h1 class="text-base font-medium">A full run rendered from previews</h1>
          <p class="mt-1 text-xs leading-5 text-muted-foreground">
            The same chain as the conversation story, built from slim item previews. Every row reads
            the same as the full parts, and the commit and pull request cards stay closed while
            their detail loads.
          </p>
        </header>

        <div class="rounded-lg border border-border/70 bg-background px-4 py-3">
          <ChainItemDetailPlayground detail="loading">
            {@render chainItems(codingChainParts, true)}
          </ChainItemDetailPlayground>
        </div>
      </div>
    </main>
  </Tooltip.Provider>
</Story>

<Story name="Preview collapsed">
  {@render detailPage(
    "Collapsed from previews",
    "Each row renders from its preview alone. Nothing is fetched until a row opens.",
    "loading",
    false,
  )}
</Story>

<Story name="Detail loading">
  {@render detailPage(
    "Opened while the detail loads",
    "Each row has been opened, but its detail has not arrived, so it keeps its collapsed height.",
    "loading",
    true,
  )}
</Story>

<Story name="Detail loaded">
  {@render detailPage(
    "Opened with the detail",
    "The detail arrived, so each row expands with its output, patch, setup steps, or error.",
    "loaded",
    true,
  )}
</Story>

<Story name="Detail error">
  {@render detailPage(
    "Detail failed to load",
    "The detail query failed, so each row stays collapsed instead of opening onto partial content.",
    "error",
    true,
  )}
</Story>

<Story name="Partial streamed outputs">
  <Tooltip.Provider>
    <div class="mx-auto max-w-2xl space-y-4 p-6">
      {#each PARTIAL_OUTPUTS as part, index (part.toolCallId)}
        <ChainItemDetailPlayground>
          <CodingToolActivity {part} partIndex={index} isLast shimmer={false} />
        </ChainItemDetailPlayground>
      {/each}
    </div>
  </Tooltip.Provider>
</Story>
