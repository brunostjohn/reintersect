<script module lang="ts">
  import type { ConnectorImportRow, WorkspaceGithubRepository } from "./connectorRows";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import RepositoryList from "./RepositoryList.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connectors",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "min-h-screen bg-background p-6 text-foreground sm:p-10";
  const COLUMN = "mx-auto w-full max-w-[704px]";

  const REPOSITORIES = [
    { id: 1, fullName: "reintersect/dashboard", defaultBranch: "main", private: true },
    { id: 2, fullName: "reintersect/backend", defaultBranch: "main", private: true },
    { id: 3, fullName: "reintersect/sdk", defaultBranch: "main", private: false },
    { id: 4, fullName: "reintersect/docs", defaultBranch: "main", private: false },
    { id: 5, fullName: "reintersect/zero-virtual", defaultBranch: "trunk", private: true },
    {
      id: 6,
      fullName: "reintersect/landing-site-experiments-and-prototypes",
      defaultBranch: "main",
      private: true,
    },
    { id: 7, fullName: "dogpatch-labs/founders-portal", defaultBranch: "develop", private: false },
  ];

  const MANY_REPOSITORIES = [
    ...REPOSITORIES,
    { id: 8, fullName: "reintersect/desktop", defaultBranch: "main", private: true },
    { id: 9, fullName: "reintersect/mobile", defaultBranch: "main", private: true },
    { id: 10, fullName: "reintersect/infrastructure", defaultBranch: "main", private: true },
    { id: 11, fullName: "reintersect/design-tokens", defaultBranch: "main", private: false },
    { id: 12, fullName: "reintersect/status-page", defaultBranch: "main", private: false },
  ];

  const NONE = new Set<string>();
  const ONE_LINKED = new Set(["1"]);
  const TWO_LINKED = new Set(["1", "3"]);
  const MIXED_LINKED = new Set(["1", "3", "5"]);
  const MANY_LINKED = new Set(["9", "11"]);
  const WORKSPACE_LINKED = new Set(["2"]);

  const DAY_MS = 24 * 60 * 60 * 1000;
  const CREATED_AT = Date.UTC(2026, 8, 17, 9, 0, 0);

  interface LinkStateOptions {
    readonly linked: ReadonlySet<string>;
    readonly everyone?: ReadonlySet<string>;
    readonly commentBack?: boolean;
  }

  interface ImportOptions {
    readonly status: ConnectorImportRow["status"];
    readonly imported?: number;
    readonly error?: string | null;
    readonly sinceDays?: number;
  }

  interface ListOptions {
    readonly repositories?: readonly WorkspaceGithubRepository[];
    readonly linkedIds?: ReadonlySet<string>;
    readonly link?: LinkStateOptions;
    readonly status?: "loading" | "failed" | "ready";
    readonly pendingId?: string;
    readonly importing?: ImportOptions;
  }

  const linkStateFor =
    ({ linked, everyone = NONE, commentBack = true }: LinkStateOptions) =>
    (externalId: string) => ({
      linked: linked.has(externalId),
      everyone: everyone.has(externalId),
      commentBack,
    });

  const importFor =
    ({ status, imported = 0, error = null, sinceDays = 90 }: ImportOptions) =>
    (externalId: string): ConnectorImportRow | undefined =>
      TWO_LINKED.has(externalId)
        ? {
            id: `import-${externalId}`,
            organizationId: "org-acme",
            provider: "Github",
            externalId,
            teamId: "circle-platform",
            sinceAt: CREATED_AT - sinceDays * DAY_MS,
            status,
            imported,
            total: null,
            runId: `run-${externalId}`,
            cursor: null,
            error,
            startedAt: CREATED_AT,
            finishedAt: status === "running" || status === "pending" ? null : CREATED_AT,
            createdAt: CREATED_AT,
            updatedAt: CREATED_AT,
          }
        : undefined;
</script>

{#snippet list(options: ListOptions)}
  <div class={FRAME}>
    <div class={COLUMN}>
      <RepositoryList
        repositories={options.repositories ?? REPOSITORIES}
        linkedRepositoryIds={options.linkedIds ?? options.link?.linked ?? NONE}
        isPending={(externalId) => externalId === options.pendingId}
        status={options.status ?? "ready"}
        linkScope="circle"
        linkState={linkStateFor(options.link ?? { linked: NONE })}
        importFor={options.importing === undefined
          ? () => undefined
          : importFor(options.importing)}
        historyDays={90}
        paid
        ontoggle={() => undefined}
        oncommentback={() => undefined}
        onhistorydays={() => undefined}
        onretry={() => undefined}
      />
    </div>
  </div>
{/snippet}

<Story name="Repositories loading">{@render list({ status: "loading" })}</Story>

<Story name="Repositories failed to load">{@render list({ status: "failed" })}</Story>

<Story name="No repositories">{@render list({ repositories: [] })}</Story>

<Story name="No repositories linked">{@render list({})}</Story>

<Story name="Two repositories linked">{@render list({ link: { linked: TWO_LINKED } })}</Story>

<Story name="One repository saving">
  {@render list({ link: { linked: ONE_LINKED }, pendingId: "2" })}
</Story>

<Story name="Many repositories">
  {@render list({ repositories: MANY_REPOSITORIES, link: { linked: MANY_LINKED } })}
</Story>

<Story name="Repository linked for everyone">
  {@render list({ link: { linked: ONE_LINKED, everyone: WORKSPACE_LINKED } })}
</Story>

<Story name="Repository comment back off">
  {@render list({ link: { linked: TWO_LINKED, commentBack: false } })}
</Story>

<Story name="Repositories importing">
  {@render list({ link: { linked: TWO_LINKED }, importing: { status: "running", imported: 17 } })}
</Story>

<Story name="Repositories imported">
  {@render list({ link: { linked: TWO_LINKED }, importing: { status: "done", imported: 64 } })}
</Story>

<Story name="Repositories with and without imports">
  {@render list({
    link: { linked: MIXED_LINKED },
    importing: { status: "done", imported: 46, sinceDays: 30 },
  })}
</Story>

<Story name="Repository history needs a paid plan">
  {@render list({ link: { linked: TWO_LINKED }, importing: { status: "skipped_unpaid" } })}
</Story>

<Story name="Repository import failed">
  {@render list({
    link: { linked: TWO_LINKED },
    importing: { status: "failed", imported: 3, error: "not_connected" },
  })}
</Story>
