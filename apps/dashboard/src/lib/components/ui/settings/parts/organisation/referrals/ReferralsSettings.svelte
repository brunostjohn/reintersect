<script lang="ts">
  import type { ReferralCopyTarget } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Copy from "@lucide/svelte/icons/copy";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, Skeleton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Duration, Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import SettingsPageShell from "$lib/components/ui/settings/parts/SettingsPageShell.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { eq, WorkspaceRPCClient } from "$lib/effect";
  import { referralView } from "./referralView";

  const BOX = "@container overflow-hidden rounded-xl border border-muted-foreground/20";
  const ROW = "flex items-center gap-4 px-4 py-4 sm:px-5";
  const ZERO_SYNC_GRACE = Duration.seconds(3);
  const COPY_FEEDBACK = {
    link: { copied: m.common_status_link_copied, failed: m.common_feedback_couldnt_copy_link },
    code: {
      copied: m.settings_workspace_referrals_code_copied,
      failed: m.settings_workspace_referrals_code_copy_failed,
    },
  } satisfies Record<ReferralCopyTarget, { copied: () => string; failed: () => string }>;

  const referralQuery = useZeroQuery(() => queries.orgs.workspaceReferralCode());
  const ensureReferralCode = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceRPCClient;

        yield* client.WorkspaceEnsureReferralCode();
        yield* Effect.sleep(ZERO_SYNC_GRACE);
      }),
    }),
  );

  const view = $derived(
    referralView({
      row: referralQuery.current,
      failed: referralQuery.error !== undefined,
      complete: referralQuery.complete,
      ensure: ensureReferralCode.status,
      origin: DASHBOARD_URL,
      now: Date.now(),
    }),
  );
  const open = $derived(view.status === "ready" && view.availability === "open");
  const missing = $derived(referralQuery.complete && referralQuery.current === undefined);

  $effect(() => {
    if (missing && ensureReferralCode.isIdle) ensureReferralCode.mutate(undefined);
  });

  const retry = () => {
    if (referralQuery.error !== undefined) referralQuery.refetch();
    if (ensureReferralCode.isError) ensureReferralCode.mutate(undefined);
  };

  const copy = (copied: ReferralCopyTarget, text: string) =>
    void copyTextToClipboard(text).then(
      () => {
        toast.success(COPY_FEEDBACK[copied].copied());
        analytics.capture("referral_link_copied", { copied });
      },
      () => toast.error(COPY_FEEDBACK[copied].failed()),
    );
</script>

{#snippet copyButton(target: ReferralCopyTarget, text: string, label: string)}
  <Button
    variant="outline"
    size="sm"
    class="h-8 shrink-0 gap-1.5 px-2 text-[13px] disabled:opacity-100 @sm:px-2.5"
    disabled={!open}
    aria-label={label}
    onclick={() => copy(target, text)}
  >
    <Copy class="size-3.5" aria-hidden="true" />
    <span class="hidden @sm:inline">{m.common_actions_copy()}</span>
  </Button>
{/snippet}

<SettingsPageShell
  title={m.settings_workspace_referrals_title()}
  description={view.status === "ready" ? view.rules : undefined}
>
  {#if view.status === "loading"}
    <div role="status" aria-busy="true">
      <div class={BOX}>
        {#each [0, 1] as row (row)}
          <div class={cn(ROW, row > 0 && "border-t border-border/70")}>
            <div class="min-w-0 flex-1 space-y-2 py-0.5">
              <Skeleton class="h-4 w-14" />
              <Skeleton class="h-3.5 w-72 max-w-full" />
            </div>
            <Skeleton class="h-8 w-8 shrink-0 rounded-md @sm:w-[4.5rem]" />
          </div>
        {/each}
      </div>
      <div class="mt-3 flex h-5 items-center px-1"><Skeleton class="h-3.5 w-20" /></div>
    </div>
  {:else if view.status === "failed"}
    <div class={BOX}>
      <div class="flex items-center gap-3 px-4 py-4 sm:px-5" role="alert">
        <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
        <p class="min-w-0 flex-1 text-[13px] text-muted-foreground">
          {m.settings_workspace_referrals_load_failed()}
        </p>
        <Button variant="outline" size="sm" class="shrink-0" onclick={retry}>
          <RotateCcw class="size-3.5" aria-hidden="true" />
          {m.common_actions_try_again()}
        </Button>
      </div>
    </div>
  {:else if view.status === "empty"}
    <div class={BOX}>
      <div class="px-4 py-4 sm:px-5">
        <p class="text-sm font-medium">{m.settings_workspace_referrals_link_label()}</p>
        <p class="mt-px text-pretty text-[13px] text-muted-foreground">
          {m.settings_workspace_referrals_empty()}
        </p>
      </div>
    </div>
  {:else}
    <div class={cn(BOX, !open && "opacity-50")}>
      <div class={ROW}>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium">{m.settings_workspace_referrals_link_label()}</p>
          <p
            class="mt-px select-all truncate font-mono text-[12.5px] leading-5 text-muted-foreground"
            title={view.url}
          >
            {view.displayUrl}
          </p>
        </div>
        {@render copyButton("link", view.url, m.common_actions_copy_link())}
      </div>

      <div class={cn(ROW, "border-t border-border/70")}>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium">{m.common_labels_code()}</p>
          <p class="mt-px text-pretty text-[13px] leading-5 text-muted-foreground">
            {m.settings_workspace_referrals_code_prefix()}
            <span class="font-mono text-[12.5px] font-medium text-foreground">{view.code}</span>
            {m.settings_workspace_referrals_code_suffix()}
          </p>
        </div>
        {@render copyButton("code", view.code, m.settings_workspace_referrals_copy_code())}
      </div>
    </div>

    {#if view.note !== null}
      <p
        class={cn(
          "mt-3 px-1 text-[13px] tabular-nums",
          open ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {view.note}
      </p>
    {/if}
  {/if}
</SettingsPageShell>
