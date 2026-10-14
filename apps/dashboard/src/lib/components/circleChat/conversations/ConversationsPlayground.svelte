<script lang="ts">
  import type { LineStoryState } from "$lib/components/circleChat/linePendingStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ConversationsFilters } from "./conversationsFilters";
  import type { ConversationsStoryState } from "./conversationsStoryViews";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
  import { STORY_TEAM } from "$lib/components/circleChat/pane/paneStoryViews";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
  import ConversationsStoryScene from "./ConversationsStoryScene.svelte";
  import { NO_CONVERSATIONS_FILTERS } from "./conversationsFilters";
  import { conversationsViewFor } from "./conversationsStoryViews";

  interface Props {
    state?: ConversationsStoryState;
    filters?: Partial<ConversationsFilters>;
    openKey?: string;
    theme?: StoryTheme;
    count?: number;
    describing?: LineStoryState;
    longStatus?: boolean;
    crowd?: boolean;
  }

  const {
    state = "populated",
    filters = {},
    openKey,
    theme,
    count = 0,
    describing,
    longStatus = false,
    crowd = false,
  }: Props = $props();

  const viewFor = $derived(conversationsViewFor({ state, count, describing, longStatus, crowd }));
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => viewFor(queryName, args)}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <ConversationsStoryScene
    initialFilters={{ ...NO_CONVERSATIONS_FILTERS, ...filters }}
    initialOpen={openKey === undefined ? undefined : postIdOf(openKey)}
  />
</ChatStoryProvider>
