<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import type { PoolRow, PoolRowAction } from "./poolRows";
  import type { AccountRowSlot } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Share2 from "@lucide/svelte/icons/share-2";
  import { m } from "@reintersect/copy/messages";
  import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "@reintersect/effect/schema";
  import { Button, buttonVariants, cn, ResponsiveDialog, useInterval } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Array, Duration, Match, Option } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useOrgPermissions } from "$lib/hooks";
  import AddConnections from "./AddConnections.svelte";
  import { AccountSharing } from "./accountSharing.svelte";
  import { ConnectProviderDialog } from "./connect";
  import ListActionButton from "./ListActionButton.svelte";
  import PoolAccountRow from "./PoolAccountRow.svelte";
  import ProviderGroup from "./ProviderGroup.svelte";
  import ProviderGroupSkeleton from "./ProviderGroupSkeleton.svelte";
  import { poolGroups, poolRowActions, poolRows } from "./poolRows";
  import SharePoolDialog from "./SharePoolDialog.svelte";

  const auth = useAuthContext();
  const orgPermissions = useOrgPermissions();
  const sharing = new AccountSharing();
  const isAdmin = $derived(orgPermissions.hasRole(["admin", "owner"]));
  const accountsQuery = useZeroQuery(() =>
    isAdmin ? queries.modelPool.workspaceAccounts() : undefined,
  );
  const statusQuery = useZeroQuery(() => queries.modelPool.status());
  const removeAccount = useZeroMutation(() => ({
    mutator: mutators.modelPool.removeWorkspaceAccount,
    errorMessage: m.settings_agents_pool_remove_failed(),
  }));
  const headingId = $props.id();

  let now = $state(new Date());
  let reconnectOpen = $state(false);
  let reconnectProvider = $state<ModelProvider>();
  let removing = $state<PoolRow | null>(null);

  useInterval(() => ({
    time: Duration.minutes(1),
    autoStart: true,
    execute: () => (now = new Date()),
  }));

  const workspaceAccounts = $derived(accountsQuery.current ?? []);
  const rows = $derived(poolRows({ workspaceAccounts, shares: sharing.shares }));
  const groups = $derived(poolGroups(rows, now));
  const atLimit = $derived(workspaceAccounts.length >= WORKSPACE_MODEL_ACCOUNT_LIMIT);
  const phase = $derived.by(() => {
    if (sharing.sharesQuery.error || accountsQuery.error) return "error";
    if (orgPermissions.query.loading || sharing.sharesQuery.loading || accountsQuery.loading) {
      return "loading";
    }
    if (!isAdmin && statusQuery.loading) return "loading";

    return "ready";
  });
  const statusLine = $derived.by(() => {
    if (isAdmin) return rows.length === 0 ? m.settings_agents_pool_empty() : null;

    return statusQuery.current?.claudeUsable || statusQuery.current?.codexUsable
      ? m.settings_agents_pool_member_ready()
      : m.settings_agents_pool_empty();
  });
  const hasContent = $derived(statusLine !== null || groups.length > 0);

  const actOn = (row: PoolRow, action: PoolRowAction) =>
    Match.value(action).pipe(
      Match.when("reconnect", () => {
        reconnectProvider = row.account.provider;
        reconnectOpen = true;
      }),
      Match.when("changeReserve", () => {
        if (row.owner.kind === "shared") sharing.openReserve(row.id, row.owner.reservePercent);
      }),
      Match.when("stopSharing", () => sharing.stopSharing(row.id)),
      Match.when("remove", () => {
        removing = row;
      }),
      Match.exhaustive,
    );

  const confirmRemove = () => {
    if (removing === null) return;

    if (removing.owner.kind === "workspace") void removeAccount.mutate({ authId: removing.id });
    else sharing.stopSharing(removing.id);

    removing = null;
  };

  const retry = () => {
    sharing.sharesQuery.refetch();
    accountsQuery.refetch();
  };
</script>

{#snippet poolAccountRow({ row, meters, heading }: AccountRowSlot)}
  {@const poolRow = Option.getOrUndefined(Array.findFirst(rows, ({ id }) => id === row.id))}
  {#if poolRow}
    <PoolAccountRow
      row={poolRow}
      {now}
      {meters}
      actions={poolRowActions({ row: poolRow, viewerMemberId: auth.memberId, isAdmin })}
      onAction={(action) => actOn(poolRow, action)}
      {heading}
    />
  {/if}
{/snippet}

<section class="mt-8 space-y-2.5" aria-labelledby={headingId}>
  <div class="space-y-0.5">
    <h2 id={headingId} class="text-sm font-medium text-muted-foreground">
      {m.settings_agents_pool_title()}
    </h2>
    <p class="text-[13px] text-muted-foreground">{m.settings_agents_pool_description()}</p>
  </div>

  <div
    class="overflow-hidden rounded-xl border border-muted-foreground/20"
    data-testid="workspace-model-pool"
  >
    {#if phase === "error"}
      <div class="flex items-center gap-3 px-4 py-3 sm:px-5" role="alert">
        <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <span class="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.settings_agents_pool_load_failed()}
        </span>
        <Button variant="outline" size="sm" class="h-8 shrink-0" onclick={retry}>
          <RotateCcw class="size-3.5" />
          {m.common_actions_try_again()}
        </Button>
      </div>
    {:else if phase === "loading"}
      <ProviderGroupSkeleton />
    {:else}
      {#if statusLine}
        <p class="px-4 py-4 text-[13px] text-muted-foreground sm:px-5" role="status">
          {statusLine}
        </p>
      {/if}

      {#each groups as group, index (group.provider)}
        <ProviderGroup
          provider={group.provider}
          accounts={group.accounts}
          summary={group.summary}
          {now}
          ranked={false}
          row={poolAccountRow}
          class={cn((index > 0 || statusLine !== null) && "border-t border-border/70")}
        />
      {/each}

      {#if isAdmin}
        <AddConnections
          owner="workspace"
          hasAnyProvidersConnected={hasContent}
          disabled={atLimit}
        />
      {/if}

      {#if isAdmin || hasContent}
        <div class="border-t border-border/70"></div>
      {/if}
      <ListActionButton
        icon={Share2}
        label={m.settings_agents_pool_share()}
        onclick={() => sharing.openShare(null)}
      />
    {/if}
  </div>

  {#if phase === "ready" && isAdmin && atLimit}
    <p class="text-[13px] text-muted-foreground">
      {m.settings_agents_pool_limit_reached({ count: WORKSPACE_MODEL_ACCOUNT_LIMIT })}
    </p>
  {/if}
</section>

{#if reconnectProvider}
  <ConnectProviderDialog
    owner="workspace"
    intent="reconnect"
    provider={reconnectProvider}
    bind:open={reconnectOpen}
  />
{/if}

<SharePoolDialog {sharing} />

<ResponsiveDialog.Root
  variant="alert"
  bind:open={
    () => removing !== null,
    (open) => {
      if (!open) removing = null;
    }
  }
>
  <ResponsiveDialog.Content>
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title
        >{m.settings_agents_pool_remove_confirm_title()}</ResponsiveDialog.Title
      >
      <ResponsiveDialog.Description>
        {m.settings_agents_pool_remove_confirm_body()}
      </ResponsiveDialog.Description>
    </ResponsiveDialog.Header>
    <ResponsiveDialog.Footer>
      <ResponsiveDialog.Cancel>{m.common_actions_cancel()}</ResponsiveDialog.Cancel>
      <ResponsiveDialog.Action
        class={buttonVariants({ variant: "destructive" })}
        onclick={confirmRemove}
      >
        {m.settings_agents_pool_remove()}
      </ResponsiveDialog.Action>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
