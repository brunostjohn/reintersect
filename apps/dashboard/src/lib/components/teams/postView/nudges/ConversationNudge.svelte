<script lang="ts">
  import type { ConversationNudgeKind } from "$lib/analytics/types";
  import type { ConversationNudgesState } from "./useConversationNudges.svelte";
  import Bot from "@lucide/svelte/icons/bot";
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { watch } from "runed";
  import { useAgentNoun } from "$lib/preferences";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import NudgeCard from "./NudgeCard.svelte";

  interface Props {
    nudges: ConversationNudgesState;
    kind: ConversationNudgeKind;
    class?: string;
  }

  const { nudges, kind, class: className }: Props = $props();

  const agentNoun = useAgentNoun();
  const startup = useAppStartup();

  const active = $derived(nudges.nudge === kind);
  const blocked = $derived(kind === "execute" && nudges.blockedBy !== undefined);

  const heading = $derived.by(() => {
    if (kind === "decide") return m.circles_nudge_decide_heading();
    if (blocked) {
      return m.circles_nudge_execute_blocked_heading({ nounIndefinite: agentNoun.indefinite });
    }

    return m.circles_nudge_execute_heading({ nounIndefinite: agentNoun.indefinite });
  });
  const body = $derived.by(() => {
    if (kind === "decide") return nudges.body;
    if (blocked) {
      return m.circles_nudge_execute_blocked_body({ nounTitlePlural: agentNoun.titlePlural });
    }

    return m.circles_nudge_execute_body();
  });
  const action = $derived.by(() => {
    if (kind === "decide") return m.circles_resolve_action();

    return blocked ? m.circles_nudge_connect_plan() : m.circles_execute_action();
  });

  watch(
    () => active && !startup?.pending,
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
    dismissLabel={m.circles_nudge_hide()}
    class={className}
    onAction={act}
    onDismiss={() => nudges.dismiss(kind)}
  />
{/if}
