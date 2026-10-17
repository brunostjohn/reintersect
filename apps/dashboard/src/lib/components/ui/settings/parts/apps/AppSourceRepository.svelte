<script lang="ts">
  import type {
    AppDetail,
    AppSourceGithubUnavailable,
    AppSourceMoveSnapshot,
    AppSourceRepository,
  } from "./types";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import FolderGit2 from "@lucide/svelte/icons/folder-git-2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton, syncShimmerPhase } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import { IntegrationSection } from "$lib/components/ui/settings/parts/integrations";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { API_URL } from "$lib/constants";
  import { useOrgPermissions } from "$lib/hooks";
  import AppSourceGithubFix from "./AppSourceGithubFix.svelte";
  import {
    githubReasonLine,
    githubRepositoryUrl,
    moveSnapshotOf,
    sameMoveSnapshot,
    sourceSavedLine,
  } from "./appSourceLabels";
  import { appSourceGithubTargetQueryOptions } from "./appsQueries";
  import MoveAppSourceToGithubDialog from "./MoveAppSourceToGithubDialog.svelte";

  type GithubLine =
    | { readonly kind: "loading" }
    | { readonly kind: "failed" }
    | { readonly kind: "ready"; readonly account: string }
    | { readonly kind: "unavailable"; readonly target: AppSourceGithubUnavailable };

  interface Props {
    app: AppDetail;
    repository: AppSourceRepository;
  }

  const { app, repository }: Props = $props();

  let moveOpen = $state(false);
  let requestedFrom = $state.raw<AppSourceMoveSnapshot | null>(null);
  let fixing = $state(false);

  const permissions = useOrgPermissions();

  const movable = $derived(repository.provider === "CodeStorage" && app.archivedAt === null);
  const target = createQuery(() => ({
    ...appSourceGithubTargetQueryOptions(app.id),
    enabled: movable,
    refetchOnWindowFocus: fixing ? ("always" as const) : false,
  }));

  const canConnect = $derived(permissions.hasRole(["admin", "owner"]));
  const synced = $derived(moveSnapshotOf(repository));
  const moveState = $derived(
    requestedFrom !== null && sameMoveSnapshot(requestedFrom, synced) ? "moving" : synced.state,
  );
  const movingLine = $derived(
    repository.movedTo?.githubOwner != null && repository.movedTo.githubName != null
      ? m.apps_source_moving({
          repository: `${repository.movedTo.githubOwner}/${repository.movedTo.githubName}`,
        })
      : m.apps_source_moving_github(),
  );
  const githubLine = $derived.by((): GithubLine => {
    if (target.isError) return { kind: "failed" };
    if (target.data === undefined) return { kind: "loading" };
    if (target.data.status === "ready") return { kind: "ready", account: target.data.accountLogin };
    if (target.data.reason === "not-connected" && permissions.role === undefined) {
      return { kind: "loading" };
    }

    return { kind: "unavailable", target: target.data };
  });
  const downloadUrl = $derived(`${API_URL}/apps/${encodeURIComponent(app.id)}/source.tar.gz`);
  const githubUrl = $derived(
    repository.githubOwner != null && repository.githubName != null
      ? githubRepositoryUrl(repository.githubOwner, repository.githubName)
      : null,
  );
</script>

{#snippet githubState()}
  {#if githubLine.kind === "loading"}
    <span class="flex h-5 items-center" aria-busy="true">
      <Skeleton tag="span" class="h-3 w-56 max-w-full" />
      <span class="sr-only">{m.apps_source_github_checking()}</span>
    </span>
  {:else if githubLine.kind === "failed"}
    <p class="text-muted-foreground">
      {m.apps_source_github_check_failed()}
      <AppSourceGithubFix
        target={{ status: "unavailable", reason: "unavailable", url: null }}
        {canConnect}
        look="link"
        retrying={target.isFetching}
        onRetry={() => void target.refetch()}
        onFixStarted={() => (fixing = true)}
      />
    </p>
  {:else if githubLine.kind === "ready"}
    <p class="truncate text-muted-foreground">
      {m.apps_source_github_ready({ account: githubLine.account })}
    </p>
  {:else}
    <p class="text-pretty text-muted-foreground">
      {githubReasonLine({ reason: githubLine.target.reason, canConnect })}
      <AppSourceGithubFix
        target={githubLine.target}
        {canConnect}
        look="link"
        retrying={target.isFetching}
        onRetry={() => void target.refetch()}
        onFixStarted={() => (fixing = true)}
      />
    </p>
  {/if}
{/snippet}

<IntegrationSection title={m.apps_source_title()} description={m.apps_source_description()}>
  <div class="divide-y divide-muted-foreground/20">
    {#if repository.provider === "GitHub"}
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5">
        <GithubIcon class="size-4 shrink-0 text-muted-foreground" />
        <div class="min-w-0 flex-1 basis-48">
          {#if githubUrl !== null}
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              class="block truncate font-mono text-[13px] font-medium underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {repository.githubOwner}/{repository.githubName}
            </a>
          {/if}
          <p class="mt-px text-pretty text-[13px] text-muted-foreground">
            {sourceSavedLine(repository)}
          </p>
        </div>
        {#if githubUrl !== null}
          <Button
            variant="outline"
            class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px]"
            href={githubUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink class="size-3.5" aria-hidden="true" />
            {m.apps_source_open_github()}
          </Button>
        {/if}
      </div>
    {:else}
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5">
        <FolderGit2
          class="size-4 shrink-0 text-muted-foreground"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <div class="min-w-0 flex-1 basis-48">
          <p class="text-sm font-medium">{m.apps_source_stored_by_reintersect()}</p>
          <p class="mt-px text-pretty text-[13px] text-muted-foreground">
            {sourceSavedLine(repository)}
          </p>
        </div>
        {#if repository.headSha != null}
          <Button
            variant="outline"
            class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px]"
            href={downloadUrl}
            download
          >
            <Download class="size-3.5" aria-hidden="true" />
            {m.apps_source_download()}
          </Button>
        {/if}
      </div>
      {#if movable}
        <div class="flex min-h-[3.75rem] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <GithubIcon class="size-4 shrink-0 text-muted-foreground" />
          <div class="min-w-0 flex-1 basis-48 text-[13px] leading-5">
            {#if moveState === "moving"}
              <p class="shimmer truncate text-muted-foreground" {@attach syncShimmerPhase}>
                {movingLine}
              </p>
            {:else}
              {#if moveState === "failed"}
                <p class="text-pretty text-destructive">{m.apps_source_move_failed()}</p>
              {/if}
              {@render githubState()}
            {/if}
          </div>
          {#if moveState !== "moving"}
            <Button
              variant="outline"
              class="ml-auto h-8 shrink-0 rounded-full px-3 text-[13px]"
              onclick={() => (moveOpen = true)}
            >
              {m.apps_source_move()}
            </Button>
          {/if}
        </div>
      {/if}
    {/if}
  </div>
</IntegrationSection>

{#if moveOpen}
  <MoveAppSourceToGithubDialog
    appId={app.id}
    branch={repository.defaultBranch}
    onMoved={() => (requestedFrom = synced)}
    onClose={() => (moveOpen = false)}
  />
{/if}
