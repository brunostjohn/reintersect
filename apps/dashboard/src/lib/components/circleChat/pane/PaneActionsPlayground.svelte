<script module lang="ts">
  import type { ConversationSpec, StoryCard } from "./paneStoryFixtures";
  import { Array } from "effect";
  import {
    BACKEND_SPECS,
    DECIDED,
    DISCUSSING,
    LONG_HISTORY,
    SHORT,
    STARTED_AS_POST,
  } from "./paneStorySpecs";
  import { storyCards } from "./paneStoryViews";

  export type PaneActionsScenario =
    | "short"
    | "discussing"
    | "decided"
    | "startedAsPost"
    | "longHistory";

  const SCENARIOS: Record<PaneActionsScenario, ConversationSpec> = {
    short: SHORT,
    discussing: DISCUSSING,
    decided: DECIDED,
    startedAsPost: STARTED_AS_POST,
    longHistory: LONG_HISTORY,
  };

  const cardsFor = (spec: ConversationSpec) =>
    storyCards(Array.map(BACKEND_SPECS, (each) => (each.key === spec.key ? spec : each)));

  const notEngagedRow = (row: StoryCard): StoryCard => ({
    ...row,
    phase: "discussing",
    engaged: false,
    statusChanges: [],
  });
</script>

<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { LineStoryState } from "$lib/components/circleChat/linePendingStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryDecisionRun } from "./paneStoryPosts";
  import type { StoryViewFor } from "./paneStoryViews";
  import { Option } from "effect";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { describingRow } from "$lib/components/circleChat/linePendingStoryFixtures";
  import CircleChatViewSlot from "$lib/components/circleChat/shell/CircleChatViewSlot.svelte";
  import { paneStorySource } from "$lib/components/stories/pane/paneStoryLineFixtures";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import PaneStoryScene from "./PaneStoryScene.svelte";
  import { storyPost, storyQueuedRun, storyReadOnlyConnection } from "./paneStoryPosts";
  import { STORY_NOW, STORY_VIEWER } from "./paneStorySpecs";
  import { decodeStoryArgs, paneViewFor, STORY_TEAM, view } from "./paneStoryViews";

  interface Props {
    scenario?: PaneActionsScenario;
    resources?: number;
    run?: boolean;
    readOnly?: boolean;
    decisionLoading?: boolean;
    decisionRun?: StoryDecisionRun;
    reactions?: boolean;
    describing?: LineStoryState;
    notEngaged?: boolean;
    lineHidden?: boolean;
    stories?: ReadonlyArray<StoryPageRow>;
    theme?: StoryTheme;
  }

  const {
    scenario = "discussing",
    resources = 0,
    run = false,
    readOnly = false,
    decisionLoading = false,
    decisionRun,
    reactions = false,
    describing,
    notEngaged = false,
    lineHidden = false,
    stories = [],
    theme,
  }: Props = $props();

  const spec = $derived(SCENARIOS[scenario]);
  const postId = $derived(postIdOf(spec.key));
  const cards = $derived.by(() => {
    const built = cardsFor(spec);
    const entry = built.get(postId);

    if (entry === undefined || (describing === undefined && !notEngaged && !lineHidden)) {
      return built;
    }

    const engagement = notEngaged ? notEngagedRow(entry.card) : entry.card;
    const shown = lineHidden ? { ...engagement, lineShown: false } : engagement;
    const row =
      describing === undefined ? shown : describingRow(shown, { describing, now: STORY_NOW });

    return new Map([...built, [postId, { ...entry, card: row }]]);
  });
  const base = $derived(paneViewFor({ state: "ready", cards }));
  const card = $derived(cards.get(postId)?.card);

  const forThisPost = (args: unknown) =>
    Option.getOrUndefined(decodeStoryArgs(args))?.postId === postId;

  const viewFor: StoryViewFor = (queryName, args) => {
    if (queryName === "posts.thisPost" && card && forThisPost(args)) {
      return view(storyPost({ card, resources, decisionLoading, decisionRun, reactions }));
    }
    if (queryName === "ai.conversationsForPost" && forThisPost(args)) {
      return view(run ? storyQueuedRun(postId) : []);
    }
    if (queryName === "connect.forCircle") {
      return view(readOnly ? storyReadOnlyConnection : undefined);
    }
    if (queryName === "stories.forConversation" && forThisPost(args)) {
      return view(Array.map(stories, paneStorySource));
    }

    return base(queryName, args);
  };
</script>

<ChatStoryProvider
  {viewFor}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <PaneStoryScene conversationId={postId} now={STORY_NOW}>
    <CircleChatViewSlot now={STORY_NOW} />
  </PaneStoryScene>
</ChatStoryProvider>
