<script module lang="ts">
  const trackedDecisionViews = new Set<string>();
</script>

<script lang="ts">
  import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { DecisionPublicLink, DecisionPublicLinkEntry } from "./decisionBlockContext.svelte";
  import type { DecisionPost } from "./types";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { usePublicLink } from "$lib/components/publicLinks/usePublicLink.svelte";
  import { usePostDecisionState } from "$lib/components/teams/postView/postDecisionState.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import DecisionBlockView from "./DecisionBlockView.svelte";
  import { postPublicLinkSource } from "./PostPublicLink.svelte";

  interface Props {
    post: DecisionPost;
  }

  const { post }: Props = $props();

  const auth = useAuthContext();
  const decisions = usePostDecisionState();
  const startup = useAppStartup();

  let publicLinkOpen = $state(false);
  let publicLinkEntry = $state<DecisionPublicLinkEntry>("decision_menu");

  const publicLinkSource = $derived<PublicLinkSource | undefined>(
    decisions.decision === null
      ? undefined
      : {
          kind: "decision",
          postId: post.id,
          teamId: post.teamId,
          currentDecisionId: decisions.decision.id,
          unsupported: postPublicLinkSource(post).unsupported,
        },
  );
  const publicLinkStore = usePublicLink(() => publicLinkSource);
  const publicLink = $derived<DecisionPublicLink>({
    shared: publicLinkStore.link !== undefined,
    shareable: publicLinkStore.shareable,
    open: (entry) => {
      publicLinkEntry = entry;
      publicLinkOpen = true;
    },
  });

  $effect(() => {
    const { decision } = decisions;
    if (startup?.pending || decision === null) return;

    const key = `${decision.id}:${decision.updatedAt}`;
    if (trackedDecisionViews.has(key)) return;

    trackedDecisionViews.add(key);
    analytics.capture("decision_viewed", {
      decision_id: decision.id,
      post_id: decision.postId,
      target_circle_id: post.teamId,
      is_resolver: decision.resolvedById === auth.memberId,
      is_participant: decision.participants.some(
        (participant) => participant.memberId === auth.memberId,
      ),
      decision_surface: "post",
    });
  });
</script>

<DecisionBlockView {decisions} {publicLink} />

{#if publicLinkOpen && publicLinkSource !== undefined}
  <PublicLinkDialog bind:open={publicLinkOpen} source={publicLinkSource} entry={publicLinkEntry} />
{/if}
