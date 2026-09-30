<script lang="ts">
  import type { CallDoIt, CallEcho, DoItStart } from "$lib/components/calls/types";
  import type { DoItAttempt } from "./doIt";
  import type { EchoActionVariant } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { cn, Tooltip } from "@reintersect/ui";
  import { resolve } from "$app/paths";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { canDoIt, doItLabel, doItPhase, isDoItButton } from "./doIt";
  import { ECHO_ACTION_CLASSES } from "./echoAction";

  interface Props {
    echo: CallEcho;
    doIt: CallDoIt | null;
    ondoit: (echo: CallEcho) => Promise<DoItStart>;
    blocked?: boolean;
    variant?: EchoActionVariant;
    class?: string;
  }

  const {
    echo,
    doIt,
    ondoit,
    blocked = false,
    variant = "pill",
    class: className,
  }: Props = $props();

  const agentNoun = useAgentNoun();
  const hintId = $props.id();

  let attempt = $state<DoItAttempt>(null);

  const styles = $derived(ECHO_ACTION_CLASSES[variant]);
  const inline = $derived(variant === "inline");
  const phase = $derived(doItPhase({ doIt, attempt, blocked }));
  const label = $derived(doItLabel(phase, { name: doIt?.name ?? null, noun: agentNoun.lower }));
  const hint = $derived(m.calls_panel_do_it_no_model({ noun: agentNoun.lower }));
  const spinning = $derived(phase === "running" || (inline && phase === "taken"));

  const start = async () => {
    if (!canDoIt(phase)) return;

    attempt = "pending";
    attempt = await ondoit(echo).catch((): DoItStart => "failed");
  };
</script>

{#snippet pill(triggerProps: Record<string, unknown> = {})}
  <button
    {...triggerProps}
    type="button"
    class={cn(
      styles.button,
      phase === "startFailed" && styles.retry,
      phase === "noModel" && styles.inert,
      className,
    )}
    disabled={phase === "pending"}
    aria-disabled={phase === "noModel" || undefined}
    aria-busy={phase === "pending"}
    aria-describedby={phase === "noModel" ? hintId : undefined}
    onclick={() => void start()}
  >
    {#if phase === "pending"}
      <CallSpinner class="text-muted-foreground" />
    {/if}
    {label}
  </button>
{/snippet}

{#if phase === "noModel"}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        {@render pill(props)}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>{hint}</Tooltip.Content>
  </Tooltip.Root>
  <span id={hintId} class="sr-only">{hint}</span>
{:else if isDoItButton(phase)}
  {@render pill()}
{:else if doIt !== null && phase !== "running"}
  <a href={resolve(`/agents/${doIt.conversationId}`)} class={cn(styles.link, className)}>
    {#if phase === "done"}
      <span class={styles.icon}><CircleCheck class="size-3.5" aria-hidden="true" /></span>
    {:else if inline}
      <span class={styles.icon}><CircleAlert class="size-3.5" aria-hidden="true" /></span>
    {/if}
    <span class={styles.label}>{label}</span>
    <span class="sr-only">{m.calls_panel_system_open_run()}</span>
    <span class={styles.icon}><ArrowUpRight class="size-3.5" aria-hidden="true" /></span>
  </a>
{:else}
  <span class={cn(styles.status, className)} role="status">
    {#if spinning}
      <span class={styles.icon}><CallSpinner /></span>
    {/if}
    <span class={styles.label}>{label}</span>
  </span>
{/if}
