<script lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import type { AccountSharing } from "./accountSharing.svelte";
  import { m } from "@reintersect/copy/messages";
  import { DEFAULT_MODEL_SHARE_RESERVE } from "@reintersect/effect/schema";
  import { Button, ResponsiveDialog } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { useZeroQuery } from "$lib/components/zero";
  import { toProviderRow } from "./providerRow";
  import ReserveControl from "./ReserveControl.svelte";
  import ShareAccountPicker from "./ShareAccountPicker.svelte";

  interface Props {
    sharing: AccountSharing;
  }

  const { sharing }: Props = $props();

  const target = $derived(sharing.target);
  const lockedId = $derived(target?.authId ?? null);
  const accountsQuery = useZeroQuery(() =>
    target?.kind === "share" ? queries.ai.modelProviders({}) : undefined,
  );

  let picked = $derived(target?.authId ?? null);
  let reserve = $derived<ModelShareReserve>(
    target?.kind === "reserve" ? target.reservePercent : DEFAULT_MODEL_SHARE_RESERVE,
  );

  const accounts = $derived(Array.map(accountsQuery.current ?? [], toProviderRow));
  const choices = $derived(
    Array.filter(accounts, (account) =>
      lockedId === null ? sharing.shareOf(account.id) === undefined : account.id === lockedId,
    ),
  );
  const title = $derived(
    target?.kind === "reserve"
      ? m.settings_agents_pool_change_reserve()
      : m.settings_agents_pool_share_title({ workspace: sharing.workspaceName ?? "" }),
  );

  const confirm = () => {
    if (target === null || picked === null) return;

    const args = { authId: picked, reservePercent: reserve };

    if (target.kind === "reserve") sharing.setReserve(args);
    else sharing.share(args);

    sharing.close();
  };
</script>

<ResponsiveDialog.Root
  bind:open={
    () => target !== null,
    (open) => {
      if (!open) sharing.close();
    }
  }
  drawerRepositionInputs={false}
>
  <ResponsiveDialog.Content class="sm:max-w-md" drawerClass="max-h-[92dvh] overflow-y-auto">
    <ResponsiveDialog.Header>
      <ResponsiveDialog.Title class="text-base">{title}</ResponsiveDialog.Title>
    </ResponsiveDialog.Header>

    <div class="space-y-5 max-md:px-4">
      {#if target?.kind === "share"}
        <ShareAccountPicker
          accounts={choices}
          loading={accountsQuery.loading}
          failed={accountsQuery.error !== undefined}
          locked={lockedId !== null}
          {picked}
          onPick={(authId) => (picked = authId)}
          onRetry={() => accountsQuery.refetch()}
        />
      {/if}

      <ReserveControl value={reserve} onChange={(value) => (reserve = value)} />
    </div>

    <ResponsiveDialog.Footer class="max-md:px-4 max-md:pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <Button variant="outline" onclick={() => sharing.close()}>{m.common_actions_cancel()}</Button>
      <Button
        class="bg-brand-600 text-white shadow-sm hover:bg-brand-700"
        disabled={picked === null}
        onclick={confirm}
      >
        {target?.kind === "reserve" ? m.common_actions_save() : m.common_actions_share()}
      </Button>
    </ResponsiveDialog.Footer>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
