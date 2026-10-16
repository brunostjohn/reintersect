import type { JSONContent } from "@tiptap/core";
import type { Attachment } from "svelte/attachments";
import type { EditorDerivedRef } from "#svelte/editorState/editorDerived.svelte.ts";
import type { ExtensionType, TiptapConfig, TiptapFocusPosition } from "./types";
import { m } from "@reintersect/copy/messages";
import { Editor, isAndroid, isiOS, resolveFocusPosition } from "@tiptap/core";
import { getAllContexts, onDestroy } from "svelte";
import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
import { createEditorEventScheduler } from "#svelte/editorState/editorEventScheduler.ts";
import { scrollCaretIntoView } from "#svelte/editorState/scrollCaretIntoView.ts";
import {
  IMAGE_GALLERY_CONTEXT_KEY,
  ImageGallery,
} from "#svelte/nodes/image/gallery/context.svelte.ts";
import { isDocEmpty } from "./docStatus";
import { getSvelteExtensions } from "./extensions";
import { createTiptapScrollTarget } from "./tiptapScrollTarget";

const DEFAULT_PLACEHOLDER = m.common_forms_editor_placeholder();

let editorSequence = 0;

export class TiptapController {
  readonly imageGallery = new ImageGallery("editor");
  readonly scrollTarget: Attachment<HTMLElement>;
  #editor: Editor;
  #type: ExtensionType;
  #editable: boolean;
  #hasDefaultExtensions: boolean;
  #autofocus: "start" | "end" | "all" | number | false;
  #onContentChangeSync: (() => void) | undefined;
  #destroyed = false;
  #everAttached = false;
  #revision = $state(0);
  #attachedElement = $state.raw<HTMLElement | null>(null);
  #scheduler = createEditorEventScheduler(() => {
    this.#revision += 1;
  });

  constructor(config: TiptapConfig) {
    const contexts = new Map(getAllContexts());
    contexts.set(IMAGE_GALLERY_CONTEXT_KEY, this.imageGallery);
    const editorAttributes = {
      ...(config.editorClass ? { class: config.editorClass } : {}),
      ...(config.editorLabel ? { "aria-label": config.editorLabel } : {}),
    };
    const { onPaste } = config;

    editorSequence += 1;

    this.#type = config.type;
    this.#editable = config.editable ?? true;
    this.#hasDefaultExtensions = !config.disableDefaultExtensions;
    this.#autofocus = config.autofocus === true ? "end" : (config.autofocus ?? false);
    // Captured once: callbacks close over live consumer state without making the controller's
    // operations responsible for tracking that state.
    this.#onContentChangeSync = config.onContentChangeSync;
    const pointer = { type: "" };
    this.#editor = new Editor({
      element: null,
      injectCSS: false,
      editorProps: {
        attributes: editorAttributes,
        handleDOMEvents: {
          pointerdown: (_view, event) => {
            pointer.type = event.pointerType;
            return false;
          },
          mousedown: (view, event) => {
            if (pointer.type !== "touch") return false;
            if (!(isiOS() && view.editable) || view.hasFocus() || event.defaultPrevented)
              return false;
            if (
              event.button !== 0 ||
              event.shiftKey ||
              event.metaKey ||
              event.ctrlKey ||
              event.altKey
            )
              return false;
            if (
              !(event.target instanceof HTMLElement) ||
              event.target.closest("[contenteditable]") !== view.dom
            )
              return false;

            const document = view.dom.ownerDocument;
            const range = document.caretRangeFromPoint(event.clientX, event.clientY);
            const selection = document.getSelection();
            if (!(range && selection && view.dom.contains(range.startContainer))) return false;

            event.preventDefault();
            const { transform } = view.dom.style;
            view.dom.style.transform = "translateY(-100vh)";
            view.dom.focus({ preventScroll: true });
            selection.removeAllRanges();
            selection.addRange(range);
            requestAnimationFrame(() => {
              view.dom.style.transform = transform;
            });
            return true;
          },
        },
        handlePaste: (_view, event) => onPaste?.(event) ?? false,
        handleScrollToSelection: (view) =>
          scrollCaretIntoView(view, this.#editor.storage.editorId.id),
      },
      extensions: [
        ...getSvelteExtensions({
          type: config.type,
          contexts,
          config: {
            editable: this.#editable,
            placeholder: config.placeholder ?? DEFAULT_PLACEHOLDER,
            editorId: `tiptap-${editorSequence}`,
            onIgnoredEnter: config.onIgnoredEnter,
            onEscapeStart: config.onEscapeStart,
            onEscapeEnd: config.onEscapeEnd,
            onSend: config.onSend,
            onEmptyEscape: config.onEmptyEscape,
            onModSend: config.onModSend,
            disableDefaultExtensions: config.disableDefaultExtensions ?? false,
            allowUploads: config.allowUploads ?? true,
            mentions: config.mentions ?? true,
            tables: config.tables,
            polls: config.polls,
            quotes: config.quotes,
            sendSurface: config.sendSurface,
            integrationBlocks: config.integrationBlocks,
            slashCommands: config.slashCommands,
          },
        }),
        ...(config.extensions ?? []),
      ],
      autofocus: false,
      editable: this.#editable,
      onUpdate: () => {
        // Deliberately synchronous: onUpdate never fires from teardown blur, and composers rely
        // on capture completing in the same call stack as the edit (submit -> clear -> close).
        this.#onContentChangeSync?.();
      },
      // Focus and blur can fire synchronously while Svelte reconciles removal of the editor's
      // DOM, where rune writes throw state_unsafe_mutation. The scheduler defers the revision
      // bump to a microtask; reads always come from the live editor, so nothing can go stale.
      onFocus: () => this.#scheduler.schedule(),
      onBlur: () => this.#scheduler.schedule(),
      onTransaction: () => this.#scheduler.schedule(),
    });
    this.scrollTarget = createTiptapScrollTarget(this.#editor.storage.editorId.id);

    // Restores stay silent (no update event): initialization is not a content change, and an
    // emitting restore would invoke onContentChangeSync synchronously inside createTiptap(),
    // before the consumer's script finished initializing (TDZ crashes on later declarations).
    if (config.content) {
      this.#editor.commands.setContent(config.content, { emitUpdate: false });
    }

    onDestroy(() => {
      this.#destroyed = true;
      this.#scheduler.dispose();
      this.#editor.destroy();
    });
  }

  /** The live editor. Commands go in through here; reactive state comes out of the getters. */
  get editor(): Editor {
    return this.#editor;
  }

  get type(): ExtensionType {
    return this.#type;
  }

  get editable(): boolean {
    return this.#editable;
  }

  get hasDefaultExtensions(): boolean {
    return this.#hasDefaultExtensions;
  }

  /** Reactive: true while the editor is mounted in the DOM via attach(). */
  get isAttached(): boolean {
    return this.#attachedElement !== null;
  }

  /** Reactive live read; also current when read imperatively in event handlers. */
  get isFocused(): boolean {
    this.#revision;
    // Tiptap's focus flag can linger after the view unmounts, so gate on attachment.
    return this.#attachedElement !== null && this.#editor.isFocused;
  }

  /**
   * Reactive: true when the document is empty or whitespace-only. Named to avoid colliding with
   * Tiptap's raw `editor.isEmpty`, which does not trim.
   */
  get isBlank(): boolean {
    this.#revision;
    return isDocEmpty(this.#editor.state.doc);
  }

  /**
   * A reactive value computed from live editor state, recomputed once per coalesced burst of
   * editor events and only republished when `equals` (shallow by default) reports a change.
   * Call during component init (like createTiptap itself): the subscription is owned by an
   * $effect, so calling from an event handler throws Svelte's effect_orphan error.
   */
  derived<T>(
    selector: (editor: Editor) => T,
    equals?: (previous: T, next: T) => boolean,
  ): EditorDerivedRef<T> {
    return editorDerived({ editor: () => this.#editor, selector, equals });
  }

  focus(position?: TiptapFocusPosition, options?: { scrollIntoView?: boolean }): void {
    if (!this.#attachedElement || this.#destroyed) return;

    if (isiOS() && position !== false && options?.scrollIntoView === false) {
      this.#editor.view.focus();
    }
    this.#editor.commands.focus(position, options);
  }

  clear(): void {
    if (this.#destroyed) return;

    this.#editor.commands.clearContent(true);
  }

  refreshDecorations(): void {
    if (this.#destroyed) return;

    this.#editor.view.dispatch(this.#editor.state.tr.setMeta("addToHistory", false));
  }

  getJSON(): JSONContent {
    return this.#editor.getJSON();
  }

  setContent(content: JSONContent | null): void {
    if (this.#destroyed) return;

    this.#editor.commands.setContent(content);
  }

  restoreContent(content: JSONContent | null): void {
    if (this.#destroyed) return;

    this.#editor.commands.setContent(content, { emitUpdate: false });
  }

  attach(element: HTMLElement): void {
    // Not editor.isDestroyed: Tiptap v3 reports a live-but-unmounted editor as destroyed.
    if (this.#destroyed) return;
    if (this.#attachedElement === element) return;
    if (this.#attachedElement) {
      this.#editor.unmount();
      // Tiptap does not clear this when unmount destroys the old view. The replacement has not
      // received focus, so carrying the old flag across would report a phantom focused editor.
      this.#editor.isFocused = false;
    }

    this.#editor.mount(element);
    this.#attachedElement = element;

    if (this.#everAttached) return;
    this.#everAttached = true;
    if (this.#autofocus !== false) this.#focusOnFirstAttach(this.#autofocus);
  }

  #focusOnFirstAttach(position: "start" | "end" | "all" | number): void {
    const { view } = this.#editor;
    const attachedElement = this.#attachedElement;
    const selection = resolveFocusPosition(this.#editor.state.doc, position);

    if (selection) view.dispatch(this.#editor.state.tr.setSelection(selection));
    if (isiOS() || isAndroid()) view.focus();
    requestAnimationFrame(() => {
      if (this.#attachedElement !== attachedElement || this.#destroyed) return;

      view.focus();
      this.#editor.commands.scrollIntoView();
    });
  }

  detach(element: HTMLElement): void {
    // Attachments clean up independently. An old mount point must not detach the editor after a
    // newer attachment has already taken ownership.
    if (this.#attachedElement !== element) return;

    if (!this.#destroyed) {
      this.#editor.unmount();
      // The view is destroyed with its DOM listeners already removed, so no blur event fires to
      // reset Tiptap's focus flag; clear it or a later attach() would report stale focus.
      this.#editor.isFocused = false;
    }

    this.#attachedElement = null;
  }
}

/**
 * Creates the owning controller for one Tiptap editor. Call during component init; the editor is
 * constructed synchronously (the dashboard never server-renders) and lives until the owning
 * component is destroyed, surviving mount-point swaps and dialog closes. Render it with
 * `<Tiptap controller={...} />`.
 */
export const createTiptap = (config: TiptapConfig): TiptapController =>
  new TiptapController(config);
