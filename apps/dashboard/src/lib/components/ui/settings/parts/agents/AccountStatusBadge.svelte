<script lang="ts">
  import type { AccountUsage } from "./accountUsage";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { formatLimitedUntil } from "./accountUsage";
  import { CRITICAL_PILL, STATUS_PILL, WARNING_PILL } from "./statusPill";

  interface Props {
    usage: AccountUsage;
    now: Date;
    isNext: boolean;
  }

  const { usage, now, isNext }: Props = $props();

  const showsNext = $derived(isNext && (usage.status === "ok" || usage.status === "modelLimited"));
</script>

{#if usage.status === "needsReconnect"}
  <span class={cn(STATUS_PILL, WARNING_PILL)}>{m.common_status_needs_reconnection()}</span>
{:else if usage.status === "limited" && usage.limitedUntil}
  <span class={cn(STATUS_PILL, CRITICAL_PILL, "tabular-nums")}>
    {m.settings_agents_account_limited_until({
      time: formatLimitedUntil(usage.limitedUntil, now),
    })}
  </span>
{:else if usage.status === "modelLimited" && usage.modelLimit}
  <span class={cn(STATUS_PILL, WARNING_PILL, "tabular-nums")} data-testid="model-limit">
    {m.settings_agents_account_model_limited_until({
      label: usage.modelLimit.label,
      time: formatLimitedUntil(usage.modelLimit.until, now),
    })}
  </span>
{:else if usage.status === "extraUsage"}
  <span class={cn(STATUS_PILL, WARNING_PILL)}>{m.settings_agents_account_extra_usage()}</span>
{/if}

{#if showsNext}
  <span
    class={cn(STATUS_PILL, "text-foreground ring-1 ring-inset ring-border")}
    title={m.settings_agents_account_next_description()}
    data-testid="next-account"
  >
    {m.settings_agents_account_next()}
    <span class="sr-only">{m.settings_agents_account_next_description()}</span>
  </span>
{/if}
