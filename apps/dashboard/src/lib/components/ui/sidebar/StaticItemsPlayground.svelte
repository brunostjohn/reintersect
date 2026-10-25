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
    loading?: boolean;
  }

  const { theme, drafts = 2, loading = false }: Props = $props();

  const DRAFTS_QUERY = "postDrafts.mine";

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  setContext(AUTH_CTX_KEY, SESSION);

  const rowsFor = (queryName: string | undefined) =>
    queryName === DRAFTS_QUERY
      ? Array.from({ length: drafts }, (_, index) => ({ id: `draft-${index}` }))
      : [];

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
