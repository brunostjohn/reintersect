<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Sidebar } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import StaticItems from "./StaticItems.svelte";

  interface Props {
    theme?: StoryTheme;
    drafts?: number;
    unreadStories?: number;
    loading?: boolean;
  }

  const { theme, drafts = 2, unreadStories = 0, loading = false }: Props = $props();

  const DRAFTS_QUERY = "postDrafts.mine";

  const STORY_READER_QUERY = "stories.reader";

  const UNREAD_STORIES_QUERY = "stories.unreadCount";

  const HOUR_MS = 60 * 60 * 1000;

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  setContext(AUTH_CTX_KEY, SESSION);

  const unreadStory = (index: number) => ({
    id: `story-${index}`,
    createdAt: 0,
    readThroughAt: null,
    memberReads: undefined,
    revisions: [{ at: 2 * HOUR_MS }],
    phaseChanges: [],
  });

  const rowsFor = (queryName: string | undefined) => {
    if (queryName === STORY_READER_QUERY) return { id: SESSION.memberId, createdAt: HOUR_MS };
    if (queryName === UNREAD_STORIES_QUERY)
      return Array.from({ length: unreadStories }, (_, index) => unreadStory(index));

    return queryName === DRAFTS_QUERY
      ? Array.from({ length: drafts }, (_, index) => ({ id: `draft-${index}` }))
      : [];
  };

  setStoryZero((queryName) =>
    loading
      ? { current: undefined, details: UNKNOWN }
      : { current: rowsFor(queryName), details: COMPLETE },
  );
</script>

<PrimitiveStoryFrame {theme} width="narrow">
  <Sidebar.Provider class="min-h-0 flex-col" style="--sidebar-width: 18rem;">
    <StaticItems />
  </Sidebar.Provider>
</PrimitiveStoryFrame>
