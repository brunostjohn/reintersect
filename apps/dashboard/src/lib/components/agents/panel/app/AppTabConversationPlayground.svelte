<script lang="ts">
  import type { PanelTabRow } from "$lib/components/agents/panel/types";
  import type { StoryZeroMutation, StoryZeroView } from "$lib/components/agents/storyZero";
  import type { StoryApp } from "./appTabStoryFixtures";
  import { createId } from "@paralleldrive/cuid2";
  import { Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { untrack } from "svelte";
  import AppPreviewCard from "$lib/components/agents/appBuilder/AppPreviewCard.svelte";
  import { playgroundHref } from "$lib/components/agents/appBuilder/appBuilderParts";
  import ConversationPanel from "$lib/components/agents/panel/ConversationPanel.svelte";
  import { placeholder } from "$lib/components/agents/panel/ConversationPanelPlayground.svelte";
  import { ConversationPanelState } from "$lib/components/agents/panel/panelState.svelte";
  import { COMPLETE, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import AppTab from "./AppTab.svelte";
  import { AppTabNavigator, provideAppTabNavigator } from "./appTabNavigator.svelte";
  import { seedStoryPlayground } from "./appTabPlaygroundFixtures";
  import {
    STORY_BUILD_MESSAGE_ID,
    STORY_DEPLOY_GATE,
    STORY_EARLIER_MESSAGE_ID,
    STORY_STANDUP_POLL,
    storyInstalls,
    storyPreviewRows,
  } from "./appTabStoryFixtures";
  import { ConversationApps, provideConversationApps } from "./conversationApps.svelte";

  type Scenario = "autoOpen" | "cardFocus";

  interface Props {
    scenario?: Scenario;
  }

  const { scenario = "autoOpen" }: Props = $props();

  const initial = untrack(() => scenario);
  const conversationId = createId();
  const apps: ReadonlyArray<StoryApp> =
    initial === "cardFocus" ? [STORY_STANDUP_POLL, STORY_DEPLOY_GATE] : [STORY_DEPLOY_GATE];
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

  const tabRow = (fields: Pick<PanelTabRow, "id" | "kind" | "title" | "position">) =>
    ({
      memberId: "member-story",
      conversationId,
      targetId: null,
      path: null,
      createdAt: Date.UTC(2026, 9, 17, 9),
      updatedAt: Date.UTC(2026, 9, 17, 9),
      ...fields,
    }) as PanelTabRow;

  const TERMINAL_TAB = tabRow({
    id: "tab-terminal",
    kind: "terminal",
    title: "Dev server",
    position: "a0",
  });
  const APP_TAB = tabRow({ id: "tab-app", kind: "app", title: "App", position: "a1" });

  let tabs = $state<ReadonlyArray<PanelTabRow>>(
    initial === "cardFocus" ? [TERMINAL_TAB, APP_TAB] : [],
  );

  const viewFor = (queryName: string | undefined): StoryZeroView => {
    if (queryName === "panelTabs.forConversation") return { current: tabs, details: COMPLETE };
    if (queryName === "appInstalls.mine") {
      return {
        current: storyInstalls(apps.map((app) => ({ app, versionNumber: 3 }))),
        details: COMPLETE,
      };
    }
    if (queryName !== "agentAppPreviews.forConversation") {
      return { current: undefined, details: UNKNOWN };
    }

    return {
      current: storyPreviewRows(
        apps.map((app, index) => ({
          app,
          versionNumber: 3,
          messageId: initial === "autoOpen" ? STORY_BUILD_MESSAGE_ID : STORY_EARLIER_MESSAGE_ID,
          minute: index + 1,
        })),
      ),
      details: COMPLETE,
    };
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const fields = args as Pick<PanelTabRow, "id" | "kind" | "title" | "position">;

    if (mutatorName === "panelTab.add") tabs = [...tabs, tabRow(fields)];
    if (mutatorName === "panelTab.remove") tabs = tabs.filter(({ id }) => id !== fields.id);

    return Promise.resolve();
  };

  setQueryClientContext(queryClient);
  setStoryZero(viewFor, mutate);

  const core = { conversationId, canWrite: true };
  const conversationApps = provideConversationApps(
    new ConversationApps({ conversationId: () => conversationId }),
  );
  const panel = new ConversationPanelState({
    conversationId: () => conversationId,
    conversationType: () => "claudeCode",
    activityEnabled: () => true,
    canWrite: () => true,
    appTab: () => conversationApps.tabState,
  });

  provideAppTabNavigator(
    new AppTabNavigator({
      panel,
      apps: conversationApps,
      conversationId: () => conversationId,
      lastAssistantMessageId: () =>
        initial === "autoOpen" ? STORY_BUILD_MESSAGE_ID : "message-story-latest",
      isPhone: () => false,
    }),
  );

  for (const app of apps) seedStoryPlayground({ queryClient, app });

  if (initial === "cardFocus") {
    panel.setOpen(true);
    panel.activate(TERMINAL_TAB.id);
  }
</script>

{#snippet renderTab(tab: PanelTabRow, active: boolean)}
  {#if tab.kind === "app"}
    <AppTab {active} />
  {:else}
    {@render placeholder(tab, active)}
  {/if}
{/snippet}

<Tooltip.Provider>
  <div class="flex h-[680px] w-[1120px] bg-background text-foreground">
    <section class="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-8 py-8">
      <p class="ml-auto max-w-md rounded-2xl bg-muted px-4 py-2.5 text-sm">
        Build a go or no go block for deploys, and show me a preview.
      </p>
      {#each apps as app (app.id)}
        <p class="text-sm text-muted-foreground">Shared a preview of {app.name}.</p>
        <div class="max-w-xl" data-story-card={app.id}>
          <AppPreviewCard
            app={{ appId: app.id, name: app.name, iconAssetId: null }}
            versionNumber={3}
            playgroundHref={playgroundHref({ appId: app.id, versionId: `version-${app.id}-3` })}
          />
        </div>
      {/each}
    </section>
    <div class="w-[480px] shrink-0">
      <ConversationPanel {core} {panel} {renderTab} />
    </div>
  </div>
</Tooltip.Provider>
