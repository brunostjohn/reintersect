<script lang="ts">
  import type { Snippet } from "svelte";
  import { settledQuery } from "@reintersect/tiptap-svelte";
  import { setIntegrationAppAdapter } from "@reintersect/tiptap-svelte/integrationBlocks";
  import { untrack } from "svelte";
  import {
    STORY_APP_ID,
    STORY_DEPLOY_TREE,
    STORY_PLACED_BLOCK_ID,
  } from "$lib/components/agents/integrations/storyFixtures";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { provideZeroIntegrationBlockData } from "$lib/components/editor/adapters/integrationBlockData.svelte";
  import { IntegrationBlockPreviews } from "$lib/components/editor/adapters/integrationBlockPreviews.svelte";

  type StoryPlacedBlock = "live" | "loading" | "removed";

  interface Props {
    children: Snippet;
    placedBlock: StoryPlacedBlock;
  }

  const { children, placedBlock }: Props = $props();

  const VIEWER = { id: "member-story", role: "member", user: { name: "Maya Chen" } };

  const PLACED_ROW = {
    id: STORY_PLACED_BLOCK_ID,
    appId: STORY_APP_ID,
    revision: 4,
    final: false,
    tree: STORY_DEPLOY_TREE,
    summary: STORY_DEPLOY_TREE.attrs.summary,
    reopenable: false,
    createdByMemberId: VIEWER.id,
    teamId: "circle-story",
    audienceSlots: [],
    staleAfter: null,
    install: { kind: "Workspace", memberId: null },
  };

  const blockView = () =>
    untrack(() => {
      if (placedBlock === "loading") return { current: undefined, details: UNKNOWN };
      if (placedBlock === "removed") return { current: undefined, details: COMPLETE };

      return { current: PLACED_ROW, details: COMPLETE };
    });

  setStoryZero((queryName) => {
    if (queryName === "integrationBlocks.byId") return blockView();
    if (queryName === "people.meMember") return { current: VIEWER, details: COMPLETE };

    return { current: [], details: COMPLETE };
  });
  provideZeroIntegrationBlockData(new IntegrationBlockPreviews());
  setIntegrationAppAdapter({ useApp: () => settledQuery({ name: "Acme Deploys" }) });
</script>

{@render children()}
