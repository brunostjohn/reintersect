import type { ChatImportMethod, ChatImportProvider } from "$lib/components/chatImport/types";
import type { CirclesDraft } from "./circlesDraft.svelte";
import type { ExistingCircle } from "./types";
import type { PickerRequest, WorkbenchStateOptions } from "./workbenchState.svelte";
import { IsTabletOrBelow } from "@reintersect/ui";
import { Array, Match, Option } from "effect";
import { createContext } from "svelte";
import { evidenceLine } from "./evidenceCopy";
import { PageScroll } from "./pageScroll.svelte";
import { sourceCopyFor } from "./sourceCopy";
import { WorkbenchActions } from "./workbenchActions";
import { WorkbenchDnd } from "./workbenchDnd.svelte";
import { WorkbenchState } from "./workbenchState.svelte";
import { navEntries, navSections, resolveView, viewKey } from "./workbenchView";

export interface WorkbenchOptions {
  readonly draft: CirclesDraft;
  readonly provider: () => ChatImportProvider;
  readonly method: () => ChatImportMethod;
  readonly editable: () => boolean;
  readonly windowDays: () => number;
  readonly connectNotes: () => boolean;
  readonly chat?: () => boolean;
  readonly existingCircles?: () => readonly ExistingCircle[];
  readonly initial?: WorkbenchStateOptions;
}

const NO_EXISTING_CIRCLES: readonly ExistingCircle[] = [];

export class Workbench {
  readonly draft: CirclesDraft;
  readonly ui: WorkbenchState;
  readonly actions: WorkbenchActions;
  readonly dnd: WorkbenchDnd;
  readonly page: PageScroll;

  readonly #narrow = new IsTabletOrBelow();
  readonly #isEditable: () => boolean;
  readonly #windowDaysOf: () => number;
  readonly #providerOf: () => ChatImportProvider;
  readonly #methodOf: () => ChatImportMethod;
  readonly #showsConnectNotes: () => boolean;
  readonly #isChat: () => boolean;
  readonly #existingCirclesOf: () => readonly ExistingCircle[];
  readonly #chat = $derived.by(() => this.#isChat());
  readonly #existingCircles = $derived.by(() => this.#existingCirclesOf());
  readonly #provider = $derived.by(() => this.#providerOf());
  readonly #method = $derived.by(() => this.#methodOf());
  readonly #copy = $derived(sourceCopyFor(this.#provider, this.#method));
  readonly #editable = $derived.by(() => this.#isEditable());
  readonly #windowDays = $derived.by(() => this.#windowDaysOf());
  readonly #connectNotes = $derived.by(() => this.#showsConnectNotes());
  readonly #sections = $derived.by(() =>
    navSections({
      circles: this.draft.overview.circles,
      flagged: this.#editable ? this.draft.review.worthALook.total : 0,
      conversations: this.draft.overview.summary.conversations,
      staying: this.draft.overview.summary.staying,
      threads: this.draft.overview.threads.length,
      pinnedFirst: this.#narrow.current,
    }),
  );
  readonly #entries = $derived(navEntries(this.#sections));
  readonly #view = $derived.by(() => resolveView(this.ui.view, this.#entries));

  constructor({
    draft,
    provider,
    method,
    editable,
    windowDays,
    connectNotes,
    chat = () => false,
    existingCircles = () => NO_EXISTING_CIRCLES,
    initial,
  }: WorkbenchOptions) {
    this.draft = draft;
    this.ui = new WorkbenchState(initial);
    this.actions = new WorkbenchActions({ draft, workbench: this.ui, copy: () => this.#copy });
    this.dnd = new WorkbenchDnd({
      draft,
      actions: this.actions,
      allowed: () => this.#editable && !this.#narrow.current,
    });
    this.page = new PageScroll({
      narrow: () => this.#narrow.current,
      drilled: () => this.drilled,
    });
    this.#providerOf = provider;
    this.#methodOf = method;
    this.#isEditable = editable;
    this.#windowDaysOf = windowDays;
    this.#showsConnectNotes = connectNotes;
    this.#isChat = chat;
    this.#existingCirclesOf = existingCircles;
  }

  get chat() {
    return this.#chat;
  }

  get existingCircles() {
    return this.#existingCircles;
  }

  get provider() {
    return this.#provider;
  }

  get copy() {
    return this.#copy;
  }

  get editable() {
    return this.#editable;
  }

  get windowDays() {
    return this.#windowDays;
  }

  get connectNotes() {
    return this.#connectNotes;
  }

  get sections() {
    return this.#sections;
  }

  get entries() {
    return this.#entries;
  }

  get view() {
    return this.#view;
  }

  get drilled() {
    return this.ui.detailOpen || this.ui.searching;
  }

  get selecting() {
    return this.#editable && this.draft.selection.size > 0;
  }

  get bulkBarPlacement() {
    return this.#narrow.current && !this.drilled ? "list" : "pane";
  }

  get bulkBarFloats() {
    return this.#narrow.current;
  }

  evidence = (id: string) =>
    evidenceLine({
      evidence: this.draft.review.evidenceFor(id),
      circleName: this.actions.circleName,
      copy: this.#copy,
    });

  pick = (request: PickerRequest, key: string) => {
    if (request.kind === "merge") {
      this.#merge(request.key, key);
      return;
    }

    Match.value(request.mode).pipe(
      Match.when("channels", () => this.actions.move(request.ids, key)),
      Match.when("folds", () => Array.map(request.ids, (id) => this.actions.fold(id, key))),
      Match.when("bringBack", () =>
        Array.map(request.ids, (id) => this.actions.bringBack(id, key)),
      ),
      Match.exhaustive,
    );
    if (request.bulk) this.draft.selection.clear();
  };

  #merge = (from: string, into: string) => {
    const viewing = Option.exists(
      this.#view,
      (view) => viewKey(view) === viewKey({ kind: "circle", key: from }),
    );

    if (this.actions.merge(from, into) && viewing)
      this.ui.open({ kind: "circle", key: into }, true);
  };
}

export type BulkBarPlacement = Workbench["bulkBarPlacement"];

export const [useWorkbench, provideWorkbench] = createContext<Workbench>();
