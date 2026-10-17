import { useCallback, useSyncExternalStore } from "react";

const NO_BODIES: ReadonlyMap<string, string> = new Map();

export class ReviewDraftEditor {
  readonly #listeners = new Set<() => void>();
  #bodies = NO_BODIES;
  #focusKey: string | undefined;

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  bodyOf = (key: string) => this.#bodies.get(key);

  wantsFocus = (key: string) => this.#focusKey === key;

  write = (key: string, body: string) => {
    if (this.#bodies.get(key) === body) return;
    this.#bodies = new Map(this.#bodies).set(key, body);
    this.#emit();
  };

  open = (key: string, body: string) => {
    this.#focusKey = key;
    if (!this.#bodies.has(key)) this.write(key, body);
  };

  drop = (key: string) => {
    if (this.#focusKey === key) this.#focusKey = undefined;
    if (!this.#bodies.has(key)) return;
    this.#bodies = new Map([...this.#bodies].filter(([entry]) => entry !== key));
    this.#emit();
  };

  focused = (key: string) => {
    if (this.#focusKey === key) this.#focusKey = undefined;
  };

  #emit = () => {
    for (const listener of this.#listeners) listener();
  };
}

export const useReviewDraftBody = (editor: ReviewDraftEditor, key: string) =>
  useSyncExternalStore(
    editor.subscribe,
    useCallback(() => editor.bodyOf(key), [editor, key]),
  );
