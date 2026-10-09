<script lang="ts">
  import type { WorkspacePublicRecap } from "$lib/components/publicLinks/types";
  import type { StoryRows } from "./publicLinksStoryZero";
  import type { PublicLinkRow, PublicLinksTab } from "./types";
  import { Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import {
    WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
    WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
  } from "./constants";
  import { newestSnapshotFirst, storyList } from "./publicLinksStoryZero";
  import WorkspacePublicLinks from "./WorkspacePublicLinks.svelte";

  interface LinkCounts {
    readonly links: number;
    readonly recaps: number;
  }

  interface Props {
    links?: StoryRows<PublicLinkRow>;
    recaps?: StoryRows<WorkspacePublicRecap>;
    counts?: "loading" | LinkCounts;
    workspace?: "loading" | "on" | "off";
    tab?: PublicLinksTab;
  }

  const { links = [], recaps = [], counts, workspace = "on", tab = "links" }: Props = $props();

  const RECAP_PAGE_SIZE = 50;

  const appShell = setAppShellContext();
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        retryOnMount: false,
        staleTime: Number.POSITIVE_INFINITY,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
      },
    },
  });

  const linkList = $derived(storyList({ rows: links, newestFirst: newestSnapshotFirst }));

  const pending = () => new Promise<never>(() => undefined);

  const failure = () => Promise.reject(new Error("The recaps request failed"));

  const recapPages = (rows: ReadonlyArray<WorkspacePublicRecap>) => {
    const chunks = Array.chunksOf(rows, RECAP_PAGE_SIZE);
    const pages = Array.map(chunks, (chunk, index) => ({
      recaps: chunk,
      nextCursor: index < chunks.length - 1 ? `story-cursor-${index}` : null,
    }));

    return {
      pages: Array.isEmptyArray(pages) ? [{ recaps: [], nextCursor: null }] : pages,
      pageParams: [
        undefined,
        ...Array.map(Array.drop(pages, 1), (_, index) => `story-cursor-${index}`),
      ],
    };
  };

  const seedRecaps = (rows: StoryRows<WorkspacePublicRecap>) => {
    if (rows === "loading" || rows === "error") {
      void queryClient.prefetchInfiniteQuery({
        queryKey: WORKSPACE_PUBLIC_RECAPS_QUERY_KEY,
        queryFn: rows === "loading" ? pending : failure,
        initialPageParam: undefined,
      });

      return;
    }

    queryClient.setQueryData(WORKSPACE_PUBLIC_RECAPS_QUERY_KEY, recapPages(rows));
  };

  const seedCounts = (value: "loading" | LinkCounts) => {
    if (value === "loading") {
      void queryClient.prefetchQuery({
        queryKey: WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY,
        queryFn: pending,
      });

      return;
    }

    queryClient.setQueryData(WORKSPACE_PUBLIC_LINK_COUNTS_QUERY_KEY, value);
  };

  const countsOf = (): "loading" | LinkCounts =>
    Array.isArray(links) && Array.isArray(recaps)
      ? { links: links.length, recaps: recaps.length }
      : "loading";

  untrack(() => {
    seedRecaps(recaps);
    seedCounts(counts ?? countsOf());
  });

  setStoryZero(
    (queryName, args) => {
      if (queryName === "publicLinks.workspaceLinks") return linkList.page(args);
      if (queryName === "publicLinks.workspaceLink") return linkList.single(args);
      if (workspace === "loading") return { current: undefined, details: UNKNOWN };

      return {
        current: { id: "organization-story", publicLinksEnabled: workspace === "on" },
        details: COMPLETE,
      };
    },
    async () => undefined,
  );
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main
      bind:this={appShell.mainContent}
      class="h-screen overflow-y-auto bg-background text-foreground"
    >
      <WorkspacePublicLinks {tab} />
    </main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
