<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { TiptapConfig, TiptapFocusPosition } from "./types";
  import { Selection } from "@tiptap/pm/state";
  import { createTiptap } from "./createTiptap.svelte";
  import Tiptap from "./Tiptap.svelte";

  interface Props {
    autofocus?: TiptapConfig["autofocus"];
    initialContent?: JSONContent | null;
    type?: TiptapConfig["type"];
  }

  const { autofocus, initialContent, type = "title" }: Props = $props();

  let json: JSONContent | null = $state(null);
  let visible = $state(true);
  let replacementVisible = $state(false);

  const tiptap = createTiptap({
    // svelte-ignore state_referenced_locally -- create-time schema seed
    type,
    disableDefaultExtensions: true,
    // svelte-ignore state_referenced_locally -- create-time autofocus seed
    autofocus,
    // svelte-ignore state_referenced_locally -- create-time content seed
    content: initialContent,
    // References a const declared below createTiptap on purpose: consumers wire capture
    // callbacks to later declarations, so an emitting restore during construction would crash
    // with a TDZ ReferenceError. Initial restores must stay silent.
    onContentChangeSync: () => recordContentChange(tiptap.getJSON()),
  });

  let contentChanges = $state(0);
  const recordContentChange = (content: JSONContent) => {
    contentChanges += 1;
    json = content;
  };

  export const contentChangeCount = () => contentChanges;
  export const restore = (content: JSONContent | null) => tiptap.restoreContent(content);

  export const focusEditor = () => tiptap.editor.view.dom.dispatchEvent(new FocusEvent("focus"));
  export const focusWithoutScroll = (position?: TiptapFocusPosition) =>
    tiptap.focus(position, { scrollIntoView: false });
  export const blurEditor = () => tiptap.editor.view.dom.dispatchEvent(new FocusEvent("blur"));
  export const hideEditor = () => {
    visible = false;
  };
  // Real browsers never deliver blur to a destroyed view either: prosemirror removes the DOM
  // listeners before removing the DOM, so this models every detach, not an edge case.
  export const hideEditorWithoutBlur = () => {
    suppressTeardownBlur = true;
    visible = false;
  };
  export const showEditor = () => {
    visible = true;
  };
  export const showReplacement = () => {
    replacementVisible = true;
  };
  export const activeMountPoint = () =>
    tiptap.editor.view.dom.closest<HTMLElement>("[data-mount-point]")?.dataset.mountPoint;
  export const isFocused = () => tiptap.isFocused;
  export const isAttached = () => tiptap.isAttached;
  export const insertText = (text: string) => {
    const { editor } = tiptap;
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const submitRace = () => {
    insertText("x");
    tiptap.clear();
    visible = false;
  };
  export const boundText = () => json?.content?.[0]?.content?.[0]?.text;
  export const editorText = () => tiptap.editor.state.doc.textContent;
  export const lastNodeType = () => tiptap.editor.state.doc.lastChild?.type.name;
  export const editorAutofocusOption = () => tiptap.editor.options.autofocus;
  export const selectionFrom = () => tiptap.editor.state.selection.from;
  export const selectionAtDocEnd = () => {
    const { state } = tiptap.editor;
    return state.selection.eq(Selection.atEnd(state.doc));
  };
  export const setCaret = (position: number) => tiptap.editor.commands.setTextSelection(position);

  let suppressTeardownBlur = false;

  const shouldRenderEditor = () => {
    if (visible) return true;
    if (suppressTeardownBlur) {
      suppressTeardownBlur = false;
      return false;
    }

    // jsdom does not blur a focused element when Svelte removes it. Dispatch here to model the
    // browser's synchronous blur while the conditional block is still being reconciled.
    const { editor } = tiptap;
    editor.view.dispatch(editor.state.tr.setMeta("testUnmount", true));
    editor.view.dom.dispatchEvent(new FocusEvent("blur"));
    return false;
  };
</script>

{#if shouldRenderEditor()}
  <div data-mount-point="original">
    <Tiptap controller={tiptap} disableLinkBubbleMenu />
  </div>
{/if}

{#if replacementVisible}
  <div data-mount-point="replacement">
    <Tiptap controller={tiptap} disableLinkBubbleMenu />
  </div>
{/if}

<output data-testid="focus-state">{tiptap.isFocused ? "focused" : "blurred"}</output>
