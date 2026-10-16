<script lang="ts">
  import type { AppDetail, AppInstall } from "./types";
  import Building2 from "@lucide/svelte/icons/building-2";
  import Code from "@lucide/svelte/icons/code";
  import Pause from "@lucide/svelte/icons/pause";
  import { m } from "@reintersect/copy/messages";
  import { formatAppDate, INSTALL_STATUS_LABELS, memberName } from "./appLabels";
  import { useAppMembers } from "./useAppMembers.svelte";

  interface Props {
    app: AppDetail;
  }

  const { app }: Props = $props();

  const members = useAppMembers();

  const versionNumbers = $derived(new Map(app.versions.map(({ id, number }) => [id, number])));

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

{#if app.installs.length === 0}
  <div class="rounded-xl border border-muted-foreground/20 px-5 py-8 text-center">
    <h2 class="text-sm font-medium">{m.apps_installs_empty_title()}</h2>
    <p class="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">
      {m.apps_installs_empty_description()}
    </p>
  </div>
{:else}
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
