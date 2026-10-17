<script lang="ts">
  import type { CallNudgeOutcome } from "$lib/components/calls/types";
  import type { AskToJoinState } from "./askToJoin";
  import type { EchoActionVariant } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import { cn } from "@reintersect/ui/utils";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { askToJoinLabel, canAsk, isSettled } from "./askToJoin";
  import { ECHO_ACTION_CLASSES } from "./echoAction";

  interface Props {
    memberId: string;
    onnudge: (memberId: string) => Promise<CallNudgeOutcome>;
    onrequested?: () => void;
    variant?: EchoActionVariant;
    class?: string;
  }

  const { memberId, onnudge, onrequested, variant = "pill", class: className }: Props = $props();

  let phase = $state<AskToJoinState>("idle");

  const styles = $derived(ECHO_ACTION_CLASSES[variant]);
  const label = $derived(askToJoinLabel(phase));
  const checked = $derived(phase === "sent" || variant === "inline");

  const ask = async () => {
    if (!canAsk(phase)) return;

    phase = "pending";
    onrequested?.();
    phase = await onnudge(memberId).catch((): CallNudgeOutcome => "failed");
  };
</script>

{#if isSettled(phase)}
  <span class={cn(styles.status, className)} role="status">
    {#if checked}
      <span class={styles.icon}><Check class="size-3.5" aria-hidden="true" /></span>
    {/if}
    <span class={styles.label}>{label}</span>
  </span>
{:else}
  <button
    type="button"
    class={cn(styles.button, phase === "failed" && styles.retry, className)}
    disabled={phase === "pending"}
    aria-busy={phase === "pending"}
    onclick={() => void ask()}
  >
    {#if phase === "pending"}
      <CallSpinner class="text-muted-foreground" />
    {/if}
    {label}
  </button>
{/if}
