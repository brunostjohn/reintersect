import { Array, Option, pipe } from "effect";

const MENU_SELECTOR = '[role="menu"]';

interface ListRowMenuOptions<Row> {
  readonly rowAttribute: string | ReadonlyArray<string>;
  readonly blocked: (row: Row, id: string) => boolean;
  readonly accepts?: (event: MouseEvent) => boolean;
}

export class ListRowMenu<Row> {
  readonly #rows = new Map<string, () => Row>();
  readonly #rowAttributes: ReadonlyArray<string>;
  readonly #rowSelector: string;
  readonly #blocked: (row: Row, id: string) => boolean;
  readonly #accepts: (event: MouseEvent) => boolean;
  #openedFor = $state<string | null>(null);
  #returnFocus: HTMLElement | null = null;
  #shown = false;
  dropdownOpen = $state(false);
  contextMenuOpen = $state(false);

  constructor({ rowAttribute, blocked, accepts = () => true }: ListRowMenuOptions<Row>) {
    this.#rowAttributes = Array.ensure(rowAttribute);
    this.#rowSelector = Array.map(this.#rowAttributes, (attribute) => `[${attribute}]`).join(",");
    this.#blocked = blocked;
    this.#accepts = accepts;
  }

  register = (id: string, read: () => Row) => {
    this.#rows.set(id, read);

    return () => {
      if (this.#rows.get(id) !== read) return;

      this.#rows.delete(id);
      if (this.#openedFor === id && this.open) this.close();
    };
  };

  get open() {
    return this.dropdownOpen || this.contextMenuOpen;
  }

  get row() {
    const id = this.#openedFor;
    const read = id === null ? undefined : this.#rows.get(id);

    return read === undefined ? null : read();
  }

  isOpenFor = (id: string) => this.open && this.#openedFor === id;

  #aim(id: string) {
    const focused = document.activeElement;

    this.#returnFocus =
      focused instanceof HTMLElement &&
      focused !== document.body &&
      focused.matches(":focus-visible")
        ? focused
        : null;
    this.#openedFor = id;
  }

  #rowIdOf = (row: Element) =>
    pipe(
      this.#rowAttributes,
      Array.findFirst((attribute) => Option.fromNullable(row.getAttribute(attribute))),
      Option.getOrNull,
    );

  shouldOpen = (event: MouseEvent) => {
    if (!this.#accepts(event)) return false;

    const target = event.target instanceof Element ? event.target.closest(this.#rowSelector) : null;
    const id = target === null ? null : this.#rowIdOf(target);
    const read = id === null ? undefined : this.#rows.get(id);

    if (id === null || read === undefined || this.#blocked(read(), id)) return false;

    this.#aim(id);

    return true;
  };

  openFrom = (id: string) => {
    if (this.dropdownOpen && this.#openedFor === id) return;

    this.dropdownOpen = false;
    this.#aim(id);
  };

  close = () => {
    this.dropdownOpen = false;
    this.contextMenuOpen = false;
  };

  follow = (open: boolean) => {
    if (open) {
      this.#shown = true;
      return;
    }
    if (!this.#shown) return;

    this.#shown = false;
    queueMicrotask(this.#settleFocus);
  };

  keepFocus = (event: Event) => {
    event.preventDefault();
  };

  #settleFocus = () => {
    const target = this.#returnFocus;
    const active = document.activeElement;

    this.#returnFocus = null;
    if (!target?.isConnected) return;
    if (
      active !== null &&
      active !== document.body &&
      active.isConnected &&
      active.closest(MENU_SELECTOR) === null
    ) {
      return;
    }

    target.focus({ preventScroll: true });
  };
}
