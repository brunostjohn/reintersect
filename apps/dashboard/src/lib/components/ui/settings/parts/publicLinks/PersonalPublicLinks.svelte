<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { PublicLinkListItem } from "$lib/components/publicLinks/types";
  import type { PublicLinksTab } from "./types";
  import { m } from "@reintersect/copy/messages";
  import {
    getMyPublicLinksPageQuery,
    getMyPublicRecapsPageQuery,
    mutators,
    queries,
  } from "@reintersect/zero";
  import { Option } from "effect";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZero, useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { SHARE_URL } from "$lib/constants";
  import { useAgentNoun } from "$lib/preferences";
  import PublicLinksList from "./PublicLinksList.svelte";
  import PublicLinksTabSwitch from "./PublicLinksTabSwitch.svelte";
  import { publicLinkItem, publicRecapItem } from "./publicLinkListItems";

  type MyLinkRow = QueryResultType<typeof queries.publicLinks.myLinks>[number];

  type MyRecapRow = QueryResultType<typeof queries.publicLinks.myRecaps>[number];

  interface Props {
    tab?: PublicLinksTab;
  }

  let { tab = $bindable("links") }: Props = $props();

  const z = useZero();
  const agentNoun = useAgentNoun();
  const orgQuery = useZeroQuery(() => queries.orgs.current());
  const stopLink = useZeroMutation(() => ({
    mutator: mutators.publicLinks.stop,
    errorMessage: m.public_links_stop_failed(),
  }));
  const stopRecap = useZeroMutation(() => ({
    mutator: mutators.calls.unshareRecap,
    errorMessage: m.public_links_stop_failed(),
  }));

  const memberId = $derived(z.context?.memberId);
  const workspaceOff = $derived(orgQuery.current?.publicLinksEnabled === false);

  const linkStart = ({ id, snapshotAt }: MyLinkRow) => ({ id, snapshotAt });

  const recapStart = ({ id, recapSharedAt }: MyRecapRow) => ({
    id,
    recapSharedAt: recapSharedAt ?? 0,
  });

  const stop = (item: PublicLinkListItem) => {
    if (item.kind === "callRecap") void stopRecap.mutate({ callId: item.id });
    else void stopLink.mutate({ id: item.id });
  };
</script>

<SettingsPageShell
  title={m.public_links_settings_title()}
  description={m.public_links_settings_description()}
>
  {#if workspaceOff}
    <p class="mb-4 px-1 text-pretty text-[13px] text-muted-foreground" role="status">
      {m.public_links_settings_off_notice()}
    </p>
  {/if}

  <PublicLinksTabSwitch bind:tab class="mb-4" />

  {#if tab === "links"}
    <PublicLinksList
      label={m.public_links_settings_title()}
      emptyTitle={m.public_links_settings_empty_title()}
      emptyBody={m.public_links_settings_empty_body({ nounIndefinite: agentNoun.indefinite })}
      surface="settings_personal"
      historyKey={`public-links-mine-${memberId}`}
      getPageQuery={({ limit, start, dir }) => ({
        query: getMyPublicLinksPageQuery({ dir, limit, start }),
        options: { ttl: "5m" },
      })}
      getSingleQuery={({ id }) => ({
        query: queries.publicLinks.myLink({ id }),
        options: { ttl: "5m" },
      })}
      toStartRow={linkStart}
      toItem={(link) =>
        Option.some(publicLinkItem({ link, origin: SHARE_URL, viewerMemberId: memberId }))}
      onStop={stop}
    />
  {:else}
    <PublicLinksList
      label={m.public_links_settings_tab_recaps()}
      emptyTitle={m.public_links_settings_recaps_empty_title()}
      emptyBody={m.public_links_settings_recaps_empty_body()}
      surface="settings_personal"
      historyKey={`public-links-my-recaps-${memberId}`}
      getPageQuery={({ limit, start, dir }) => ({
        query: getMyPublicRecapsPageQuery({ dir, limit, start }),
        options: { ttl: "5m" },
      })}
      getSingleQuery={({ id }) => ({
        query: queries.publicLinks.myRecap({ id }),
        options: { ttl: "5m" },
      })}
      toStartRow={recapStart}
      toItem={(call) => publicRecapItem(call, SHARE_URL)}
      onStop={stop}
    />
  {/if}
</SettingsPageShell>
