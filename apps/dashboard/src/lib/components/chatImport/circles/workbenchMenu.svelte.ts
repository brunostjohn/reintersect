import type { FocusOrigin, WorkbenchFocus } from "./workbenchFocus";
import { Option } from "effect";

export type MenuTarget =
  | { readonly kind: "channel"; readonly id: string }
  | { readonly kind: "circle"; readonly key: string };

export interface MenuAim {
  readonly target: MenuTarget;
  readonly origin: HTMLElement;
}

export interface MenuOpening extends MenuAim {
  readonly anchor: HTMLElement;
}

interface AnchorDismissal {
  readonly anchor: HTMLElement;
  readonly at: number;
}

const REOPEN_GUARD_MS = 400;

const sameTarget = (left: MenuTarget, right: MenuTarget) =>
  left.kind === "channel"
    ? right.kind === "channel" && left.id === right.id
    : right.kind === "circle" && left.key === right.key;

export class MenuState {
  readonly #focus: WorkbenchFocus;

  #target = $state.raw<MenuTarget | null>(null);
  #anchor = $state.raw<HTMLElement | null>(null);
  #dropdownOpen = $state(false);
  #contextOpen = $state(false);
  #origin: Option.Option<FocusOrigin> = Option.none();
  #handoff: Option.Option<() => void> = Option.none();
  #dismissal: Option.Option<AnchorDismissal> = Option.none();

  constructor(focus: WorkbenchFocus) {
    this.#focus = focus;
  }

  get target() {
    return this.#target;
  }

  get anchor() {
    return this.#anchor;
  }

  get open() {
    return this.#dropdownOpen || this.#contextOpen;
  }

  get dropdownOpen() {
    return this.#dropdownOpen;
  }

  get contextOpen() {
    return this.#contextOpen;
  }

  shows = (target: MenuTarget) =>
    this.open && this.#target !== null && sameTarget(this.#target, target);

  aim = ({ target, origin }: MenuAim) => {
    this.#target = target;
    this.#origin = Option.some(this.#focus.originOf(origin));
    this.#handoff = Option.none();
  };

  show = ({ target, origin, anchor }: MenuOpening) => {
    const reopening = Option.exists(
      this.#dismissal,
      (dismissal) =>
        dismissal.anchor === anchor && performance.now() - dismissal.at < REOPEN_GUARD_MS,
    );

    this.#dismissal = Option.none();
    if (reopening) return;

    this.aim({ target, origin });
    this.#anchor = anchor;
    this.#dropdownOpen = true;
  };

  setDropdownOpen = (open: boolean) => {
    this.#dropdownOpen = open;
  };

  setContextOpen = (open: boolean) => {
    this.#contextOpen = open;
  };

  dismissedBy = (event: PointerEvent) => {
    this.#dismissal = Option.filter(
      Option.map(Option.fromNullable(this.#anchor), (anchor) => ({
        anchor,
        at: performance.now(),
      })),
      ({ anchor }) => event.target instanceof Node && anchor.contains(event.target),
    );
  };

  close = () => {
    this.#dropdownOpen = false;
    this.#contextOpen = false;
  };

  focusAfterClose = (focus: () => void) => {
    this.#handoff = Option.some(focus);
  };

  restoreFocus = () => {
    const handoff = this.#handoff;

    this.#handoff = Option.none();
    Option.match(handoff, {
      onNone: () => Option.map(this.#origin, this.#focus.restore),
      onSome: (focus) => focus(),
    });
  };
}
