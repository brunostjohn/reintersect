import type { Editor } from "@tiptap/core";
import { Option } from "effect";

const LEAVE_GRACE_MS = 180;

const tableWrapperAt = (root: HTMLElement, target: EventTarget | null) =>
  Option.fromNullable(
    target instanceof Element ? target.closest<HTMLElement>(".tableWrapper") : null,
  ).pipe(Option.filter((wrapper) => root.contains(wrapper)));

export class TableEdgeHover {
  #table = $state.raw<HTMLElement | null>(null);
  #leaveTimer: ReturnType<typeof setTimeout> | undefined;

  get table() {
    return this.#table;
  }

  hold = () => {
    clearTimeout(this.#leaveTimer);
  };

  release = () => {
    clearTimeout(this.#leaveTimer);
    this.#leaveTimer = setTimeout(() => {
      this.#table = null;
    }, LEAVE_GRACE_MS);
  };

  track = (editor: Editor) => {
    const root = editor.view.dom;
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      Option.match(tableWrapperAt(root, event.target), {
        onNone: this.release,
        onSome: (wrapper) => {
          this.hold();
          this.#table = wrapper;
        },
      });
    };

    root.addEventListener("pointermove", follow);
    root.addEventListener("pointerleave", this.release);

    return () => {
      clearTimeout(this.#leaveTimer);
      root.removeEventListener("pointermove", follow);
      root.removeEventListener("pointerleave", this.release);
    };
  };
}
