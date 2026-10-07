<script lang="ts">
  import type { PartByType } from "./types";
  import AlarmClock from "@lucide/svelte/icons/alarm-clock";
  import ArrowLeftRight from "@lucide/svelte/icons/arrow-left-right";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Clock from "@lucide/svelte/icons/clock";
  import GitPullRequestDraft from "@lucide/svelte/icons/git-pull-request-draft";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { Option } from "effect";
  import {
    errorActions,
    formatResetIn,
    formatResumeAt,
    isAgentNote,
    nextClockTick,
    resumeScheduled,
    retryProgress,
  } from "$lib/components/agents/parts/agentErrorPresentation";
  import { providerConnection } from "$lib/components/ui/settings/parts/agents/connect/providerConnection.svelte";

  interface Props {
    data: NonNullable<PartByType<"data-agentError">["data"]>;
    canWrite?: boolean;
    accountReady?: boolean;
    onRetry?: () => void;
    onResumeWhenAvailable?: () => void;
    onDismiss?: () => void;
    class?: string;
  }

  const {
    data,
    canWrite = false,
    accountReady = false,
    onRetry,
    onResumeWhenAvailable,
    onDismiss,
    class: className,
  }: Props = $props();

  let nowMs = $state(Date.now());

  const isRetrying = $derived(data.phase === "retrying");
  const isRecovered = $derived(data.phase === "recovered");
  const isNote = $derived(isAgentNote(data));
  const isScheduled = $derived(resumeScheduled(data, nowMs));
  const isQuiet = $derived(isRetrying || isScheduled);
  const actions = $derived(errorActions(data, { nowMs, accountReady }));
  const canRetry = $derived(actions.retry && onRetry !== undefined);
  const canStartFresh = $derived(actions.freshSession && canWrite && onRetry !== undefined);
  const canResumeLater = $derived(actions.resumeLater && onResumeWhenAvailable !== undefined);
  const canAddAccount = $derived(actions.addAccount && onRetry !== undefined);
  const progress = $derived(retryProgress(data));

  const resumesAt = $derived(
    isScheduled && data.nextAttemptAt !== undefined
      ? formatResumeAt(data.nextAttemptAt, nowMs)
      : undefined,
  );
  const resetsIn = $derived(
    data.resetsAt === undefined || resumesAt !== undefined
      ? undefined
      : formatResetIn(data.resetsAt, Math.floor(nowMs / 1000)),
  );

  $effect(() => {
    const tick = nextClockTick(data, nowMs);

    if (Option.isNone(tick)) return;

    const timer = setTimeout(() => (nowMs = Date.now()), tick.value);

    return () => clearTimeout(timer);
  });
</script>

{#if data.phase !== undefined && data.title !== undefined}
  {#if isNote}
    <div
      class={cn("text-muted-foreground my-2 flex items-center gap-2 text-xs", className)}
      data-testid="agent-note"
    >
      {#if data.kind === "draft-published"}
        <GitPullRequestDraft class="size-3.5 shrink-0" aria-hidden="true" />
      {:else}
        <ArrowLeftRight class="size-3.5 shrink-0" aria-hidden="true" />
      {/if}
      <span>{data.title}</span>
    </div>
  {:else if isRecovered}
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
        isQuiet ? "border-border bg-muted/40" : "border-destructive/40 bg-destructive/5",
        className,
      )}
      role={isQuiet ? "status" : "alert"}
      data-testid="agent-error-card"
    >
      <div class="flex flex-col gap-3 @md:flex-row @md:items-start">
        <div class="flex min-w-0 flex-1 items-start gap-3">
          <span
            class="mt-0.5 shrink-0 {isQuiet ? 'text-muted-foreground' : 'text-destructive'}"
            aria-hidden="true"
          >
            {#if isRetrying}
              <LoaderCircle class="size-4 animate-spin" />
            {:else if isScheduled}
              <Clock class="size-4" />
            {:else}
              <TriangleAlert class="size-4" />
            {/if}
          </span>

          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <p class="text-sm font-medium">{data.title}</p>
            {#if data.detail}
              <p class="text-muted-foreground text-sm">{data.detail}</p>
            {/if}
            {#if resumesAt}
              <p class="text-muted-foreground text-xs" data-testid="agent-error-resumes-at">
                {resumesAt}
              </p>
            {:else if resetsIn || progress}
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

        {#if canRetry || canStartFresh || canResumeLater || canAddAccount || actions.reconnect || onDismiss}
          <div class="flex shrink-0 flex-wrap items-center gap-2 @md:self-center">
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
            {#if canResumeLater}
              <Button variant="outline" size="sm" onclick={onResumeWhenAvailable}>
                <AlarmClock class="size-3.5" />
                {m.agents_errors_resume_when_available()}
              </Button>
            {/if}
            {#if canAddAccount}
              <Button variant="ghost" size="sm" onclick={() => (providerConnection.open = true)}>
                <UserPlus class="size-3.5" />
                {m.agents_errors_add_account()}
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
