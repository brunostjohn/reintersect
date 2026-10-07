<script lang="ts">
  import type { ConnectedProviderRecord } from "$lib/components/ui/settings/parts/agents/providerRow";
  import type { PartByType } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { Option } from "effect";
  import AgentErrorCard from "$lib/components/agents/parts/AgentErrorCard.svelte";
  import {
    accountReadyFor,
    nextAccountTick,
  } from "$lib/components/agents/parts/agentErrorPresentation";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

  interface Props {
    data: NonNullable<PartByType<"data-agentError">["data"]>;
    conversationId: string | undefined;
    assistantMessageId: string;
    canWrite: boolean;
    onRetry?: () => void;
  }

  const { data, conversationId, assistantMessageId, canWrite, onRetry }: Props = $props();

  const accounts = useZeroQuery(() => queries.ai.modelProviders({}));
  const resume = useZeroMutation(() => ({
    mutator: mutators.ai.resumeWhenAvailable,
    errorMessage: m.agents_errors_resume_failed(),
  }));

  let nowMs = $state(Date.now());

  const accountsKnown = $derived(!accounts.loading && accounts.error === undefined);
  const accountClock = $derived({
    provider: data.provider,
    accounts: (accounts.current ?? []) as readonly ConnectedProviderRecord[],
    nowMs,
  });
  const accountReady = $derived(!accountsKnown || accountReadyFor(accountClock));

  const resumeWhenAvailable = $derived(
    canWrite && onRetry !== undefined && conversationId !== undefined
      ? () => void resume.mutate({ conversationId, assistantMessageId })
      : undefined,
  );

  $effect(() => {
    const tick = nextAccountTick(accountClock);

    if (Option.isNone(tick)) return;

    const timer = setTimeout(() => (nowMs = Date.now()), tick.value);

    return () => clearTimeout(timer);
  });
</script>

<AgentErrorCard
  {data}
  {canWrite}
  {accountReady}
  {onRetry}
  onResumeWhenAvailable={resumeWhenAvailable}
/>
