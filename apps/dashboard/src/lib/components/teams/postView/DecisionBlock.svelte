<script module lang="ts">
  const trackedDecisionViews = new Set<string>();
</script>

<script lang="ts">
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import DecisionBlockView from "./DecisionBlockView.svelte";

  interface Props {
    teamId: string;
  }

  const { teamId }: Props = $props();

  const auth = useAuthContext();
  const decisions = usePostDecisionState();
  const startup = useAppStartup();

  $effect(() => {
    const { decision } = decisions;
    if (startup?.pending || decision === null) return;

    const key = `${decision.id}:${decision.updatedAt}`;
    if (trackedDecisionViews.has(key)) return;

    trackedDecisionViews.add(key);
    analytics.capture("decision_viewed", {
      decision_id: decision.id,
      post_id: decision.postId,
      target_circle_id: teamId,
      is_resolver: decision.resolvedById === auth.memberId,
      is_participant: decision.participants.some(
        (participant) => participant.memberId === auth.memberId,
      ),
      decision_surface: "post",
    });
  });
</script>

<DecisionBlockView {decisions} />
