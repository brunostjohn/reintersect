<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import { ACTIVITY_CTA_PRIMARY } from "./activityCta";
  import { modelAccountSettingsHref } from "./activityHref";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const shared = $derived(entry.target === "shared");
  const workspaceQuery = useZeroQuery(() =>
    shared ? undefined : queries.modelPool.workspaceAccounts(),
  );
  const sharesQuery = useZeroQuery(() => (shared ? queries.modelPool.shares() : undefined));

  const accountQuery = $derived(shared ? sharesQuery : workspaceQuery);
  const account = $derived(
    shared
      ? sharesQuery.current?.find(({ authId }) => authId === entry.subjectId)?.auth
      : workspaceQuery.current?.find(({ id }) => id === entry.subjectId),
  );
  const reconnected = $derived(account !== undefined && account.refreshFailedAt === null);
  const status = $derived.by(() => {
    if (account) return "ready";
    if (accountQuery.error !== undefined) return "failed";

    return accountQuery.complete ? "missing" : "loading";
  });
</script>

<ActivityCtaHost
  kind="modelAccount"
  title={entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.activity_model_account_missing()}
  statement={reconnected || !account
    ? null
    : m.activity_model_account_statement({ provider: account.provider })}
  context={reconnected ? null : m.activity_model_account_context()}
  handled={reconnected ? m.activity_integration_reconnected() : null}
  onretry={accountQuery.refetch}
>
  {#snippet lead()}
    <KeyRound />
  {/snippet}

  {#snippet facts()}
    {#if account?.accountEmail}
      <ActivityCtaFact class={reconnected ? undefined : "text-foreground"}>
        {#snippet lead()}
          <KeyRound class="size-3.5" aria-hidden="true" />
        {/snippet}
        {account.accountEmail}
      </ActivityCtaFact>
    {/if}
  {/snippet}

  {#snippet actions()}
    {#if account && !reconnected}
      <Button size="sm" class={ACTIVITY_CTA_PRIMARY} href={modelAccountSettingsHref(entry)}>
        {m.activity_integration_reconnect()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
