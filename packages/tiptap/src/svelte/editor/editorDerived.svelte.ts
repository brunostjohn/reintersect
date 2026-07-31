import type { Editor } from "@tiptap/core";
import { untrack } from "svelte";
import { createEditorEventScheduler } from "./editorEventScheduler";

interface EditorDerivedOptions<TEditor extends Editor | null, T> {
  editor: () => TEditor;
  selector: (editor: Editor) => T;
  equals?: (previous: T, next: T) => boolean;
}

export interface EditorDerivedRef<T> {
  readonly current: T;
}

const EDITOR_DERIVED_EVENTS = ["transaction", "focus", "blur", "selectionUpdate"] as const;

const isPlainRecord = (value: object): value is Record<string, unknown> => {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const shallowEnumerableEquals = (previous: object, next: object): boolean => {
  const keys = Object.keys(previous);
  if (keys.length !== Object.keys(next).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(next, key) && Object.is(Reflect.get(previous, key), Reflect.get(next, key)),
  );
};

const shallowEquals = (previous: unknown, next: unknown): boolean => {
  if (Object.is(previous, next)) return true;
  if (
    typeof previous !== "object" ||
    typeof next !== "object" ||
    previous === null ||
    next === null
  ) {
    return false;
  }

  if (Array.isArray(previous) || Array.isArray(next)) {
    return (
      Array.isArray(previous) && Array.isArray(next) && shallowEnumerableEquals(previous, next)
    );
  }

  if (!(isPlainRecord(previous) && isPlainRecord(next))) return false;
  return shallowEnumerableEquals(previous, next);
};

export function editorDerived<T>(options: EditorDerivedOptions<Editor, T>): EditorDerivedRef<T>;
export function editorDerived<T>(
  options: EditorDerivedOptions<Editor | null, T>,
): EditorDerivedRef<T | undefined>;

/**
 * A reactive value derived from live editor state. Editor events are coalesced into one microtask
 * flush that recomputes against the live editor with identity and destruction guarded here, so
 * consumers never write Svelte state from a synchronous Tiptap listener (which throws
 * state_unsafe_mutation when the browser emits blur while Svelte is reconciling teardown).
 *
 * Presentation state only: decision points such as submit handlers must recompute from
 * `editor.state` at the moment of action instead of trusting a snapshot flushed on the microtask
 * queue.
 */
export function editorDerived<T>(
  options: EditorDerivedOptions<Editor | null, T>,
): EditorDerivedRef<T | undefined> {
  const equals = options.equals ?? shallowEquals;

  // Note: `editor.isDestroyed` is true for a live editor that merely is not mounted (Tiptap v3
  // reports destruction from the missing view), so liveness is tracked through the editor's own
  // destroy event instead.
  const read = (editor: Editor | null) =>
    editor ? { value: options.selector(editor) } : undefined;

  let snapshot = $state.raw(read(options.editor()));

  $effect(() => {
    const editor = options.editor();

    untrack(() => {
      const next = read(editor);
      if (!(snapshot && next && equals(snapshot.value, next.value))) {
        snapshot = next;
      }
    });

    if (!editor) return;

    const scheduler = createEditorEventScheduler(() => {
      const next = read(editor);
      if (!next) return;
      if (snapshot && equals(snapshot.value, next.value)) return;

      snapshot = next;
    });
    const schedule = () => scheduler.schedule();
    const handleDestroy = () => scheduler.dispose();

    for (const event of EDITOR_DERIVED_EVENTS) {
      editor.on(event, schedule);
    }
    editor.on("destroy", handleDestroy);

    return () => {
      scheduler.dispose();
      for (const event of EDITOR_DERIVED_EVENTS) {
        editor.off(event, schedule);
      }
      editor.off("destroy", handleDestroy);
    };
  });

  return {
    get current() {
      return snapshot?.value;
    },
  };
}
