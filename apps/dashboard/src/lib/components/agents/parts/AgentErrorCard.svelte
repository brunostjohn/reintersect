<script lang="ts">
  import type { PartByType } from "./types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import {
    errorActions,
    formatResetIn,
    retryProgress,
  } from "$lib/components/agents/parts/agentErrorPresentation";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";

  interface Props {
    data: NonNullable<PartByType<"data-agentError">["data"]>;
    canWrite?: boolean;
    onRetry?: () => void;
    onDismiss?: () => void;
    class?: string;
  }

  const { data, canWrite = false, onRetry, onDismiss, class: className }: Props = $props();

  const isRetrying = $derived(data.phase === "retrying");
  const isRecovered = $derived(data.phase === "recovered");
  const actions = $derived(errorActions(data));
  const canRetry = $derived(actions.retry && onRetry !== undefined);
  const canStartFresh = $derived(actions.freshSession && canWrite && onRetry !== undefined);
  const progress = $derived(retryProgress(data));

  const resetsIn = $derived(
    data.resetsAt === undefined
      ? undefined
      : formatResetIn(data.resetsAt, Math.floor(Date.now() / 1000)),
  );
</script>

{#if data.phase !== undefined && data.title !== undefined}
  {#if isRecovered}
    <div
      class={cn("text-muted-foreground my-2 flex items-center gap-2 text-xs", className)}
      data-testid="agent-error-recovered"
    >
      <CircleCheck class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{m.agents_activity_error_recovered({ title: data.title })}</span>
    </div>
  {:else}
    <div
      class={cn(
      "@container my-3 w-full rounded-2xl border p-4",
      isRetrying ? "border-border bg-muted/40" : "border-destructive/40 bg-destructive/5",
      className,
    )}
      role={isRetrying ? "status" : "alert"}
      data-testid="agent-error-card"
    >
      <div class="flex flex-col gap-3 @md:flex-row @md:items-start">
        <div class="flex min-w-0 flex-1 items-start gap-3">
          <span
            class="mt-0.5 shrink-0 {isRetrying ? 'text-muted-foreground' : 'text-destructive'}"
            aria-hidden="true"
          >
            {#if isRetrying}
              <LoaderCircle class="size-4 animate-spin" />
            {:else}
              <TriangleAlert class="size-4" />
            {/if}
          </span>

          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <p class="text-sm font-medium">{data.title}</p>
            {#if data.detail}
              <p class="text-muted-foreground text-sm">{data.detail}</p>
            {/if}
            {#if resetsIn || progress}
              <p class="text-muted-foreground text-xs">
                {#if progress}
                  {progress}
                {/if}
                {#if progress && resetsIn}
                  ·
                {/if}
                {#if resetsIn}
                  {m.agents_activity_error_resets({ resetsIn })}
                {/if}
              </p>
            {/if}
          </div>
        </div>

        {#if canRetry || canStartFresh || actions.reconnect || onDismiss}
          <div class="flex shrink-0 items-center gap-2 @md:self-center">
            {#if canRetry}
              <Button variant={actions.reconnect ? "ghost" : "outline"} size="sm" onclick={onRetry}>
                <RotateCcw class="size-3.5" />
                {m.common_actions_try_again()}
              </Button>
            {/if}
            {#if canStartFresh}
              <Button variant="outline" size="sm" onclick={onRetry}>
                <RotateCcw class="size-3.5" />
                {m.agents_errors_start_fresh_session()}
              </Button>
            {/if}
            {#if onDismiss}
              <Button variant="ghost" size="sm" onclick={onDismiss}>
                {m.common_actions_dismiss()}
              </Button>
            {/if}
            {#if actions.reconnect}
              <Button variant="outline" size="sm" onclick={() => (providerConnection.open = true)}>
                {m.common_actions_reconnect()}
              </Button>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  {/if}
{/if}
