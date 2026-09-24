<script module lang="ts">
  import type { RepositorySetupStep as SetupStep } from "./codingActivity";
  import type { RepositoryMemoryCard } from "./repositoryMemoryCardQuery";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChainStep from "./ChainStep.svelte";
  import { subjectSegment, textSegment } from "./codingLabels";
  import PartActivity from "./PartActivity.svelte";
  import RepositoryMemoryCardBlock from "./RepositoryMemoryCardBlock.svelte";
  import RepositorySetupStep from "./RepositorySetupStep.svelte";
  import { ELLIPSIS } from "./sentence";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Repository memory",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px] pl-7";
  const CHAIN_COLUMN = "mx-auto w-full max-w-[704px]";
  const DAY_MS = 86_400_000;
  const FULL_NAME = "reintersect/dashboard";
  const BRANCH = "reintersect/memory-extras";

  const daysAgo = (days: number) => Date.now() - days * DAY_MS;

  const NARRATIVE =
    "The dashboard is a SvelteKit SPA where every read goes through Zero. Settings pages live under the workspace shell, and the agents work in a sandboxed checkout of this repository.";

  const FACTS = [
    {
      memoryId: "memory-decision",
      text: "New settings surfaces ship with a Storybook story before they reach the app",
      kind: "decision" as const,
      recordedOn: daysAgo(3),
      permalink: "/circles/design-systems/posts/storybook-first",
    },
    {
      memoryId: "memory-knowledge",
      text: "Zero queries live in packages/zero and the Svelte bindings in packages/zero-svelte",
      kind: "knowledge" as const,
      recordedOn: daysAgo(21),
      permalink: null,
    },
    {
      memoryId: "memory-work-state",
      text: "Fabia is rewriting the composer while the mobile shell is paused",
      kind: "work_state" as const,
      recordedOn: daysAgo(1),
      permalink: "/circles/design-systems/posts/composer-rewrite",
    },
  ];

  const LAST_CHANGE = {
    text: "Render Linear team colors in the circle connectors list",
    permalink: "https://github.com/reintersect/dashboard/pull/1579",
  };

  const FULL: RepositoryMemoryCard = {
    enabled: true,
    narrative: NARRATIVE,
    facts: FACTS,
    lastChange: LAST_CHANGE,
  };

  const NARRATIVE_ONLY: RepositoryMemoryCard = {
    enabled: true,
    narrative: NARRATIVE,
    facts: [],
    lastChange: null,
  };

  const FACTS_ONLY: RepositoryMemoryCard = {
    enabled: true,
    narrative: null,
    facts: FACTS,
    lastChange: null,
  };

  const EMPTY: RepositoryMemoryCard = {
    enabled: true,
    narrative: null,
    facts: [],
    lastChange: null,
  };

  const OPENED_ACTIVITY = {
    icon: { type: "github" },
    label: `Opened ${FULL_NAME}.`,
    labelParts: [textSegment("Opened "), subjectSegment(FULL_NAME), textSegment(".")],
  } as const;

  const SET_UP_ACTIVITY = {
    icon: { type: "github" },
    label: `Set up ${FULL_NAME}.`,
    labelParts: [textSegment("Set up "), subjectSegment(FULL_NAME), textSegment(".")],
  } as const;

  const PLANNING_ACTIVITY = {
    icon: { type: "brain" },
    label: `Planning parallel repository and memory searches${ELLIPSIS}`,
  } as const;

  const SETUP_STEPS: ReadonlyArray<SetupStep> = [
    { command: "pnpm install --frozen-lockfile", output: "Done in 24.1s\n", state: "completed" },
    {
      command: "pnpm --filter @reintersect/dashboard test",
      output: "FAIL src/lib/components/agents/parts/CodingToolActivity.svelte.test.ts\n",
      state: "failed",
    },
  ];
</script>

<script lang="ts">
  let openedOpen = $state(true);
  let setUpOpen = $state(true);
</script>

{#snippet repositoryDetail(duration: string, steps: ReadonlyArray<SetupStep>)}
  <div data-repository-setup class="rounded-md border bg-muted/30 px-3 py-2 text-xs">
    <div class="flex items-center gap-2">
      <p class="min-w-0 flex-1 truncate font-medium text-foreground">{FULL_NAME}</p>
      <span
        class="shrink-0 rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground"
      >
        {duration}
      </span>
    </div>
    <p class="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{BRANCH}</p>

    {#if steps.length > 0}
      <div class="mt-2 space-y-1">
        {#each steps as step (step.command)}
          <RepositorySetupStep {step} />
        {/each}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet openedDetail()}
  {@render repositoryDetail("4.2s", [])}
{/snippet}

{#snippet setUpDetail()}
  {@render repositoryDetail("41.9s", SETUP_STEPS)}
{/snippet}

{#snippet memoryCard()}
  <RepositoryMemoryCardBlock
    repositoryId="repository-chain"
    fullName={FULL_NAME}
    card={FULL}
    ready
  />
{/snippet}

<Story name="Loading, nothing shown yet">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-loading"
        fullName={FULL_NAME}
        card={null}
        ready={false}
      />
    </div>
  </div>
</Story>

<Story name="Failed to load">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-failed"
        fullName={FULL_NAME}
        card={null}
        ready={false}
      />
    </div>
  </div>
</Story>

<Story name="Nothing remembered">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-empty"
        fullName={FULL_NAME}
        card={EMPTY}
        ready
      />
    </div>
  </div>
</Story>

<Story name="Narrative only">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-narrative"
        fullName={FULL_NAME}
        card={NARRATIVE_ONLY}
        ready
      />
    </div>
  </div>
</Story>

<Story name="Facts only">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-facts"
        fullName={FULL_NAME}
        card={FACTS_ONLY}
        ready
      />
    </div>
  </div>
</Story>

<Story name="Narrative, facts and last change">
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryMemoryCardBlock
        repositoryId="repository-full"
        fullName={FULL_NAME}
        card={FULL}
        ready
      />
    </div>
  </div>
</Story>

<Story name="Under an opened repository (setup running)">
  <div class={FRAME}>
    <div class={CHAIN_COLUMN}>
      <ChainStep
        expandable
        detail={openedDetail}
        open={openedOpen}
        onOpenChange={(next) => (openedOpen = next)}
        trailing={memoryCard}
      >
        <PartActivity activity={OPENED_ACTIVITY} shimmer={false} />
      </ChainStep>

      <ChainStep isLast>
        <PartActivity activity={PLANNING_ACTIVITY} shimmer={false} />
      </ChainStep>
    </div>
  </div>
</Story>

<Story name="Under a set up repository">
  <div class={FRAME}>
    <div class={CHAIN_COLUMN}>
      <ChainStep
        isLast
        expandable
        detail={setUpDetail}
        open={setUpOpen}
        onOpenChange={(next) => (setUpOpen = next)}
        trailing={memoryCard}
      >
        <PartActivity activity={SET_UP_ACTIVITY} shimmer={false} />
      </ChainStep>
    </div>
  </div>
</Story>
