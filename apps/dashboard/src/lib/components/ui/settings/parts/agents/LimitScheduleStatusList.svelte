<script lang="ts">
  import type { WarmupStatus } from "./limitSchedule";
  import type { ProviderRow } from "./providerRow";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Match, Option } from "effect";
  import { accountIdentity } from "./accountIdentity";
  import { accountUsage, formatLimitedUntil } from "./accountUsage";
  import { warmupStatus } from "./limitSchedule";
  import ProviderIcon from "./ProviderIcon.svelte";

  interface Props {
    rows: readonly ProviderRow[];
    now: Date;
  }

  const { rows, now }: Props = $props();

  const clock = (at: number) => formatLimitedUntil(new Date(at), now);

  const describe = (status: WarmupStatus) =>
    Match.value(status).pipe(
      Match.discriminatorsExhaustive("kind")({
        started: ({ at, resetsAt }) =>
          m.settings_agents_limits_status_started({
            startedAt: clock(at),
            resetsAt: clock(resetsAt),
          }),
        alreadyRunning: () => m.settings_agents_limits_status_already_running(),
        needsReconnect: () => m.settings_agents_limits_status_needs_reconnect(),
        limited: () => m.settings_agents_limits_status_limited(),
        noWindow: () => m.settings_agents_limits_status_no_window(),
        unverified: ({ at }) => m.settings_agents_limits_status_unverified({ sentAt: clock(at) }),
        failed: ({ at }) => m.settings_agents_limits_status_failed({ sentAt: clock(at) }),
        missed: ({ at }) => m.settings_agents_limits_status_missed({ plannedAt: clock(at) }),
      }),
    );

  const lines = $derived(
    Array.filterMap(rows, (row) =>
      warmupStatus(row, now.getTime()).pipe(
        Option.map((status) => ({
          row,
          identity: accountIdentity(row, accountUsage(row, now).accountLabel),
          text: describe(status),
          alert: status.kind === "needsReconnect" || status.kind === "failed",
        })),
      ),
    ),
  );
</script>

{#if lines.length > 0}
  <ul class="space-y-2.5 border-t border-border/70 px-4 py-4 sm:px-5" data-testid="limit-statuses">
    {#each lines as line (line.row.id)}
      <li class="flex items-start gap-3 text-[13px] leading-5">
        <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
          <ProviderIcon provider={line.row.provider} />
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:gap-4">
          <span class="min-w-0 [overflow-wrap:anywhere] sm:w-56 sm:shrink-0">
            {line.identity.accountName}
            {#if line.identity.kindLabel}
              <span class="text-muted-foreground">{line.identity.kindLabel}</span>
            {/if}
          </span>
          <span class={cn("min-w-0", line.alert ? "text-destructive" : "text-muted-foreground")}>
            {line.text}
          </span>
        </span>
      </li>
    {/each}
  </ul>
{/if}
