<script lang="ts">
  import type { ConversationNudgeKind } from "$lib/analytics/types";
  import type { ConversationNudgesState } from "./useConversationNudges.svelte";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { watch } from "runed";
  import { useAgentNoun } from "$lib/preferences";
  import NudgeCard from "./NudgeCard.svelte";

  interface Props {
    nudges: ConversationNudgesState;
    kind: ConversationNudgeKind;
    class?: string;
  }

  const { nudges, kind, class: className }: Props = $props();

  const agentNoun = useAgentNoun();

  const active = $derived(nudges.nudge === kind);
  const blocked = $derived(kind === "execute" && nudges.blockedBy !== undefined);

  const heading = $derived.by(() => {
    if (kind === "decide") return "Ready to decide?";
    if (blocked) return `Decided. Connect a plan to hand the work to ${agentNoun.indefinite}.`;

    return `Decided. Hand the work to ${agentNoun.indefinite}.`;
  });
  const body = $derived.by(() => {
    if (kind === "decide") return nudges.body;
    if (blocked) return `${agentNoun.titlePlural} run on your own Claude or ChatGPT plan.`;

    return "It does the work in your tools, with the reasoning attached.";
  });
  const action = $derived.by(() => {
    if (kind === "decide") return "Resolve";

    return blocked ? "Connect plan" : "Execute";
  });

  watch(
    () => active,
    (isActive) => {
      if (isActive) nudges.shown(kind);
    },
  );

  const act = () => {
    if (kind === "decide") {
      nudges.decide();

      return;
    }

    if (blocked) {
      nudges.connectPlan();

      return;
    }

    nudges.execute();
  };
</script>

{#if active}
  <NudgeCard
    Icon={kind === "decide" ? Gavel : Bot}
    {heading}
    {body}
    {action}
    dismissLabel="Hide this suggestion"
    class={className}
    onAction={act}
    onDismiss={() => nudges.dismiss(kind)}
  />
{/if}
