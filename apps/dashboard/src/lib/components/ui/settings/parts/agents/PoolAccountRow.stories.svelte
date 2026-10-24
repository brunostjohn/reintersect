<script module lang="ts">
  import type { PoolRow, PoolRowAction } from "./poolRows";
  import type { AccountMeters } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PoolAccountRow from "./PoolAccountRow.svelte";
  import { STORY_POOL_VIEWER, storyPoolAccounts, storyPoolRow } from "./storyPool";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace subscription row",
    parameters: { layout: "fullscreen" },
  });

  const NOW = Date.now();
  const ACCOUNTS = storyPoolAccounts(NOW);
  const ADMIN_ACTIONS: readonly PoolRowAction[] = ["reconnect", "remove"];
  const SHARER_ACTIONS: readonly PoolRowAction[] = ["changeReserve", "stopSharing"];

  const sharedBy = (name: string, memberId: string) => ({
    kind: "shared" as const,
    sharerName: name,
    sharedByMemberId: memberId,
    reservePercent: 25 as const,
  });

  const READY = storyPoolRow(ACCOUNTS.opsTeam);
  const LIMITED = storyPoolRow(ACCOUNTS.codexBusiness);
  const NEEDS_RECONNECT = storyPoolRow(ACCOUNTS.lapsedTeam);
  const SHARED_BY_MIA = storyPoolRow(ACCOUNTS.miaMax, sharedBy("Mia Chen", "member-mia"));
  const MY_SHARE = storyPoolRow(ACCOUNTS.myMax, sharedBy("Bruno St John", STORY_POOL_VIEWER));
  const NO_USAGE = storyPoolRow(ACCOUNTS.myCodex, sharedBy("Bruno St John", STORY_POOL_VIEWER));
</script>

{#snippet row(poolRow: PoolRow, actions: readonly PoolRowAction[], meters: AccountMeters = "bars")}
  <Tooltip.Provider>
    <main class="min-h-screen bg-background p-6 text-foreground sm:p-10">
      <div
        class="mx-auto w-full max-w-[704px] overflow-hidden rounded-xl border border-muted-foreground/20 px-4 sm:px-5"
      >
        <PoolAccountRow
          row={poolRow}
          now={new Date(NOW)}
          {meters}
          {actions}
          onAction={() => undefined}
        />
      </div>
    </main>
  </Tooltip.Provider>
{/snippet}

<Story name="Ready">{@render row(READY, ADMIN_ACTIONS)}</Story>

<Story name="Limited">{@render row(LIMITED, ADMIN_ACTIONS)}</Story>

<Story name="Needs reconnecting">{@render row(NEEDS_RECONNECT, ADMIN_ACTIONS)}</Story>

<Story name="Shared by a member">{@render row(SHARED_BY_MIA, ["remove"])}</Story>

<Story name="Shared by you">{@render row(MY_SHARE, SHARER_ACTIONS)}</Story>

<Story name="No usage yet">{@render row(NO_USAGE, SHARER_ACTIONS)}</Story>

<Story name="Compact meters">{@render row(SHARED_BY_MIA, ["remove"], "text")}</Story>
