import type { ConversationPanelState } from "$lib/components/agents/panel/panelState.svelte";
import type { ConversationTurns } from "$lib/components/agents/turns";
import type { PreviewOpener, PreviewOpenRequest, ShowPreviewRequest } from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { analytics } from "$lib/analytics";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
import { embeddedPreviewsSupported } from "./embeddedPreviews";
import { isPreviewPath, previewTabTitle, ROOT_PATH } from "./previewAddress";
import { showPreviewRequests } from "./showPreviewRequests";

export interface PreviewNavigatorOptions {
  readonly panel: Pick<
    ConversationPanelState,
    "tabs" | "openTab" | "activate" | "setOpen" | "conversationType"
  >;
  readonly conversationId: () => string | undefined;
  readonly turns: Pick<ConversationTurns, "lastAssistantMessageId" | "view">;
  readonly runTriggeredByMe: () => boolean;
  readonly isPhone: () => boolean;
}

const NO_REQUESTS: ReadonlyArray<ShowPreviewRequest> = [];

interface PlacePreviewOptions {
  readonly previewId: string;
  readonly path: string | undefined;
  readonly title: string;
}

export class PreviewNavigator implements PreviewOpener {
  readonly #options: PreviewNavigatorOptions;
  readonly #previews;
  readonly #navigate = useZeroMutation(() => ({
    mutator: mutators.panelTab.navigate,
    errorMessage: m.agents_panel_browser_navigate_failed(),
  }));
  readonly #handledCalls = new SvelteSet<string>();
  readonly #available = $derived.by(
    () => embeddedPreviewsSupported() && this.#options.conversationId() !== undefined,
  );
  readonly #pendingShows = $derived.by(() => {
    const messageId = this.#options.turns.lastAssistantMessageId;
    const view = messageId === undefined ? undefined : this.#options.turns.view(messageId);

    if (view === undefined || !view.turnActive) return NO_REQUESTS;

    return showPreviewRequests(view.liveParts).filter(
      ({ toolCallId, previewId }) =>
        !this.#handledCalls.has(toolCallId) && this.#find(previewId) !== undefined,
    );
  });

  constructor(options: PreviewNavigatorOptions) {
    this.#options = options;
    this.#previews = useZeroQuery(() => {
      const conversationId = options.conversationId();

      return conversationId === undefined || !embeddedPreviewsSupported()
        ? undefined
        : queries.ai.codingPreviews({ conversationId });
    });

    $effect(() => {
      const requests = this.#pendingShows;
      const latest = requests.at(-1);

      if (latest === undefined) return;

      untrack(() => {
        for (const { toolCallId } of requests) this.#handledCalls.add(toolCallId);

        if (options.runTriggeredByMe() && !options.isPhone()) {
          this.open({ previewId: latest.previewId, path: latest.path, source: "agent" });
        }
      });
    });
  }

  get available() {
    return this.#available;
  }

  canOpen = (previewId: string) => this.#available && this.#find(previewId) !== undefined;

  open = ({ previewId, path, source }: PreviewOpenRequest) => {
    const conversationId = this.#options.conversationId();
    const preview = this.#find(previewId);

    const safePath = path !== undefined && isPreviewPath(path) ? path : undefined;

    if (conversationId === undefined || preview === undefined || !this.#available) return false;
    if (!this.#place({ previewId, path: safePath, title: previewTabTitle(preview) })) return false;

    analytics.capture("agent_preview_tab_opened", {
      conversation_id: conversationId,
      agent_kind: this.#options.panel.conversationType,
      tab_kind: "browser",
      source,
    });

    return true;
  };

  #place({ previewId, path, title }: PlacePreviewOptions) {
    const { panel } = this.#options;
    const browserTabs = panel.tabs.filter(({ kind }) => kind === "browser");
    const reused =
      browserTabs.find(({ targetId }) => targetId === previewId) ??
      browserTabs.find(({ targetId }) => targetId === null);

    if (reused === undefined) {
      return panel.openTab({ kind: "browser", targetId: previewId, path: path ?? null, title });
    }

    const showing = reused.targetId === previewId;
    const nextPath = path ?? reused.path ?? ROOT_PATH;

    if (!showing || nextPath !== (reused.path ?? ROOT_PATH)) {
      void this.#navigate.mutate({
        id: reused.id,
        targetId: previewId,
        path: nextPath,
        title: showing ? reused.title : title,
      });
    }

    panel.activate(reused.id);
    panel.setOpen(true);

    return true;
  }

  #find(previewId: string) {
    return this.#previews.current?.find(({ id }) => id === previewId);
  }
}
