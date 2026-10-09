<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryRows } from "./publicLinksStoryZero";
  import type { PublicLinkRow, PublicRecapRow } from "./types";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { newestShareFirst, newestSnapshotFirst, storyList } from "./publicLinksStoryZero";

  interface Props {
    children: Snippet;
    links?: StoryRows<PublicLinkRow>;
    recaps?: StoryRows<PublicRecapRow>;
    workspaceEnabled?: boolean;
  }

  const {
    children,
    links = "loading",
    recaps = "loading",
    workspaceEnabled = true,
  }: Props = $props();

  const appShell = setAppShellContext();

  const linkList = $derived(storyList({ rows: links, newestFirst: newestSnapshotFirst }));
  const recapList = $derived(storyList({ rows: recaps, newestFirst: newestShareFirst }));

  setStoryZero(
    (queryName, args) => {
      if (queryName === "publicLinks.myLinks") return linkList.page(args);
      if (queryName === "publicLinks.myLink") return linkList.single(args);
      if (queryName === "publicLinks.myRecaps") return recapList.page(args);
      if (queryName === "publicLinks.myRecap") return recapList.single(args);

      return {
        current: { id: "organization-story", publicLinksEnabled: workspaceEnabled },
        details: COMPLETE,
      };
    },
    async () => undefined,
  );
</script>

<QueryClientProvider client={new QueryClient()}>
  <Tooltip.Provider delayDuration={700}>
    <main
      bind:this={appShell.mainContent}
      class="h-screen overflow-y-auto bg-background text-foreground"
    >
      {@render children()}
    </main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
