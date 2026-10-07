import type { FocusOrigin } from "./workbenchFocus";
import type { WorkbenchView } from "./workbenchView";
import { Option } from "effect";
import { WorkbenchFocus } from "./workbenchFocus";
import { MenuState } from "./workbenchMenu.svelte";

export type MoveMode = "channels" | "folds" | "bringBack";

export type PickerRequest =
  | {
      readonly kind: "move";
      readonly ids: readonly string[];
      readonly mode: MoveMode;
      readonly bulk: boolean;
    }
  | { readonly kind: "merge"; readonly key: string };

export interface WorkbenchStateOptions {
  readonly view?: WorkbenchView;
  readonly query?: string;
  readonly detailOpen?: boolean;
  readonly showAllReview?: boolean;
}

export class PickerState {
  readonly #focus: WorkbenchFocus;

  #request = $state.raw<PickerRequest | null>(null);
  #anchor = $state.raw<HTMLElement | null>(null);
  #open = $state(false);
  #origin: Option.Option<FocusOrigin> = Option.none();

  constructor(focus: WorkbenchFocus) {
    this.#focus = focus;
  }

  get request() {
    return this.#request;
  }

  get anchor() {
    return this.#anchor;
  }

  get open() {
    return this.#open;
  }

  show = (anchor: HTMLElement, request: PickerRequest) => {
    this.#anchor = anchor;
    this.#origin = Option.some(this.#focus.originOf(anchor));
    this.#request = request;
    this.#open = true;
  };

  close = () => {
    this.#open = false;
  };

  restoreFocus = () => {
    Option.map(this.#origin, this.#focus.restore);
  };
}

export class WorkbenchState {
  readonly focus = new WorkbenchFocus();
  readonly picker = new PickerState(this.focus);
  readonly menu = new MenuState(this.focus);

  #view = $state.raw<WorkbenchView | null>(null);
  #query = $state("");
  #detailOpen = $state(false);
  #showAllReview = $state(false);
  #announcement = $state("");
  #widening = $state<string | null>(null);
  #widenOpen = $state(false);

  constructor({
    view,
    query = "",
    detailOpen = false,
    showAllReview = false,
  }: WorkbenchStateOptions = {}) {
    this.#view = view ?? null;
    this.#query = query;
    this.#detailOpen = detailOpen;
    this.#showAllReview = showAllReview;
  }

  get view() {
    return this.#view;
  }

  get query() {
    return this.#query;
  }

  get searching() {
    return this.#query.trim().length > 0;
  }

  get detailOpen() {
    return this.#detailOpen;
  }

  get showAllReview() {
    return this.#showAllReview;
  }

  get announcement() {
    return this.#announcement;
  }

  get widening() {
    return this.#widening;
  }

  get widenOpen() {
    return this.#widenOpen;
  }

  holdsChannel = (id: string) => {
    const { open, request } = this.picker;

    return (
      this.menu.shows({ kind: "channel", id }) ||
      (open && request?.kind === "move" && !request.bulk && request.ids[0] === id)
    );
  };

  holdsCircle = (key: string) => {
    const { open, request } = this.picker;

    return (
      this.menu.shows({ kind: "circle", key }) ||
      (open && request?.kind === "merge" && request.key === key)
    );
  };

  open = (view: WorkbenchView, focus = false) => {
    this.#view = view;
    this.#query = "";
    this.#detailOpen = true;
    if (focus) this.focus.toHeading();
  };

  closeDetail = () => {
    this.#detailOpen = false;
    this.focus.toNav();
  };

  search = (query: string) => {
    this.#query = query;
  };

  showAllFlagged = () => {
    this.#showAllReview = true;
  };

  announce = (text: string) => {
    this.#announcement = text;
  };

  askToWiden = (key: string) => {
    this.#widening = key;
    this.#widenOpen = true;
  };

  setWidenOpen = (open: boolean) => {
    this.#widenOpen = open;
  };
}
