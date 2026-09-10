<script lang="ts">
  import { createTiptap } from "./createTiptap.svelte";
  import Tiptap from "./Tiptap.svelte";

  let outer = $state<HTMLDivElement>();
  let dialog = $state<HTMLDivElement>();
  let scroller = $state<HTMLDivElement>();
  let scrollTarget = $state(false);

  const tiptap = createTiptap({ type: "title", disableDefaultExtensions: true });
  const titleTiptap = createTiptap({ type: "title", disableDefaultExtensions: true });

  const mountedElement = (element: HTMLDivElement | undefined) => {
    if (!element) throw new Error("harness element is not mounted");
    return element;
  };

  export const controller = () => tiptap;
  export const titleController = () => titleTiptap;
  export const outerElement = () => mountedElement(outer);
  export const dialogElement = () => mountedElement(dialog);
  export const scrollerElement = () => mountedElement(scroller);
  export const focusEditor = () => {
    const { dom } = tiptap.editor.view;
    window.getSelection()?.collapse(dom, 0);
    dom.dispatchEvent(new FocusEvent("focus"));
    dom.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  };
  export const setKeyboardInset = (next: number) => {
    document.documentElement.dataset.keyboardInset = String(next);
  };
  export const setScrollTarget = (next: boolean) => {
    scrollTarget = next;
  };
  export const typeCharacter = (text: string) => {
    const { editor } = tiptap;
    window.getSelection()?.collapse(editor.view.dom, 0);
    editor.view.dispatch(editor.state.tr.insertText(text).scrollIntoView());
  };
  export const typeCharacterWithoutScroll = (text: string) => {
    const { editor } = tiptap;
    window.getSelection()?.collapse(editor.view.dom, 0);
    editor.view.dispatch(editor.state.tr.insertText(text));
  };
  export const typeTitleCharacter = (text: string) => {
    const { editor } = titleTiptap;
    window.getSelection()?.collapse(editor.view.dom, 0);
    editor.view.dispatch(editor.state.tr.insertText(text).scrollIntoView());
  };
</script>

<div bind:this={outer}>
  <div
    bind:this={dialog}
    data-tiptap-scroll-target={scrollTarget ? tiptap.editor.storage.editorId.id : undefined}
  >
    <div bind:this={scroller}>
      <Tiptap controller={titleTiptap} disableLinkBubbleMenu />
      <Tiptap controller={tiptap} disableLinkBubbleMenu />
    </div>
  </div>
</div>
