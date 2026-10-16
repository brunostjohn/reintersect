<script lang="ts">
  import type { AppInvocationActions, AppInvocationRow } from "./types";
  import AppInvocationLine from "./AppInvocationLine.svelte";
  import AppInvocationNoticeCard from "./AppInvocationNoticeCard.svelte";
  import AppPrivateAnswerCard from "./AppPrivateAnswerCard.svelte";
  import { invocationPresentation } from "./invocationPresentation";

  interface Props {
    invocation: AppInvocationRow;
    actions: AppInvocationActions;
    onRunAgain?: () => void;
    lineClass?: string;
    cardClass?: string;
  }

  const { invocation, actions, onRunAgain, lineClass, cardClass }: Props = $props();

  const presentation = $derived(invocationPresentation(invocation));
</script>

{#if presentation.kind === "pending"}
  <AppInvocationLine {invocation} class={lineClass} />
{:else if presentation.kind === "notice"}
  <AppInvocationNoticeCard
    {invocation}
    notice={presentation.notice}
    onDismiss={() => actions.dismiss(invocation.id)}
  />
{:else}
  <AppPrivateAnswerCard
    {invocation}
    class={cardClass}
    sharing={actions.isSharing(invocation.id)}
    onShare={() => actions.share(invocation.id)}
    onDismiss={() => actions.dismiss(invocation.id)}
    {onRunAgain}
  />
{/if}
