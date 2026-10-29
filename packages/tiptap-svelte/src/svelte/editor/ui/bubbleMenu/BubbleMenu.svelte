<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Separator } from "@reintersect/ui";
  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import {
    Blockquote,
    Bold,
    ClearFormatting,
    CodeBlock,
    HeadingDropdown,
    InlineCode,
    Italic,
    Link,
    ListDropdown,
    Strike,
    Underline,
  } from "./items";

  interface Props {
    editor: Editor;
    leading?: Snippet;
    trailing?: Snippet;
  }

  const { editor, leading, trailing }: Props = $props();

  let menuElement: HTMLDivElement | null = $state(null);

  const focusableSelector = [
    "button:not(:disabled)",
    "[role='menuitem']:not([aria-disabled='true'])",
  ].join(",");

  const getFocusableItems = (): HTMLElement[] => {
    if (!menuElement) return [];

    return Array.from(menuElement.querySelectorAll<HTMLElement>(focusableSelector)).filter(
      (element) => element.tabIndex !== -1,
    );
  };

  const focusFirstItem = () => {
    getFocusableItems()[0]?.focus();
  };

  const focusSiblingItem = (direction: 1 | -1) => {
    const items = getFocusableItems();
    if (items.length === 0) return;

    const activeIndex = items.indexOf(document.activeElement as HTMLElement);
    const nextIndex =
      activeIndex === -1 ? 0 : (activeIndex + direction + items.length) % items.length;

    items[nextIndex]?.focus();
  };

  const handleFocus = (event: FocusEvent) => {
    if (event.target !== menuElement) return;

    focusFirstItem();
  };

  const toolbarHotkeys = createHotkeysAttachment([
    { hotkey: "ArrowRight", callback: () => focusSiblingItem(1) },
    { hotkey: "ArrowLeft", callback: () => focusSiblingItem(-1) },
    { hotkey: "Home", callback: focusFirstItem },
    { hotkey: "End", callback: () => getFocusableItems().at(-1)?.focus() },
  ]);

  const selectionContainsLink = () => {
    const { from, to, empty } = editor.state.selection;
    const linkMarkType = editor.state.schema.marks.link;

    if (empty || !linkMarkType) return false;

    let hasLink = false;

    editor.state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return;

      if (node.marks.some((mark) => mark.type === linkMarkType)) {
        hasLink = true;
      }
    });

    return hasLink;
  };

  const activeMarks = editorDerived({
    editor: () => editor,
    selector: (currentEditor) => ({
      blockquote: currentEditor.isActive("blockquote"),
      bold: currentEditor.isActive("bold"),
      code: currentEditor.isActive("code"),
      codeBlock: currentEditor.isActive("codeBlock"),
      italic: currentEditor.isActive("italic"),
      strike: currentEditor.isActive("strike"),
      underline: currentEditor.isActive("underline"),
      link: selectionContainsLink(),
    }),
  });
</script>

<div
  bind:this={menuElement}
  role="toolbar"
  aria-label={m.editor_bubble_toolbar_label()}
  tabindex="0"
  {@attach toolbarHotkeys}
  onfocus={handleFocus}
  class="flex rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-2 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  {#if leading}
    {@render leading()}
    <Separator orientation="vertical" class="mx-1 h-7" />
  {/if}
  <HeadingDropdown {editor} />
  <Bold {editor} pressed={activeMarks.current.bold} />
  <Italic {editor} pressed={activeMarks.current.italic} />
  <Strike {editor} pressed={activeMarks.current.strike} />
  <Underline {editor} pressed={activeMarks.current.underline} />
  <Link {editor} pressed={activeMarks.current.link} />
  <Blockquote {editor} pressed={activeMarks.current.blockquote} />
  <InlineCode {editor} pressed={activeMarks.current.code} />
  <CodeBlock {editor} pressed={activeMarks.current.codeBlock} />
  <ListDropdown {editor} />
  <Separator orientation="vertical" class="mx-1 h-7" />
  <ClearFormatting {editor} />
  {#if trailing}
    <Separator orientation="vertical" class="mx-1 h-7" />
    {@render trailing()}
  {/if}
</div>
