<script lang="ts">
  import type { ConnectorLinkListChrome } from "./ConnectorLinkList.svelte";
  import type {
    ConnectorImportRow,
    ConnectorLinkState,
    WorkspaceGithubRepository,
  } from "./connectorRows";
  import Lock from "@lucide/svelte/icons/lock";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import ConnectorLinkList from "./ConnectorLinkList.svelte";
  import { orderByName } from "./connectorRows";

  interface Props extends ConnectorLinkListChrome {
    repositories: readonly WorkspaceGithubRepository[];
    linkedRepositoryIds: ReadonlySet<string>;
    linkScope: "circle" | "workspace";
    linkState: (externalId: string) => ConnectorLinkState;
    importFor: (externalId: string) => ConnectorImportRow | undefined;
  }

  const { repositories, linkedRepositoryIds, linkScope, linkState, importFor, ...shared }: Props =
    $props();

  const subtitle = $derived(
    linkScope === "circle"
      ? "Pull requests and reviews from linked repositories are read into this circle"
      : "Pull requests and reviews from linked repositories are read into workspace memory",
  );
  const linkTarget = $derived(
    linkScope === "circle" ? "to this circle" : "for the whole workspace",
  );
  const rows = $derived(
    orderByName(repositories, (repository) => [repository.fullName]).map((repository) => {
      const externalId = String(repository.id);
      const slash = repository.fullName.indexOf("/");
      const state = linkState(externalId);
      const linked = linkedRepositoryIds.has(externalId);
      const checked = linked || state.everyone;

      return {
        repository,
        externalId,
        owner: repository.fullName.slice(0, slash + 1),
        name: repository.fullName.slice(slash + 1),
        checked,
        importRow: checked ? importFor(externalId) : undefined,
        inherited: state.everyone && linkScope === "circle",
        commentsBack: state.commentBack,
        showsCommentBack: linked || (state.everyone && linkScope === "workspace"),
        switchLabel: `Link ${repository.fullName} ${linkTarget}`,
      };
    }),
  );
</script>

<ConnectorLinkList
  {rows}
  title="GitHub repositories"
  {subtitle}
  failedLine="Couldn't load the repositories from GitHub."
  emptyLine="No repositories yet. Choose the repositories the Reintersect app can use on GitHub."
  commentBackNoun="pull requests"
  itemNoun="repository"
  itemNounPlural="repositories"
  skeletonPrimary="w-36"
  skeletonMeta="w-12"
  {...shared}
>
  {#snippet lead()}
    <span
      class="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
      aria-hidden="true"
    >
      <GithubIcon class="size-4" />
    </span>
  {/snippet}

  {#snippet label(row, rowId)}
    <label
      for={rowId}
      class="flex select-none items-center text-[13px] leading-tight {row.inherited
        ? 'cursor-default'
        : 'cursor-pointer'}"
    >
      <span class="truncate text-muted-foreground">{row.owner}</span>
      <span class="truncate font-medium">{row.name}</span>
      {#if row.repository.private}
        <Lock class="ml-1 size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="sr-only">Private</span>
      {/if}
    </label>
  {/snippet}

  {#snippet meta(row, rowId)}
    <label
      for={rowId}
      class="max-w-full shrink-0 select-none truncate {row.inherited
        ? 'cursor-default'
        : 'cursor-pointer'}"
    >
      {row.repository.defaultBranch}
    </label>
  {/snippet}
</ConnectorLinkList>
