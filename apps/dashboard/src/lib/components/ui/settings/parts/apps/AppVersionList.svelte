<script lang="ts">
  import type { AppDetail, AppVersion } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button } from "@reintersect/ui";
  import { APP_VERSIONS_LIMIT } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Array, Effect } from "effect";
  import GithubIcon from "$lib/components/ui/settings/parts/organisation/integrations/GithubIcon.svelte";
  import { AppsRPCClient, eq } from "$lib/effect";
  import { appsFailureLine } from "./appFailures";
  import {
    formatAppDate,
    githubSource,
    memberName,
    shortSha,
    VERSION_STATUS_LABELS,
  } from "./appLabels";
  import { useAppMembers } from "./useAppMembers.svelte";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const members = useAppMembers();

  let target = $state<AppVersion | null>(null);

  const canRollBack = $derived(app.hosting === "Hosted" && app.archivedAt === null);
  const versionLabelWidth = $derived(
    `${Array.reduce(app.versions, 0, (widest, version) =>
      Math.max(widest, m.apps_versions_number({ number: version.number }).length),
    )}ch`,
  );

  const rollback = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (versionId: string) {
        const client = yield* AppsRPCClient;

        return yield* client.RollbackAppVersion({ appId: app.id, versionId });
      }),
      onSuccess: () => {
        target = null;
      },
    }),
  );

  const failure = $derived(
    rollback.isError ? appsFailureLine(rollback.error, m.apps_error_rollback_failed()) : null,
  );
</script>

{#if app.versions.length === 0}
  <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 text-center">
    <h2 class="text-sm font-medium">{m.apps_versions_empty_title()}</h2>
    <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_versions_empty_description()}
    </p>
  </div>
{:else}
  <ol
    class="divide-y divide-muted-foreground/20 overflow-hidden rounded-xl border border-muted-foreground/20"
    aria-label={m.apps_versions_list_label()}
  >
    {#each app.versions as version (version.id)}
      <li class="flex items-center gap-3 px-4 py-3 sm:px-5">
        <span
          class="shrink-0 font-mono text-[13px] tabular-nums text-muted-foreground"
          style:min-width={versionLabelWidth}
        >
          {m.apps_versions_number({ number: version.number })}
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span
              class="rounded-full border px-2 text-[11px] font-medium leading-5 {version.status ===
              'Published'
                ? 'border-foreground/30 text-foreground'
                : 'border-muted-foreground/30 text-muted-foreground'}"
            >
              {VERSION_STATUS_LABELS[version.status]()}
            </span>
            <span class="truncate text-xs text-muted-foreground">
              {formatAppDate(version.publishedAt ?? version.createdAt)}
            </span>
          </div>
          <p class="mt-1 flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
            {#if version.createdVia === "GithubOidc"}
              <GithubIcon class="size-3.5 shrink-0" />
              <span class="truncate font-mono text-xs">{githubSource(version)}</span>
              {#if version.githubSha}
                <code class="shrink-0 font-mono text-xs">{shortSha(version.githubSha)}</code>
              {/if}
            {:else}
              <span class="truncate">
                {m.apps_versions_by({
                  name: memberName(members.current, version.createdByMemberId),
                })}
              </span>
            {/if}
          </p>
        </div>
        {#if canRollBack && version.status === "Superseded"}
          <Button
            variant="outline"
            class="h-8 shrink-0 rounded-full px-3 text-[13px]"
            onclick={() => {
              rollback.reset();
              target = version;
            }}
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
            {m.apps_versions_roll_back()}
          </Button>
        {/if}
      </li>
    {/each}
  </ol>
  {#if app.versions.length >= APP_VERSIONS_LIMIT}
    <p class="mt-2 text-xs text-muted-foreground">
      {m.apps_versions_limit_note({ count: APP_VERSIONS_LIMIT })}
    </p>
  {/if}
{/if}

<AlertDialog.Root
  open={target !== null}
  onOpenChange={(open) => {
    if (open || rollback.isPending) return;

    target = null;
  }}
>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {m.apps_versions_roll_back_title({ number: target?.number ?? 0 })}
      </AlertDialog.Title>
      <AlertDialog.Description>{m.apps_versions_roll_back_description()}</AlertDialog.Description>
    </AlertDialog.Header>
    {#if failure}
      <p class="text-sm text-destructive" role="alert">{failure}</p>
    {/if}
    <AlertDialog.Footer>
      <AlertDialog.Cancel disabled={rollback.isPending}>
        {m.common_actions_cancel()}
      </AlertDialog.Cancel>
      <Button
        disabled={rollback.isPending}
        onclick={() => {
          if (target) rollback.mutate(target.id);
        }}
      >
        {#if rollback.isPending}
          <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />
          {m.apps_versions_rolling_back()}
        {:else}
          {m.apps_versions_roll_back_confirm()}
        {/if}
      </Button>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
