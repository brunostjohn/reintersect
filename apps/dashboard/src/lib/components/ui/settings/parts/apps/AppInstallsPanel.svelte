<script lang="ts">
  import type { AppDetail, AppInstall, WorkspaceInstallAction } from "./types";
  import Building2 from "@lucide/svelte/icons/building-2";
  import Code from "@lucide/svelte/icons/code";
  import Info from "@lucide/svelte/icons/info";
  import Pause from "@lucide/svelte/icons/pause";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { APP_VERSIONS_LIMIT } from "@reintersect/zero";
  import { resolve } from "$app/paths";
  import { directInstallSearchOf } from "$lib/components/apps/reconsentLink";
  import { useOrgPermissions } from "$lib/hooks";
  import { formatAppDate, INSTALL_STATUS_LABELS, memberName } from "./appLabels";
  import { useAppMembers } from "./useAppMembers.svelte";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const members = useAppMembers();
  const permissions = useOrgPermissions();

  const versionNumbers = $derived(new Map(app.versions.map(({ id, number }) => [id, number])));
  const mayHavePublishedVersion = $derived(
    app.versions.length >= APP_VERSIONS_LIMIT ||
      app.versions.some(({ status }) => status === "Published"),
  );
  const workspaceInstall = $derived.by((): WorkspaceInstallAction => {
    if (app.archivedAt !== null || permissions.role === undefined) return { _tag: "hidden" };
    if (app.installs.some(({ kind }) => kind === "Workspace")) return { _tag: "hidden" };
    if (!mayHavePublishedVersion) {
      return { _tag: "blocked", reason: m.apps_installs_reason_unpublished() };
    }
    if (!permissions.hasRole(["admin", "owner"])) {
      return { _tag: "blocked", reason: m.apps_installs_reason_admin_only() };
    }

    return {
      _tag: "available",
      href: `${resolve("/(app)/apps/install")}?${directInstallSearchOf(app.id)}`,
    };
  });

  const titleOf = (install: AppInstall) =>
    install.kind === "Workspace"
      ? m.apps_installs_workspace()
      : m.apps_installs_dev({ name: install.member?.user?.name ?? m.apps_member_unknown() });

  const detailsOf = (install: AppInstall) => {
    const number = versionNumbers.get(install.pinnedVersionId ?? install.versionId);
    const version =
      number === undefined ? m.apps_installs_version_unknown() : m.apps_versions_number({ number });

    return m.apps_installs_details({
      status: INSTALL_STATUS_LABELS[install.status](),
      version,
      name: memberName(members.current, install.installedByMemberId),
      date: formatAppDate(install.createdAt),
    });
  };
</script>

{#snippet installButton(href: string)}
  <Button
    {href}
    class="h-8 shrink-0 rounded-full bg-brand-600 px-3 text-[13px] text-white hover:bg-brand-700"
  >
    {m.apps_installs_install_action()}
  </Button>
{/snippet}

{#if app.installs.length === 0}
  <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 text-center">
    <h2 class="text-sm font-medium">{m.apps_installs_empty_title()}</h2>
    <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_installs_empty_description()}
    </p>
    {#if workspaceInstall._tag === "available"}
      <div class="mt-4">{@render installButton(workspaceInstall.href)}</div>
    {:else if workspaceInstall._tag === "blocked"}
      <p
        class="mx-auto mt-4 flex w-fit max-w-sm items-center gap-1.5 rounded-full bg-muted/60 px-3 py-1 text-[13px] text-muted-foreground"
      >
        <Info class="size-3.5 shrink-0" aria-hidden="true" />
        {workspaceInstall.reason}
      </p>
    {/if}
  </div>
{:else}
  {#if workspaceInstall._tag !== "hidden"}
    <div
      class="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-muted-foreground/20 px-4 py-3.5 sm:px-5"
    >
      <div class="min-w-0">
        <p class="text-sm font-medium">{m.apps_installs_workspace_missing()}</p>
        {#if workspaceInstall._tag === "blocked"}
          <p class="mt-0.5 text-[13px] text-muted-foreground">{workspaceInstall.reason}</p>
        {/if}
      </div>
      {#if workspaceInstall._tag === "available"}
        {@render installButton(workspaceInstall.href)}
      {/if}
    </div>
  {/if}

  <ul
    class="divide-y divide-muted-foreground/20 overflow-hidden rounded-xl border border-muted-foreground/20"
  >
    {#each app.installs as install (install.id)}
      <li class="flex items-start gap-3 px-4 py-3.5 sm:px-5">
        <span class="flex h-[1lh] shrink-0 items-center text-sm">
          {#if install.kind === "Workspace"}
            <Building2 class="size-4 text-muted-foreground" aria-hidden="true" />
          {:else}
            <Code class="size-4 text-muted-foreground" aria-hidden="true" />
          {/if}
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{titleOf(install)}</p>
          <p class="mt-0.5 text-[13px] text-muted-foreground">{detailsOf(install)}</p>
          {#if install.scopes.length > 0}
            <ul class="mt-2 flex flex-wrap gap-1.5" aria-label={m.apps_installs_scopes_label()}>
              {#each install.scopes as scope (scope)}
                <li>
                  <code class="rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-xs"
                    >{scope}</code
                  >
                </li>
              {/each}
            </ul>
          {/if}
          {#if install.deliveryDisabledAt != null}
            <p class="mt-2 flex items-center gap-1.5 text-[13px] text-muted-foreground">
              <Pause class="size-3.5 shrink-0" aria-hidden="true" />
              {m.apps_installs_deliveries_paused({
                date: formatAppDate(install.deliveryDisabledAt),
              })}
            </p>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
{/if}
