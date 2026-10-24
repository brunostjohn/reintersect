<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ConversationsDisplay, ConversationsFilters } from "./conversationsFilters";
  import type { ConversationsStoryState } from "./conversationsStoryViews";
  import type { ConversationsStoryUnengaged } from "./unengagedStoryCards";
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
    initialDisplay?: ConversationsDisplay;
    openKey?: string;
    theme?: StoryTheme;
    count?: number;
    longStatus?: boolean;
    crowd?: boolean;
    unengaged?: ConversationsStoryUnengaged;
    lineHidden?: boolean;
  }

  const {
    state = "populated",
    filters = {},
    initialDisplay = "table",
    openKey,
    theme,
    count = 0,
    longStatus = false,
    crowd = false,
    unengaged = "none",
    lineHidden = false,
  }: Props = $props();

  const viewFor = $derived(
    conversationsViewFor({ state, count, longStatus, crowd, unengaged, lineHidden }),
  );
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
    {initialDisplay}
    initialOpen={openKey === undefined ? undefined : postIdOf(openKey)}
  />
</ChatStoryProvider>
