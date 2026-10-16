import type { MenuItemAttr } from "@reintersect/tiptap/isomorphic/blockUi";
import type { ActionFeedbackStore } from "@reintersect/ui/useActionFeedback";
import type { BlockUiLive } from "#svelte/nodes/blockUi/frame/live.svelte.ts";
import { m } from "@reintersect/copy/messages";
import { getContext, setContext } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { useCopyFeedback } from "#svelte/nodes/blockUi/interactive/feedback/copyFeedback.ts";
import { MountWhileOpen } from "#svelte/nodes/blockUi/primitives/mountWhileOpen.svelte.ts";

export interface RowMenuTarget {
  readonly key: string;
  readonly name: string;
  readonly items: ReadonlyArray<MenuItemAttr>;
  readonly anchor: HTMLElement;
}

const TABLE_ROW_MENUS_KEY: unique symbol = Symbol.for("@reintersect/tiptap/block-ui-row-menus");

export class TableRowMenus {
  readonly dropdown: MountWhileOpen;
  readonly copied: ActionFeedbackStore;
  readonly #busy = new SvelteSet<string>();
  #pressedKey: string | undefined;
  #target = $state.raw<RowMenuTarget>();
  #copiedKey = $state<string>();

  constructor(live: BlockUiLive) {
    this.dropdown = new MountWhileOpen(live);
    this.copied = useCopyFeedback(() =>
      m.integration_blocks_data_table_row_actions({ row: this.#target?.name ?? "" }),
    );
  }

  get target() {
    return this.#target;
  }

  isOpenFor(key: string) {
    return this.dropdown.open && this.#target?.key === key;
  }

  isBusy(key: string) {
    return this.#busy.has(key);
  }

  copyStatusFor(key: string) {
    return this.#copiedKey === key ? this.copied.status : "idle";
  }

  readonly press = (key: string) => {
    this.#pressedKey = this.isOpenFor(key) ? key : undefined;
  };

  readonly toggle = (target: RowMenuTarget) => {
    const reopening = this.#pressedKey === target.key;

    this.#pressedKey = undefined;
    if (reopening || this.isOpenFor(target.key)) {
      this.dropdown.open = false;
      return;
    }

    this.#target = target;
    this.dropdown.open = true;
  };

  readonly begin = () => {
    const key = this.#target?.key;

    if (key !== undefined) this.#busy.add(key);

    return () => {
      if (key !== undefined) this.#busy.delete(key);
    };
  };

  readonly markCopied = () => {
    this.#copiedKey = this.#target?.key;
  };
}

export const provideTableRowMenus = (menus: TableRowMenus) =>
  setContext(TABLE_ROW_MENUS_KEY, menus);

export const useTableRowMenus = () => getContext<TableRowMenus | undefined>(TABLE_ROW_MENUS_KEY);
