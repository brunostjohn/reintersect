<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { ActivityStoryState } from "./activityStoryFixtures";
  import { AppPublishRequestsRPC } from "@reintersect/backend/client";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { onDestroy, untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { STORY_MODELS } from "$lib/components/agents/composer/ComposerStoryProvider.svelte";
  import { availableModelsQueryKey } from "$lib/components/agents/composer/modelQueries";
  import PendingSendProvider from "$lib/components/agents/PendingSendProvider.svelte";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import {
    DECIDED,
    DISCUSSING,
    LONG_HISTORY,
    STARTED_AS_POST,
    STORY_VIEWER,
    WAITING_ON_YOU,
  } from "$lib/components/circleChat/pane/paneStorySpecs";
  import {
    paneViewFor,
    STORY_TEAM,
    storyCards,
  } from "$lib/components/circleChat/pane/paneStoryViews";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import ActivityStoryAppContext from "./ActivityStoryAppContext.svelte";
  import ActivitySurface from "./ActivitySurface.svelte";
  import {
    type ActivityDetailState,
    integrationViewsFor,
  } from "./activityIntegrationStoryFixtures";
  import { ACTIVITY_LIST_WIDTH_DEFAULT_PX } from "./activityListWidth";
  import { activityListWidthStorageKey } from "./activityListWidth.svelte";
  import { postViewsFor } from "./activityPostStoryFixtures";
  import { PUBLISH_RPC } from "./activityPublishStoryFixtures";
  import {
    type ActivityStoryBulk,
    type ActivityStoryEdit,
    activityViewFor,
    applyActivityMutation,
    STAGED_ARRIVAL,
    STORY_AGENT_CHAT_ID,
  } from "./activityStoryFixtures";

  interface Props {
    state?: ActivityStoryState;
    theme?: StoryTheme;
    listWidth?: number;
    arrivalAfterMs?: number;
    detailState?: ActivityDetailState;
    resources?: number;
  }

  const {
    state = "ready",
    theme,
    listWidth = ACTIVITY_LIST_WIDTH_DEFAULT_PX,
    arrivalAfterMs,
    detailState,
    resources = 0,
  }: Props = $props();

  localStorage.setItem(
    activityListWidthStorageKey(`user-${STORY_VIEWER}`),
    JSON.stringify(untrack(() => listWidth)),
  );

  const paneViews = paneViewFor({
    state: "ready",
    resources: untrack(() => resources),
    cards: storyCards([WAITING_ON_YOU, DISCUSSING, DECIDED, STARTED_AS_POST, LONG_HISTORY]),
  });
  const edits = new SvelteMap<string, ActivityStoryEdit>();
  const store = { edits, bulks: new SvelteMap<string, ActivityStoryBulk>() };
  const activityViews = activityViewFor(
    untrack(() => state),
    store,
  );

  const arrival = untrack(() => arrivalAfterMs);

  if (arrival !== undefined) {
    const timer = setTimeout(() => edits.set(STAGED_ARRIVAL.id, STAGED_ARRIVAL.edit), arrival);

    onDestroy(() => clearTimeout(timer));
  }

  const mutate = async (mutation: { mutatorName: string; args: unknown }) =>
    applyActivityMutation(store, mutation);

  const detailViews = {
    ...integrationViewsFor(untrack(() => detailState)),
    ...postViewsFor(untrack(() => detailState)),
  };

  const viewFor = (queryName: string | undefined, args: unknown) =>
    detailViews[queryName ?? ""]?.(args) ??
    activityViews(queryName, args) ??
    paneViews(queryName, args);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: "static", refetchOnWindowFocus: false } },
  });

  queryClient.setQueryData(availableModelsQueryKey(`user-${STORY_VIEWER}`), {
    models: STORY_MODELS,
    availableVendors: { AnthropicClaudeCode: true, OpenAICodex: true },
  });

  const pace = new Pace("instant");
  const uninstall = installFakeBackend({
    pace,
    rpc: { "/rpc/app-publish-requests": rpcRoute(AppPublishRequestsRPC)(PUBLISH_RPC) },
    http: [
      {
        base: "api",
        method: "GET",
        path: `/agent-attachments/drafts/${STORY_AGENT_CHAT_ID}`,
        handle: () =>
          Effect.succeed(
            new Response("[]", { status: 200, headers: { "content-type": "application/json" } }),
          ),
      },
    ],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
    queryClient.clear();
  });
</script>

<ChatStoryProvider
  {viewFor}
  {mutate}
  memberId={STORY_VIEWER}
  team={STORY_TEAM}
  composer
  {theme}
  width="main"
>
  <div
    class="h-[780px] min-h-0 overflow-hidden rounded-xl border border-border/70 max-md:h-[calc(100dvh-3rem)] max-md:rounded-none max-md:border-x-0"
  >
    <QueryClientProvider client={queryClient}>
      <PendingSendProvider>
        <ActivityStoryAppContext>
          <ActivitySurface />
        </ActivityStoryAppContext>
      </PendingSendProvider>
    </QueryClientProvider>
  </div>
</ChatStoryProvider>
