import type RecapPanel from "./RecapPanel.svelte";
import type {
  RecapListTarget,
  RecapListView,
  RecapPane,
  RecapPanelStart,
  RecapPanelStateOptions,
  RecapPanelVia,
} from "./types";
import { onMount, tick } from "svelte";
import { on } from "svelte/events";
import { slideColumn } from "./recapPanelMotion";

const FOREIGN_LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

const seqTarget = (seq: number | undefined): RecapListTarget | null =>
  seq === undefined ? null : { key: String(seq) };

const messageTarget = (id: string | undefined): RecapListTarget | null =>
  id === undefined ? null : { key: id };

const panelOf = (pane: RecapPane) => (pane === "summary" ? null : pane);

const firstPanel = (
  { pane, focusSeq, focusMessageId }: RecapPanelStart,
  available: boolean,
): RecapListView | null => {
  if (!available) return null;
  if (focusSeq !== undefined) return "transcript";
  if (focusMessageId !== undefined) return "chat";

  return panelOf(pane);
};

export class RecapPanelState {
  readonly #options: () => RecapPanelStateOptions;
  #opener: HTMLElement | null = null;
  #panel = $state<RecapListView | null>(null);
  #shown = $state<RecapListView | null>(null);
  #instance = $state(0);
  #entering = $state(false);
  #transcriptTarget = $state<RecapListTarget | null>(null);
  #chatTarget = $state<RecapListTarget | null>(null);
  #view = $state<ReturnType<typeof RecapPanel>>();
  #element = $state<HTMLElement>();

  constructor(start: RecapPanelStart, options: () => RecapPanelStateOptions) {
    this.#options = options;
    this.#panel = firstPanel(start, options().available);
    this.#shown = this.#panel;
    this.#transcriptTarget = seqTarget(start.focusSeq);
    this.#chatTarget = messageTarget(start.focusMessageId);

    onMount(() => {
      if (this.#panel !== null)
        this.#options().onPanelOpen?.({ view: this.#panel, via: "permalink" });
    });

    $effect(() => {
      if (this.#panel === null) return;

      return on(window, "keydown", (event) => {
        if (event.key !== "Escape" || event.defaultPrevented || this.#foreignLayer(event.target))
          return;

        event.preventDefault();
        void this.close();
      });
    });
  }

  get panel() {
    return this.#panel;
  }

  get shown() {
    return this.#shown;
  }

  get instance() {
    return this.#instance;
  }

  get entering() {
    return this.#entering;
  }

  get transcriptTarget() {
    return this.#transcriptTarget;
  }

  get chatTarget() {
    return this.#chatTarget;
  }

  get view() {
    return this.#view;
  }

  set view(view: ReturnType<typeof RecapPanel> | undefined) {
    this.#view = view;
  }

  get element() {
    return this.#element;
  }

  set element(element: HTMLElement | undefined) {
    this.#element = element;
  }

  reveal = (next: RecapListView) => {
    if (this.#panel === next) return;

    this.#options().onPaneChange?.(next);
    void this.#open(next, "button");
  };

  toggle = (next: RecapListView) => {
    if (this.#panel === next) void this.close();
    else this.reveal(next);
  };

  select = (next: RecapListView) => {
    this.#show(next);
    this.#options().onPaneChange?.(next);
  };

  cite = (seq: number) => {
    this.#transcriptTarget = seqTarget(seq);
    this.#options().onCite?.(seq);
    void this.#open("transcript", "timestamp");
  };

  request = (pane: RecapPane) => {
    const requested = panelOf(pane);

    if (requested === null) void this.close();
    else void this.#open(requested, "permalink");
  };

  focusTranscript = (seq: number) => {
    if (this.#transcriptTarget?.key !== String(seq)) this.#transcriptTarget = seqTarget(seq);

    if (this.#panel === "transcript") return;
    if (this.#panel === null) void this.#open("transcript", "permalink");
    else this.#show("transcript");
  };

  focusChat = (id: string) => {
    if (this.#chatTarget?.key !== id) this.#chatTarget = messageTarget(id);

    if (this.#panel === "chat") return;
    if (this.#panel === null) void this.#open("chat", "permalink");
    else this.#show("chat");
  };

  close = async () => {
    if (this.#panel === null) return;

    const { sheet, motion, docked, column, onPaneChange } = this.#options();
    const restore = sheet || this.#element?.contains(document.activeElement) === true;
    const slide = motion && docked ? slideColumn(column) : () => undefined;
    const leaving = this.#instance;

    this.#panel = null;
    this.#transcriptTarget = null;
    this.#chatTarget = null;
    onPaneChange?.("summary");

    const exited = this.#view?.exit(motion);

    slide();
    if (restore && this.#opener?.isConnected) this.#opener.focus({ preventScroll: true });

    await exited;

    if (this.#panel === null && this.#instance === leaving) this.#shown = null;
  };

  #show = (next: RecapListView) => {
    this.#panel = next;
    this.#shown = next;
  };

  #focusedWithin = () => {
    const active = document.activeElement;

    return active instanceof HTMLElement && this.#options().root?.contains(active) ? active : null;
  };

  #foreignLayer = (target: EventTarget | null) =>
    target instanceof Element &&
    target.closest(FOREIGN_LAYERS) !== null &&
    this.#element?.contains(target) !== true;

  #open = async (next: RecapListView, via: RecapPanelVia) => {
    if (!this.#options().available) return;

    const opening = this.#panel === null;

    if (opening) this.#opener = this.#focusedWithin();
    if (opening && this.#shown !== null) this.#instance += 1;

    const { motion, docked, column } = this.#options();
    const slide = opening && motion && docked ? slideColumn(column) : () => undefined;

    this.#entering = opening && motion;
    this.#panel = next;
    this.#shown = next;
    await tick();
    slide();

    if (!opening) return;

    this.#options().onPanelOpen?.({ view: next, via });

    if (via === "button" || this.#options().sheet) this.#view?.focusTabs();
  };
}
