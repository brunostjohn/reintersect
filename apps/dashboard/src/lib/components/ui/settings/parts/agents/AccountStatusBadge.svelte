<script lang="ts">
  import type { AccountUsage } from "./accountUsage";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { formatLimitedUntil } from "./accountUsage";

  interface Props {
    usage: AccountUsage;
    now: Date;
    isNext: boolean;
  }

  const { usage, now, isNext }: Props = $props();

  const PILL =
    "shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-medium leading-4";
  const WARNING_PILL = "bg-amber-500/10 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300";
  const CRITICAL_PILL = "bg-destructive/10 text-red-700 dark:bg-destructive/20 dark:text-red-400";

  const showsNext = $derived(isNext && (usage.status === "ok" || usage.status === "modelLimited"));
</script>

{#if usage.status === "needsReconnect"}
  <span class={cn(PILL, WARNING_PILL)}>{m.common_status_needs_reconnection()}</span>
{:else if usage.status === "limited" && usage.limitedUntil}
  <span class={cn(PILL, CRITICAL_PILL, "tabular-nums")}>
    {m.settings_agents_account_limited_until({
      time: formatLimitedUntil(usage.limitedUntil, now),
    })}
  </span>
{:else if usage.status === "modelLimited" && usage.modelLimit}
  <span class={cn(PILL, WARNING_PILL, "tabular-nums")} data-testid="model-limit">
    {m.settings_agents_account_model_limited_until({
      label: usage.modelLimit.label,
      time: formatLimitedUntil(usage.modelLimit.until, now),
    })}
  </span>
{:else if usage.status === "extraUsage"}
  <span class={cn(PILL, WARNING_PILL)}>{m.settings_agents_account_extra_usage()}</span>
{/if}

{#if showsNext}
  <span
    class={cn(PILL, "text-foreground ring-1 ring-inset ring-border")}
    title={m.settings_agents_account_next_description()}
    data-testid="next-account"
  >
    {m.settings_agents_account_next()}
    <span class="sr-only">{m.settings_agents_account_next_description()}</span>
  </span>
{/if}
