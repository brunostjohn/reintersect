import type { Attachment } from "svelte/attachments";
import { Array, Option, pipe } from "effect";
import { tick } from "svelte";

const ROW = "li[data-index]";

const CONTROL = "button:not(:disabled), input:not(:disabled)";

export interface FocusOrigin {
  readonly node: HTMLElement;
  readonly rows: Option.Option<Element>;
  readonly index: number;
}

class ElementSlot<Target extends HTMLElement> {
  #node: Target | null = null;

  get current() {
    return Option.fromNullable(this.#node);
  }

  attach: Attachment<Target> = (node) => {
    this.#node = node;

    return () => {
      if (this.#node === node) this.#node = null;
    };
  };
}

const rowIndexOf = (node: Element) =>
  pipe(
    Option.fromNullable(node.closest(ROW)),
    Option.flatMap((row) => Option.fromNullable(row.getAttribute("data-index"))),
    Option.map(Number),
  );

const firstControl = (within: Element) =>
  Option.fromNullable(within.querySelector<HTMLElement>(CONTROL));

const rowControlFrom = (rows: Element, index: number) => {
  const controls = Array.filterMap(Array.fromIterable(rows.querySelectorAll(ROW)), (row) =>
    Option.all({ at: rowIndexOf(row), control: firstControl(row) }),
  );

  return pipe(
    Array.findFirst(controls, ({ at }) => at >= index),
    Option.orElse(() => Array.last(controls)),
    Option.map(({ control }) => control),
  );
};

const takesFocus = (node: HTMLElement) => {
  node.focus();

  return document.activeElement === node;
};

export class WorkbenchFocus {
  readonly #heading = new ElementSlot<HTMLElement>();
  readonly #search = new ElementSlot<HTMLInputElement>();
  readonly #nav = new ElementSlot<HTMLElement>();
  readonly #pane = new ElementSlot<HTMLElement>();
  readonly #bulkBar = new ElementSlot<HTMLElement>();
  readonly #moreOptions = new ElementSlot<HTMLElement>();
  readonly #name = new ElementSlot<HTMLInputElement>();

  readonly heading = this.#heading.attach;
  readonly searchInput = this.#search.attach;
  readonly nav = this.#nav.attach;
  readonly pane = this.#pane.attach;
  readonly bulkBar = this.#bulkBar.attach;
  readonly moreOptions = this.#moreOptions.attach;
  readonly name = this.#name.attach;

  toSearch = () => Option.exists(this.#search.current, takesFocus);

  toBulkBar = () =>
    pipe(this.#bulkBar.current, Option.flatMap(firstControl), Option.exists(takesFocus));

  toHeading = () => {
    void tick().then(() => this.#settle(Option.none()));
  };

  toName = () => {
    void tick().then(() =>
      Option.map(this.#name.current, (input) => {
        input.focus();
        input.select();
      }),
    );
  };

  toNav = () => {
    void tick().then(() => Option.exists(this.#nav.current, takesFocus));
  };

  toMoreOptions = () => {
    void tick().then(
      () => Option.exists(this.#moreOptions.current, takesFocus) || this.#settle(Option.none()),
    );
  };

  escapeToBulkBar = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !this.toBulkBar()) return;

    event.preventDefault();
  };

  originOf = (node: HTMLElement): FocusOrigin => ({
    node,
    rows: pipe(
      this.#pane.current,
      Option.filter((pane) => pane.contains(node)),
      Option.flatMap((pane) => Option.fromNullable(pane.querySelector("ul"))),
    ),
    index: Option.getOrElse(rowIndexOf(node), () => 0),
  });

  restore = ({ node, rows, index }: FocusOrigin) => {
    void tick().then(
      () =>
        (node.isConnected && takesFocus(node)) ||
        this.#settle(
          pipe(
            rows,
            Option.filter((list) => list.isConnected),
            Option.flatMap((list) => rowControlFrom(list, index)),
          ),
        ),
    );
  };

  keep = (node: HTMLElement) => this.restore(this.originOf(node));

  #settle = (row: Option.Option<HTMLElement>) =>
    Array.some(Array.getSomes([row, this.#heading.current, this.#nav.current]), takesFocus);
}
