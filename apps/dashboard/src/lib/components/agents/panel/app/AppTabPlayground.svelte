<script lang="ts">
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import type { StoryApp } from "./appTabStoryFixtures";
  import { Button, cn, setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { tick, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { playgroundQueryRoot } from "$lib/components/apps/playground/playgroundQueries";
  import AppTab from "./AppTab.svelte";
  import { seedStoryPlayground, storyPreviewForVersion } from "./appTabPlaygroundFixtures";
  import {
    STORY_APP_CONVERSATION_ID,
    STORY_BUILD_MESSAGE_ID,
    STORY_DEPLOY_GATE,
    STORY_FREEZE_NOTICE,
    STORY_STANDUP_POLL,
    storyInstalls,
    storyPreviewRows,
  } from "./appTabStoryFixtures";
  import { ConversationApps, provideConversationApps } from "./conversationApps.svelte";

  type Scenario = "one" | "several" | "loading" | "error";

  interface Props {
    scenario?: Scenario;
    phone?: boolean;
    swappable?: boolean;
  }

  const { scenario = "one", phone = false, swappable = false }: Props = $props();

  const initial = untrack(() => scenario);
  const apps: ReadonlyArray<StoryApp> =
    initial === "several"
      ? [STORY_DEPLOY_GATE, STORY_STANDUP_POLL, STORY_FREEZE_NOTICE]
      : [STORY_DEPLOY_GATE];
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

  let version = $state(3);

  const versionOf = (app: StoryApp) => (app === STORY_DEPLOY_GATE ? version : 1);

  const viewFor = (queryName: string | undefined): StoryZeroView => {
    if (initial === "loading") return { current: [], details: UNKNOWN };
    if (queryName === "appInstalls.mine") {
      return {
        current: storyInstalls(apps.map((app) => ({ app, versionNumber: versionOf(app) }))),
        details: COMPLETE,
      };
    }
    if (queryName !== "agentAppPreviews.forConversation") {
      return { current: undefined, details: UNKNOWN };
    }
    if (initial === "error") return { current: [], details: ERRORED };

    return {
      current: storyPreviewRows(
        apps.map((app, index) => ({
          app,
          versionNumber: versionOf(app),
          messageId: STORY_BUILD_MESSAGE_ID,
          minute: apps.length - index,
        })),
      ),
      details: COMPLETE,
    };
  };

  const deployNextVersion = async () => {
    version += 1;
    await tick();
    await queryClient.cancelQueries({ queryKey: playgroundQueryRoot });
    seedStoryPlayground({
      queryClient,
      app: STORY_DEPLOY_GATE,
      preview: storyPreviewForVersion(version),
    });
  };

  setIsPhoneContext();
  setQueryClientContext(queryClient);
  setStoryZero(viewFor);
  provideConversationApps(
    new ConversationApps({ conversationId: () => STORY_APP_CONVERSATION_ID }),
  );

  for (const app of apps) seedStoryPlayground({ queryClient, app });
</script>

<Tooltip.Provider>
  <div class="flex flex-col items-center gap-3">
    <div
      class={cn(
        "relative border-l border-border/70 bg-background text-foreground",
        phone ? "h-[720px] w-[390px]" : "h-[620px] w-[520px]",
      )}
    >
      <AppTab active />
    </div>
    {#if swappable}
      <Button variant="outline" size="sm" onclick={deployNextVersion} data-story-deploy>
        Deploy the next version
      </Button>
    {/if}
  </div>
</Tooltip.Provider>
