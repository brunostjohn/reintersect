<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import WorkspaceCodingAgents from "./WorkspaceCodingAgents.svelte";
  import WorkspaceMemorySummary from "./WorkspaceMemorySummary.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace agents memory",
    parameters: { layout: "fullscreen" },
  });

  type CodingProps = ComponentProps<typeof WorkspaceCodingAgents>;
  type SummaryProps = ComponentProps<typeof WorkspaceMemorySummary>;

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";
  const DAY_MS = 86_400_000;

  const NARRATIVE = [
    "This workspace is building Reintersect: a collaboration hub where teams discuss in circles, record decisions, and hand execution to shared agents.",
    "- Deploys go out from the dev branch; main only receives dev through the pr-flow deploy.",
    "- The dashboard reads through Zero, so aggregates that Zero cannot compute live on the backend.",
    "- Memory extras stay behind the memoryExtras flag until the workspace aggregates settle.",
  ].join("\n");

  const EMPTY_TOTALS = { contributorCount: 0, repositoryCount: 0, sessionCount: 0 };

  interface RepositoryOptions {
    readonly daysAgo: number;
    readonly fullName: string;
    readonly branchCount: number;
    readonly contributorCount: number;
    readonly hosts: CodingProps["repositories"][number]["hosts"];
  }

  const repository = ({
    daysAgo,
    fullName,
    branchCount,
    contributorCount,
    hosts,
  }: RepositoryOptions) => ({
    repositoryId: fullName,
    fullName,
    branchCount,
    sessionCount: hosts.reduce((total, host) => total + host.sessionCount, 0),
    contributorCount,
    lastActivityAt: Date.now() - daysAgo * DAY_MS,
    hosts,
  });

  const REPOSITORIES = [
    repository({
      daysAgo: 1,
      fullName: "reintersect/app",
      branchCount: 24,
      contributorCount: 4,
      hosts: [
        { host: "claudeCode", sessionCount: 48 },
        { host: "codex", sessionCount: 9 },
        { host: "cursor", sessionCount: 4 },
      ],
    }),
    repository({
      daysAgo: 3,
      fullName: "reintersect/agent-plugins",
      branchCount: 6,
      contributorCount: 2,
      hosts: [
        { host: "claudeCode", sessionCount: 11 },
        { host: "opencode", sessionCount: 3 },
      ],
    }),
    repository({
      daysAgo: 9,
      fullName: "reintersect/landing",
      branchCount: 1,
      contributorCount: 1,
      hosts: [{ host: "cursor", sessionCount: 3 }],
    }),
    repository({
      daysAgo: 40,
      fullName: "reintersect/infra",
      branchCount: 0,
      contributorCount: 1,
      hosts: [{ host: "other", sessionCount: 1 }],
    }),
  ];

  const MANY = [
    ...REPOSITORIES,
    ...["docs", "mobile", "desktop", "evals", "sdk", "design", "seeds"].map((name, index) =>
      repository({
        daysAgo: 12 + index,
        fullName: `reintersect/${name}`,
        branchCount: index + 1,
        contributorCount: 1,
        hosts: [{ host: "claudeCode", sessionCount: index + 2 }],
      }),
    ),
  ];

  const TOTALS = { contributorCount: 5, repositoryCount: 4, sessionCount: 79 };
  const MANY_TOTALS = { contributorCount: 6, repositoryCount: 11, sessionCount: 121 };
</script>

{#snippet memory(summary: SummaryProps, coding: CodingProps)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <div class="space-y-4">
        <WorkspaceMemorySummary {...summary} />
        <WorkspaceCodingAgents {...coding} />
      </div>
    </div>
  </div>
{/snippet}

{#snippet states(
  status: CodingProps["status"],
  summary: string,
  repositories: CodingProps["repositories"],
  totals: CodingProps["totals"],
)}
  {@render memory(
    {
      summary,
      updatedAt: summary.length > 0 ? Date.now() - DAY_MS : null,
      status,
      onretry: () => undefined,
    },
    { repositories, totals, status, onretry: () => undefined },
  )}
{/snippet}

<Story name="Loading">{@render states("loading", "", [], EMPTY_TOTALS)}</Story>

<Story name="Summary before counts">
  {@render memory(
    {
      summary: NARRATIVE,
      updatedAt: Date.now() - DAY_MS,
      status: "ready",
      onretry: () => undefined,
    },
    { repositories: [], totals: EMPTY_TOTALS, status: "loading", onretry: () => undefined },
  )}
</Story>

<Story name="Failed to load">{@render states("failed", "", [], EMPTY_TOTALS)}</Story>

<Story name="Nothing yet">{@render states("ready", "", [], EMPTY_TOTALS)}</Story>

<Story name="Populated">{@render states("ready", NARRATIVE, REPOSITORIES, TOTALS)}</Story>

<Story name="Many repositories"> {@render states("ready", NARRATIVE, MANY, MANY_TOTALS)} </Story>
