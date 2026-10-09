<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PublicLinkListItem } from "$lib/components/publicLinks/types";
  import type { PublicLinksTab } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton, Switch } from "@reintersect/ui";
  import { getWorkspacePublicLinksPageQuery, mutators, queries } from "@reintersect/zero";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Effect, Option } from "effect";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZero, useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { SHARE_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useAgentNoun } from "$lib/preferences";
  import {
    WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
    WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
  } from "./constants";
  import DisablePublicLinksDialog from "./DisablePublicLinksDialog.svelte";
  import PublicLinksList from "./PublicLinksList.svelte";
  import PublicLinksTabSwitch from "./PublicLinksTabSwitch.svelte";
  import { publicLinkItem } from "./publicLinkListItems";
  import WorkspacePublicRecapsList from "./WorkspacePublicRecapsList.svelte";

  type WorkspaceLinkRow = QueryResultType<typeof queries.publicLinks.workspaceLinks>[number];

  interface Props {
    tab?: PublicLinksTab;
  }

  let { tab = $bindable("links") }: Props = $props();

  const z = useZero();
  const agentNoun = useAgentNoun();
  const queryClient = useQueryClient();
  const orgQuery = useZeroQuery(() => queries.orgs.current());
  const setEnabled = useZeroMutation(() => ({
    mutator: mutators.org.setPublicLinksEnabled,
    errorMessage: m.public_links_admin_save_failed(),
  }));
  const stopLink = useZeroMutation(() => ({
    mutator: mutators.publicLinks.stop,
    errorMessage: m.public_links_stop_failed(),
    onServerSettled: () =>
      queryClient.invalidateQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY }),
  }));

  let confirmOpen = $state(false);

  const enabled = $derived(orgQuery.current?.publicLinksEnabled);
  const memberId = $derived(z.context?.memberId);
  const countsQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
      enabled: enabled === true,
      queryFn: Effect.fnUntraced(function* () {
        const client = yield* APIClient;

        return yield* client.WorkspacePublicRecaps.countWorkspacePublicLinks();
      }),
    }),
  );
  const linkCount = $derived(
    countsQuery.data === undefined ? undefined : countsQuery.data.links + countsQuery.data.recaps,
  );

  const linkStart = ({ id, snapshotAt }: WorkspaceLinkRow) => ({ id, snapshotAt });

  const change = (next: boolean) => {
    if (!next) {
      confirmOpen = true;

      return;
    }

    void queryClient.resetQueries({ queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY });
    void queryClient.resetQueries({ queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY });
    void setEnabled.mutate({ enabled: true });
  };

  const turnOff = () => {
    confirmOpen = false;
    void setEnabled.mutate({ enabled: false });
  };

  const stop = (item: PublicLinkListItem) => {
    void stopLink.mutate({ id: item.id });
  };
</script>

<SettingsPageShell
  title={m.public_links_settings_title()}
  description={m.public_links_admin_description()}
>
  <div class="@container">
    {#if orgQuery.error}
      <div
        class="flex items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 @sm:px-5"
        role="alert"
      >
        <CircleAlert class="size-4 shrink-0 text-destructive" />
        <p class="text-[13px] text-muted-foreground">{m.public_links_settings_load_failed()}</p>
      </div>
    {:else if enabled === undefined}
      <div
        class="flex items-center gap-4 rounded-xl border border-muted-foreground/20 px-4 py-4 @sm:px-5"
        role="status"
        aria-label={m.public_links_settings_loading()}
        aria-busy="true"
      >
        <div class="min-w-0 flex-1 space-y-2 py-0.5">
          <Skeleton class="h-4 w-36 max-w-full" />
          <Skeleton class="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
      </div>
    {:else}
      <div
        class="flex items-center gap-4 rounded-xl border border-muted-foreground/20 px-4 py-4 @sm:px-5"
      >
        <div class="min-w-0 flex-1">
          <label for="workspace-public-links" class="block cursor-pointer text-sm font-medium">
            {m.public_links_admin_switch_label()}
          </label>
          <p
            id="workspace-public-links-hint"
            class="mt-px text-pretty text-[13px] text-muted-foreground"
          >
            {m.public_links_admin_switch_hint({ noun: agentNoun.lower })}
          </p>
        </div>
        <Switch
          id="workspace-public-links"
          class="shrink-0"
          aria-describedby="workspace-public-links-hint"
          bind:checked={() => enabled === true, change}
        />
      </div>

      {#if enabled}
        <section class="mt-10" aria-labelledby="workspace-public-links-heading">
          <div class="mb-3 flex items-center gap-2">
            <h2 id="workspace-public-links-heading" class="text-[15px] font-medium">
              {m.public_links_admin_list_heading()}
            </h2>
            {#if linkCount !== undefined && linkCount > 0}
              <span class="text-[13px] tabular-nums text-muted-foreground">{linkCount}</span>
            {/if}
          </div>

          <PublicLinksTabSwitch bind:tab class="mb-4" />

          {#if tab === "links"}
            <PublicLinksList
              label={m.public_links_admin_list_heading()}
              emptyTitle={m.public_links_admin_empty_title()}
              emptyBody={m.public_links_admin_empty_body()}
              surface="settings_workspace"
              historyKey={`public-links-workspace-${memberId}`}
              getPageQuery={({ limit, start, dir }) => ({
                query: getWorkspacePublicLinksPageQuery({ dir, limit, start }),
                options: { ttl: "5m" },
              })}
              getSingleQuery={({ id }) => ({
                query: queries.publicLinks.workspaceLink({ id }),
                options: { ttl: "5m" },
              })}
              toStartRow={linkStart}
              toItem={(link) =>
                Option.some(publicLinkItem({ link, origin: SHARE_URL, viewerMemberId: memberId }))}
              showSharer
              onStop={stop}
            />
          {:else}
            <WorkspacePublicRecapsList />
          {/if}
        </section>
      {:else}
        <p class="mt-3 px-1 text-pretty text-[13px] text-muted-foreground">
          {m.public_links_admin_off_hint()}
        </p>
      {/if}
    {/if}
  </div>
</SettingsPageShell>

<DisablePublicLinksDialog bind:open={confirmOpen} count={linkCount} onConfirm={turnOff} />
