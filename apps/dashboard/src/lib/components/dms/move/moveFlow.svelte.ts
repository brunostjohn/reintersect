import type { ChatRowSelection } from "$lib/components/chatSurface/types";
import type { ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import type { MovePreviewLine } from "./moveRequests";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";
import { isMemberMessage } from "$lib/components/dms/chatRows";
import { moveRange } from "./moveSelection";

const DM_MOVE_FLOW_KEY = Symbol("dm-move-flow");

export interface MoveSourceRow {
  readonly id: string;
  readonly movable: boolean;
  readonly view: ChatRow;
}

const ROW_ATTRIBUTE = "data-chat-row";

const rowKeyAt = (target: EventTarget | null) =>
  target instanceof Element
    ? (target.closest(`[${ROW_ATTRIBUTE}]`)?.getAttribute(ROW_ATTRIBUTE) ?? null)
    : null;

const previewLine = ({ messageId, author, createdAt, plainText }: ChatMessageRow) => ({
  messageId,
  author,
  at: createdAt,
  text: plainText,
});

export class DmMoveFlow implements ChatRowSelection {
  readonly #enabled: () => boolean;
  #anchorId = $state<string | null>(null);
  #lines = $state.raw<ReadonlyArray<MovePreviewLine>>([]);
  #capped = $state(false);
  #reviewing = $state(false);
  #source: (() => ReadonlyArray<MoveSourceRow>) | null = null;
  readonly #selected = $derived(new Set(Array.map(this.#lines, ({ messageId }) => messageId)));

  constructor(enabled: () => boolean) {
    this.#enabled = enabled;
  }

  get enabled() {
    return this.#enabled();
  }

  get active() {
    return this.#anchorId !== null;
  }

  get reviewing() {
    return this.#reviewing;
  }

  get lines() {
    return this.#lines;
  }

  get capped() {
    return this.#capped;
  }

  isSelectable = isMemberMessage;

  isSelected = (messageId: string) => this.#selected.has(messageId);

  bindSource = (source: () => ReadonlyArray<MoveSourceRow>) => {
    this.#source = source;

    return () => {
      if (this.#source === source) this.#source = null;
    };
  };

  start = (row: ChatMessageRow) => {
    this.#anchorId = row.messageId;
    this.#lines = [previewLine(row)];
    this.#capped = false;
    this.#reviewing = false;
  };

  pick = (messageId: string) => {
    const anchorId = this.#anchorId;
    const rows = this.#source?.();
    if (anchorId === null || rows === undefined) return;

    const range = moveRange({ order: rows, anchorId, focusId: messageId });
    if (Option.isNone(range)) return;

    const picked = new Set(range.value.ids);

    this.#lines = Array.filterMap(rows, ({ id, view }) =>
      picked.has(id) && view.kind === "message" ? Option.some(previewLine(view)) : Option.none(),
    );
    this.#capped = range.value.capped;
  };

  pickFromClick = (event: MouseEvent) => {
    const key = rowKeyAt(event.target);

    event.preventDefault();
    event.stopPropagation();
    if (key !== null) this.pick(key);
  };

  pickFromKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!(event.target instanceof HTMLElement && event.target.hasAttribute(ROW_ATTRIBUTE))) return;

    event.preventDefault();
    this.pick(event.target.getAttribute(ROW_ATTRIBUTE) ?? "");
  };

  review = () => {
    this.#reviewing = this.#lines.length > 0;
  };

  closeReview = () => {
    this.#reviewing = false;
  };

  cancel = () => {
    this.#anchorId = null;
    this.#lines = [];
    this.#capped = false;
    this.#reviewing = false;
  };
}

export const provideDmMoveFlow = (enabled: () => boolean) =>
  setContext(DM_MOVE_FLOW_KEY, new DmMoveFlow(enabled));

export const useDmMoveFlow = () => getContext<DmMoveFlow | undefined>(DM_MOVE_FLOW_KEY);
