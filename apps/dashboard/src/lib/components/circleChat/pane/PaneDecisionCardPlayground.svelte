<script module lang="ts">
  import { paneDecisionBody } from "./paneRows";
  import { storyCard, storyDecisionDocument } from "./paneStoryFixtures";
  import { DECIDED } from "./paneStorySpecs";

  export type DecisionCardState = "current" | "superseded" | "loading" | "error" | "removed";

  const CARD = storyCard(DECIDED);

  const OLDER = {
    title: "Retry webhooks for 6 hours, then drop them",
    statement: "Failed webhook deliveries retry three times over 6 hours, then drop.",
    points: ["Kai owns the retry schedule."],
  };

  const OLDER_DECISION = {
    id: "decision-webhook-timeouts-older",
    postId: CARD.id,
    titleText: OLDER.title,
    summaryText: OLDER.statement,
    document: storyDecisionDocument({ ...OLDER, after: "w056", by: "theo" }),
    createdAt: CARD.createdAt,
    updatedAt: CARD.createdAt,
    post: { currentDecisionId: CARD.post.currentDecision?.id ?? null },
  };
</script>

<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import PaneDecisionCard from "./PaneDecisionCard.svelte";
  import { FAILED, LOADING_ONE, view } from "./paneStoryViews";

  interface Props {
    state?: DecisionCardState;
    updated?: boolean;
    theme?: StoryTheme;
  }

  const { state = "current", updated = false, theme }: Props = $props();

  const current = paneDecisionBody(CARD.post);
  const decisionId = $derived(
    state === "current" ? (current?.id ?? OLDER_DECISION.id) : OLDER_DECISION.id,
  );

  const decisionView = (): StoryZeroView => {
    if (state === "loading") return LOADING_ONE;
    if (state === "error") return FAILED;

    return view(state === "removed" ? undefined : OLDER_DECISION);
  };
</script>

<ChatStoryProvider
  viewFor={(queryName) => (queryName === "decisions.byId" ? decisionView() : view(undefined))}
  {theme}
  width="column"
>
  <div class="py-3" data-pane-decision-story={state}>
    <PaneDecisionCard
      {decisionId}
      postId={CARD.id}
      {updated}
      at={CARD.phaseChangedAt}
      current={state === "current" || state === "superseded" ? current : null}
    />
  </div>
</ChatStoryProvider>
