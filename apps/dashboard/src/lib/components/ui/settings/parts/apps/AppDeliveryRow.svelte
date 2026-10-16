<script lang="ts">
  import type { AppDelivery } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import CircleX from "@lucide/svelte/icons/circle-x";
  import Clock from "@lucide/svelte/icons/clock";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { deliveryOutcome, formatAppDateTime, formatAppTime } from "./appLabels";

  interface Props {
    delivery: AppDelivery;
    versionNumber?: number;
    canReplay: boolean;
    replaying: boolean;
    onReplay: (delivery: AppDelivery) => void;
  }

  const { delivery, versionNumber, canReplay, replaying, onReplay }: Props = $props();

  const failed = $derived(delivery.status === "failed" || delivery.status === "dead");
  const details = $derived(
    [
      deliveryOutcome(delivery),
      delivery.responseStatus === null
        ? null
        : m.apps_deliveries_http_status({ status: delivery.responseStatus }),
      delivery.latencyMs === null ? null : m.apps_deliveries_latency({ ms: delivery.latencyMs }),
      delivery.attempts > 1 ? m.apps_deliveries_attempts({ count: delivery.attempts }) : null,
      delivery.nextAttemptAt === null
        ? null
        : m.apps_deliveries_next_attempt({ time: formatAppTime(delivery.nextAttemptAt) }),
    ].filter((part) => part !== null),
  );
</script>

<li class="flex items-center gap-3 px-4 py-3 sm:px-5">
  <div class="min-w-0 flex-1">
    <div class="flex min-w-0 items-center gap-3">
      {#if delivery.status === "delivered"}
        <CircleCheck class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {:else if failed}
        <CircleX class="size-4 shrink-0 text-destructive" aria-hidden="true" />
      {:else}
        <Clock class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {/if}
      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <code class="truncate font-mono text-[13px] font-medium">{delivery.type}</code>
        <span class="text-xs text-muted-foreground">
          {delivery.class === "lifecycle"
            ? m.apps_deliveries_class_lifecycle()
            : m.apps_deliveries_class_interactive()}
        </span>
        {#if versionNumber !== undefined}
          <span class="font-mono text-xs text-muted-foreground">
            {m.apps_versions_number({ number: versionNumber })}
          </span>
        {/if}
      </div>
    </div>
    <p class="mt-0.5 pl-7 text-[13px] {failed ? 'text-foreground' : 'text-muted-foreground'}">
      {details.join(" · ")}
    </p>
    <p class="mt-0.5 pl-7 text-xs text-muted-foreground">
      <time datetime={delivery.createdAt.toISOString()}>
        {formatAppDateTime(delivery.createdAt)}
      </time>
      {#if delivery.failure}
        <span aria-hidden="true">·</span>
        <code class="font-mono">{delivery.failure}</code>
      {/if}
    </p>
  </div>
  {#if canReplay && delivery.status === "dead" && delivery.class === "lifecycle"}
    <Button
      variant="outline"
      class="h-8 shrink-0 rounded-full px-3 text-[13px]"
      disabled={replaying}
      aria-label={m.apps_deliveries_replay_label({ type: delivery.type })}
      onclick={() => onReplay(delivery)}
    >
      {#if replaying}
        <LoaderCircle class="size-3.5 animate-spin" aria-hidden="true" />
      {:else}
        <RotateCcw class="size-3.5" aria-hidden="true" />
      {/if}
      {m.apps_deliveries_replay()}
    </Button>
  {/if}
</li>
