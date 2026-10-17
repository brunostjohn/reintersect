<script lang="ts">
  import type { AgentEventRow } from "$lib/components/agents/model";
  import type { ZeroVirtualListController } from "$lib/components/zero";
  import { m } from "@reintersect/copy/messages";
  import { cn, IsTabletOrBelow, Resizable, useIsPhone } from "@reintersect/ui";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { provideConversationActivity } from "$lib/components/agents/activity/conversationActivity.svelte";
  import {
    AgentConversationNotFound,
    ConversationCore,
    ConversationMain,
    ConversationMobileTopbar,
    ConversationTopbar,
  } from "$lib/components/agents/conversation";
  import { provideConversationDisclosure } from "$lib/components/agents/disclosure";
  import { useConversationAttention } from "$lib/components/agents/hooks";
  import { setComposerSendContext } from "$lib/components/agents/mdx/composerSendContext";
  import { conversationTitle } from "$lib/components/agents/model";
  import {
    ConversationPanel,
    ConversationPanelDrawer,
    ConversationPanelState,
    NewTabMenu,
    PanelToggleButton,
  } from "$lib/components/agents/panel";
  import {
    ActivityNavigator,
    provideActivityNavigator,
  } from "$lib/components/agents/panel/activity";
  import {
    AppTabNavigator,
    ConversationApps,
    provideAppTabNavigator,
    provideConversationApps,
  } from "$lib/components/agents/panel/app";
  import { PreviewNavigator, providePreviewNavigator } from "$lib/components/agents/panel/browser";
  import PaneMotionGroup from "$lib/components/agents/panel/PaneMotionGroup.svelte";
  import {
    PaneMotion,
    paneGroupContentWidth,
  } from "$lib/components/agents/panel/paneMotion.svelte";
  import { provideReviewComments } from "$lib/components/agents/panel/review";
  import { provideStoredItemOutputs } from "$lib/components/agents/parts/itemDetail";
  import { MOBILE_ACTION_CLASS } from "$lib/components/mobileTopbar";
  import { useAgentHarnessesFlag, useTitle } from "$lib/hooks";
  import { PANEL_MAX_PERCENT, PANEL_MIN_PERCENT } from "$lib/preferences";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";

  interface Props {
    id?: string;
    resetToken?: number;
  }

  const { id, resetToken = 0 }: Props = $props();

  const appShell = useAppShellContext();
  const isTabletOrBelow = new IsTabletOrBelow();
  const isPhone = useIsPhone();

  const core = new ConversationCore({
    id: () => id,
    resetToken: () => resetToken,
    onSessionReset: () => {
      listController = undefined;
      awayFromBottom = false;
    },
    onScrollToEnd: () => listController?.scrollToEnd(),
  });

  useTitle((ts) => {
    ts.title = core.conversationMissing
      ? m.agents_conversation_not_found_page_title()
      : m.agents_conversation_page_title({
          title: conversationTitle(core.convo.current?.title),
        });
  });

  useConversationAttention({
    conversation: () => core.convo.current,
    conversationId: () => core.conversationId,
    conversationReady: () => core.conversationConfirmed || core.conversationReady,
    lastRespondedAt: () => core.convo.current?.lastRespondedAt ?? undefined,
    opened: () => true,
  });

  setComposerSendContext(core.composerSend);
  provideConversationDisclosure(() => core.conversationId);
  provideStoredItemOutputs();

  const agentHarnesses = useAgentHarnessesFlag();
  const activityEnabled = $derived(
    core.capabilities.activity &&
      (agentHarnesses.flagValue || core.conversationType !== "reintersect"),
  );

  const conversationActivity = provideConversationActivity(() => ({
    conversationId: core.conversationId,
    turnLive: core.turnPhase === "working",
    enabled: activityEnabled,
  }));
  const conversationApps = provideConversationApps(
    new ConversationApps({ conversationId: () => core.conversationId }),
  );
  const panel = new ConversationPanelState({
    conversationId: () => core.conversationId,
    conversationType: () => core.conversationType,
    activityEnabled: () => activityEnabled,
    canWrite: () => core.canWrite,
    isPhone: () => isPhone.current,
    appTab: () => conversationApps.tabState,
  });
  const paneMotion = new PaneMotion();

  provideReviewComments({
    conversationId: () => core.conversationId,
    onReveal: () => panel.openReview(),
  });

  provideActivityNavigator(
    new ActivityNavigator({
      panel,
      task: (taskId) => conversationActivity.byId(taskId),
      enabled: () => activityEnabled,
    }),
  );

  provideAppTabNavigator(
    new AppTabNavigator({
      panel,
      apps: conversationApps,
      conversationId: () => core.conversationId,
      lastAssistantMessageId: () => core.turns.lastAssistantMessageId,
      isPhone: () => isPhone.current,
    }),
  );

  providePreviewNavigator(
    new PreviewNavigator({
      panel,
      conversationId: () => core.conversationId,
      turns: core.turns,
      runTriggeredByMe: () => core.runTriggeredByMe,
      isPhone: () => isPhone.current,
    }),
  );

  let awayFromBottom = $state(false);
  let listController = $state.raw<ZeroVirtualListController<AgentEventRow>>();
  useAppStartupReady(
    () =>
      id === undefined ||
      core.conversationMissing ||
      core.convo.error !== undefined ||
      listController?.error !== undefined ||
      listController?.navigationFailed === true ||
      (!core.convo.stale &&
        core.conversationReady &&
        listController !== undefined &&
        !listController.openingPending &&
        !listController.navigationPending &&
        (listController.total > 0 || listController.complete)),
    "agents.conversation",
  );
  let panelPane = $state<ReturnType<typeof Resizable.Pane> | null>(null);
  let panelPaneElement = $state<HTMLElement | null>(null);

  const showDesktopTopbar = $derived(!isTabletOrBelow.current && core.conversationId !== undefined);
  const showSidePanel = $derived(!isPhone.current && core.conversationId !== undefined);
  const showDrawer = $derived(isPhone.current && core.conversationId !== undefined);
  const panelPaneLaidOut = $derived(panelPane !== null && panelPane.getSize() !== undefined);
  const panelDefaultSize = $derived.by(() => {
    const { conversationId, conversationMissing } = core;
    const mounted = showSidePanel && !conversationMissing && conversationId !== undefined;

    return untrack(() => (mounted && panel.sidePanelOpen ? panel.size : 0));
  });

  createHotkey("Control+`", panel.toggle, () => ({
    enabled: core.conversationId !== undefined,
    ignoreInputs: false,
    preventDefault: true,
  }));
  createHotkey(
    { key: "`", ctrl: true, shift: true },
    () => panel.addTab("terminal"),
    () => ({
      enabled: core.conversationId !== undefined && core.canWrite,
      ignoreInputs: false,
      preventDefault: true,
    }),
  );

  watch(
    () => agentHarnesses.flagValue,
    (enabled) => {
      if (!(enabled || core.agentLocked)) core.session.setAgentOverride("reintersect");
    },
    { lazy: true },
  );

  $effect(() => {
    const { open } = panel;
    const { conversationId } = core;
    const pane = panelPane;
    const element = panelPaneElement;

    if (pane === null || element === null || !panelPaneLaidOut) return;

    untrack(() => {
      const switched = paneMotion.rescope(conversationId);

      if (open && pane.isCollapsed()) {
        const { size } = panel;

        pane.expand();
        pane.resize(size);

        if (!switched) {
          paneMotion.start(
            "open",
            (paneGroupContentWidth(element) * (pane.getSize() ?? size)) / 100,
          );
        }
      }

      if (!(open || pane.isCollapsed())) {
        if (!switched) {
          paneMotion.start(
            "close",
            paneMotion.contentWidth ?? element.getBoundingClientRect().width,
          );
        }

        pane.collapse();
      }
    });
  });

  $effect(() => {
    if (!isTabletOrBelow.current || core.conversationId === undefined) return;

    return appShell.setMobileTopbar(mobileTopbar);
  });
</script>

{#snippet mobileTopbar()}
  <ConversationMobileTopbar {core}>
    {#snippet trailing()}
      <PanelToggleButton {panel} class={MOBILE_ACTION_CLASS} />
      <NewTabMenu {core} {panel} class={MOBILE_ACTION_CLASS} />
    {/snippet}
  </ConversationMobileTopbar>
{/snippet}

<main class="bg-background relative flex h-full w-full flex-col">
  {#if core.conversationMissing}
    <div class="flex flex-1 items-center justify-center overflow-y-auto px-4">
      <AgentConversationNotFound />
    </div>
  {:else}
    <div class="relative h-full w-full">
      <PaneMotionGroup motion={paneMotion} onLayoutChange={panel.rememberLayout}>
        <Resizable.Pane
          order={1}
          defaultSize={showSidePanel ? 100 - panelDefaultSize : 100}
          minSize={40}
          class="relative flex min-w-0 flex-col"
        >
          {#if showDesktopTopbar}
            <ConversationTopbar {core} reserveToggleSpace={!panel.open} />
          {/if}
          <ConversationMain {core} bind:listController bind:awayFromBottom />
        </Resizable.Pane>
        {#if showSidePanel}
          <Resizable.Handle
            class={cn(
              "bg-transparent transition-colors hover:bg-border data-[active]:bg-border",
              !panel.open && "pointer-events-none",
            )}
          />
          <Resizable.Pane
            bind:this={panelPane}
            bind:ref={panelPaneElement}
            order={2}
            collapsible
            collapsedSize={0}
            defaultSize={panelDefaultSize}
            minSize={PANEL_MIN_PERCENT}
            maxSize={PANEL_MAX_PERCENT}
            onCollapse={() => panel.setOpen(false)}
            onExpand={() => panel.setOpen(true)}
          >
            <ConversationPanel {core} {panel} clampWidth={paneMotion.contentWidth} />
          </Resizable.Pane>
        {/if}
      </PaneMotionGroup>
      {#if showSidePanel && showDesktopTopbar}
        <div
          data-desktop-titlebar-controls
          class="absolute right-3 top-0 z-30 flex h-12 items-center"
        >
          <PanelToggleButton {panel} />
        </div>
      {/if}
    </div>
    {#if showDrawer}
      <ConversationPanelDrawer
        {core}
        {panel}
        title={conversationTitle(core.convo.current?.title)}
      />
    {/if}
  {/if}
</main>
