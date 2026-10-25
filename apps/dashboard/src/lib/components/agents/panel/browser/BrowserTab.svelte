<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ConversationPanelState } from "$lib/components/agents/panel/panelState.svelte";
  import type { TerminalEmptyView } from "$lib/components/agents/panel/terminal/types";
  import type { AddressResolution, BrowserTabRow, CodingPreviewRow } from "./types.ts";
  import { m } from "@reintersect/copy/messages";
  import { mutators, queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { watch } from "runed";
  import { onDestroy, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { agentKindName } from "$lib/components/agents/composer/agentKind";
  import { previewPresentation } from "$lib/components/agents/mdx/components/previewStatus";
  import PanelErrorState from "$lib/components/agents/panel/PanelErrorState.svelte";
  import TerminalTabEmptyState from "$lib/components/agents/panel/terminal/TerminalTabEmptyState.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { openUrlInNewContext } from "$lib/utils";
  import BrowserAddressBar from "./BrowserAddressBar.svelte";
  import BrowserPreviewList from "./BrowserPreviewList.svelte";
  import { previewFrameUrl, previewLabel, previewTabTitle, ROOT_PATH } from "./previewAddress";
  import { PreviewSession } from "./previewSession.svelte";

  const FRAME_SANDBOX =
    "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox";

  const originOf = Option.liftThrowable((href: string) => new URL(href).origin);

  interface Props {
    tab: BrowserTabRow;
    panel: Pick<ConversationPanelState, "tabs" | "activate" | "conversationType">;
    conversationId: string | undefined;
    active: boolean;
    onBusy?: (busy: boolean) => void;
    frameUrlFor?: (preview: CodingPreviewRow, path: string) => string | undefined;
  }

  const {
    tab,
    panel,
    conversationId,
    active,
    onBusy,
    frameUrlFor = ({ hostname }, framePath) =>
      previewFrameUrl({ hostname, path: framePath, dashboard: page.url }),
  }: Props = $props();

  const previews = useZeroQuery(() =>
    conversationId === undefined ? undefined : queries.ai.codingPreviews({ conversationId }),
  );
  const navigate = useZeroMutation(() => ({
    mutator: mutators.panelTab.navigate,
    errorMessage: m.agents_panel_browser_navigate_failed(),
  }));

  let seen = $state(false);
  let loaded = $state(false);

  const rows = $derived(previews.current ?? []);
  const preview = $derived(rows.find(({ id }) => id === tab.targetId));
  const path = $derived(tab.path ?? ROOT_PATH);
  const session = new PreviewSession({
    tabId: () => tab.id,
    previewId: () => tab.targetId,
    requested: () => path,
    frameOrigin: () => frameOrigin,
  });
  const presentation = $derived(
    previewPresentation({ row: preview, loading: preview === undefined && !previews.complete }),
  );
  const livePreview = $derived(presentation.kind === "live" ? preview : undefined);
  const pageUrl = $derived(
    livePreview === undefined || session.location === undefined
      ? undefined
      : frameUrlFor(livePreview, session.location),
  );
  const frameOrigin = $derived(
    pageUrl === undefined ? undefined : Option.getOrUndefined(originOf(pageUrl)),
  );
  const frameKey = $derived(`${frameOrigin}#${session.loads}`);
  const loading = $derived(seen && pageUrl !== undefined && !loaded);
  const agent = $derived(agentKindName(panel.conversationType));
  const notice = $derived.by((): TerminalEmptyView | undefined => {
    if (pageUrl !== undefined || presentation.kind === "link") return undefined;

    if (tab.targetId === null) {
      return rows.length > 0
        ? undefined
        : {
            title: m.agents_panel_browser_empty_title(),
            body: m.agents_panel_browser_empty_body({ agent }),
          };
    }

    if (presentation.kind === "waiting") {
      return {
        title: m.agents_panel_browser_waiting_title(),
        body: m.agents_panel_browser_waiting_body(),
        working: true,
      };
    }

    if (presentation.kind === "idle") {
      return {
        title: m.agents_panel_browser_idle_title(),
        body: m.agents_panel_browser_idle_body({ agent }),
      };
    }

    return {
      title: m.agents_panel_browser_gone_title(),
      body: m.agents_panel_browser_gone_body({ agent }),
    };
  });

  const show = (previewId: string, requestedPath?: string) => {
    const target = rows.find(({ id }) => id === previewId);
    const moved = previewId !== tab.targetId;
    const elsewhere = moved
      ? panel.tabs.find(({ kind, targetId }) => kind === "browser" && targetId === previewId)
      : undefined;
    const destination = elsewhere ?? tab;
    const showing = destination.targetId === previewId;
    const keptPath = elsewhere === undefined ? ROOT_PATH : (elsewhere.path ?? ROOT_PATH);
    const nextPath = requestedPath ?? keptPath;

    if (target === undefined) return;

    if (!showing || nextPath !== (destination.path ?? ROOT_PATH)) {
      void navigate.mutate({
        id: destination.id,
        targetId: previewId,
        path: nextPath,
        title: showing ? destination.title : previewTabTitle(target),
      });
    } else if (elsewhere === undefined) {
      session.go(nextPath);
    }

    if (elsewhere !== undefined) panel.activate(elsewhere.id);
    if (!moved || conversationId === undefined) return;

    analytics.capture("agent_preview_tab_opened", {
      conversation_id: conversationId,
      agent_kind: panel.conversationType,
      tab_kind: "browser",
      source: "picker",
    });
  };

  const forgetLoadOnRemoval: Attachment<HTMLIFrameElement> = () => () => {
    loaded = false;
  };

  const resolve = (resolution: AddressResolution) => {
    if (resolution.type === "preview") {
      show(resolution.previewId, resolution.path);
      return;
    }

    if (resolution.type === "invalid") {
      toast(m.agents_panel_browser_address_invalid());
      return;
    }

    toast(m.agents_panel_browser_previews_only(), {
      action: {
        label: m.common_actions_open_in_new_tab(),
        onClick: () => openUrlInNewContext(resolution.href),
      },
    });
  };

  watch(
    () => active,
    (isActive) => {
      if (isActive) seen = true;
    },
  );
  watch(
    () => loading,
    (busy) => onBusy?.(busy),
  );
  onDestroy(() => onBusy?.(false));
</script>

<svelte:window onmessage={session.receive} />

<div class="flex h-full flex-col bg-background" data-browser-tab>
  <BrowserAddressBar
    previews={rows}
    {preview}
    path={session.location ?? path}
    {pageUrl}
    {loading}
    canGoBack={pageUrl !== undefined && session.canGoBack}
    canGoForward={pageUrl !== undefined && session.canGoForward}
    onBack={session.back}
    onForward={session.forward}
    onReload={session.reload}
    onPick={show}
    onResolve={resolve}
  />
  <div class="relative min-h-0 flex-1" aria-busy={loading}>
    {#if previews.error !== undefined}
      <PanelErrorState
        message={m.agents_panel_browser_load_failed()}
        onRetry={() => previews.refetch()}
      />
    {:else if notice !== undefined}
      <TerminalTabEmptyState view={notice} />
    {:else if pageUrl !== undefined && preview !== undefined && seen}
      {#key frameKey}
        <div
          class="browser-progress pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-brand-600 dark:bg-brand-300"
          data-loading={loading}
          aria-hidden="true"
        ></div>
        <iframe
          title={m.agents_panel_browser_frame_title({ name: previewLabel(preview) })}
          src={untrack(() => pageUrl)}
          sandbox={FRAME_SANDBOX}
          allow="clipboard-write; fullscreen"
          referrerpolicy="no-referrer"
          class="size-full border-0 bg-white"
          onload={() => (loaded = true)}
          {@attach forgetLoadOnRemoval}
          {@attach session.trackFrame}
        ></iframe>
      {/key}
    {:else if tab.targetId === null && rows.length > 0}
      <BrowserPreviewList previews={rows} onPick={show} />
    {/if}
  </div>
</div>

<style>
  .browser-progress {
    opacity: 0;
    transform: scaleX(1);
    transform-origin: left center;
    transition:
      transform 180ms ease-out,
      opacity 240ms ease-out 160ms;
  }

  .browser-progress[data-loading="true"] {
    opacity: 1;
    transition: none;
    animation: browser-progress 12s cubic-bezier(0.05, 0.7, 0.1, 1) forwards;
  }

  @keyframes browser-progress {
    from {
      transform: scaleX(0.04);
    }

    to {
      transform: scaleX(0.92);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .browser-progress[data-loading="true"] {
      animation: none;
      opacity: 0.7;
    }
  }

  :global(body:has([data-pane-resizer][data-active="pointer"])) iframe {
    pointer-events: none;
  }
</style>
