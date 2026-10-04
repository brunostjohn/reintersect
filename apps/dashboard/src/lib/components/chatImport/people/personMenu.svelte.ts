import { Option, pipe } from "effect";
import { focusFirst, ROW_FOCUS_TARGETS } from "./rowFocus";

export const PERSON_MENU_ATTR = "data-person-menu";

const MENU_BUTTON = 'button[aria-haspopup="menu"]';

const REOPEN_GUARD_MS = 400;

interface PersonMenuAim {
  readonly personId: string;
  readonly anchor: HTMLElement;
}

interface AnchorDismissal {
  readonly anchor: HTMLElement;
  readonly at: number;
}

const isMenuKey = (event: KeyboardEvent) =>
  event.key === "ContextMenu" || (event.shiftKey && event.key === "F10");

const aimOf = (target: EventTarget | null) =>
  pipe(
    Option.liftPredicate(target, (node): node is Element => node instanceof Element),
    Option.flatMap((node) =>
      Option.fromNullable(node.closest<HTMLElement>(`[${PERSON_MENU_ATTR}]`)),
    ),
    Option.flatMap((row) =>
      Option.map(Option.fromNullable(row.getAttribute(PERSON_MENU_ATTR)), (personId) => ({
        personId,
        anchor: row.querySelector<HTMLElement>(MENU_BUTTON) ?? row,
      })),
    ),
  );

export class PersonMenu {
  #personId = $state<string | null>(null);
  #anchor = $state.raw<HTMLElement | null>(null);
  #row: HTMLElement | null = null;
  #dropdownOpen = $state(false);
  #contextOpen = $state(false);
  #dismissal: Option.Option<AnchorDismissal> = Option.none();

  get personId() {
    return this.#personId;
  }

  get anchor() {
    return this.#anchor;
  }

  get dropdownOpen() {
    return this.#dropdownOpen;
  }

  get contextOpen() {
    return this.#contextOpen;
  }

  shows = (personId: string) =>
    (this.#dropdownOpen || this.#contextOpen) && this.#personId === personId;

  show = ({ personId, anchor }: PersonMenuAim) => {
    const reopening = Option.exists(
      this.#dismissal,
      (dismissal) =>
        dismissal.anchor === anchor && performance.now() - dismissal.at < REOPEN_GUARD_MS,
    );

    this.#dismissal = Option.none();
    if (reopening) return;

    this.#aim({ personId, anchor });
    this.#dropdownOpen = true;
  };

  aimAt = (event: MouseEvent) =>
    Option.match(aimOf(event.target), {
      onNone: () => false,
      onSome: (aim) => {
        this.#aim(aim);
        return true;
      },
    });

  setDropdownOpen = (open: boolean) => {
    this.#dropdownOpen = open;
  };

  setContextOpen = (open: boolean) => {
    this.#contextOpen = open;
  };

  dismissedBy = (event: PointerEvent) => {
    this.#dismissal = pipe(
      Option.fromNullable(this.#anchor),
      Option.filter((anchor) => event.target instanceof Node && anchor.contains(event.target)),
      Option.map((anchor) => ({ anchor, at: performance.now() })),
    );
  };

  restoreFocus = () => {
    const anchor = this.#anchor;
    const row = this.#row;

    if (anchor?.isConnected) anchor.focus({ preventScroll: true });
    else if (row?.isConnected) focusFirst(row, ROW_FOCUS_TARGETS);
  };

  #aim = ({ personId, anchor }: PersonMenuAim) => {
    this.#personId = personId;
    this.#anchor = anchor;
    this.#row = anchor.closest<HTMLElement>(`[${PERSON_MENU_ATTR}]`);
  };

  keys = (node: HTMLElement) => {
    const onKeydown = (event: KeyboardEvent) => {
      if (!isMenuKey(event)) return;

      Option.map(aimOf(event.target), (aim) => {
        event.preventDefault();
        this.show(aim);
      });
    };

    node.addEventListener("keydown", onKeydown);

    return () => node.removeEventListener("keydown", onKeydown);
  };
}
