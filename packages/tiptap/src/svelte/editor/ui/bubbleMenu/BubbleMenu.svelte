<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { Separator } from "@reintersect/ui";
  import { Iterable, pipe } from "effect";
  import { useDebounce, watch } from "runed";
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
  }

  const { editor }: Props = $props();

  let menuElement: HTMLDivElement | null = $state(null);
  let activeMarks = $state({
    blockquote: false,
    bold: false,
    code: false,
    codeBlock: false,
    italic: false,
    strike: false,
    underline: false,
    link: false,
  });

  const focusableSelector = [
    "button:not(:disabled)",
    "[role='menuitem']:not([aria-disabled='true'])",
  ].join(",");

  const getFocusableItems = (): HTMLElement[] => {
    if (!menuElement) return [];

    return pipe(
      menuElement.querySelectorAll<HTMLElement>(focusableSelector),
      Iterable.filter((element) => element.tabIndex !== -1),
      (items) => Array.from(items),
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

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      focusSiblingItem(1);
      return;
    }

    if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusSiblingItem(-1);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      focusFirstItem();
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      getFocusableItems().at(-1)?.focus();
    }
  };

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

  watch(
    () => editor,
    () => {
      if (!editor) return;

      const updateActiveMarks = useDebounce(() => {
        activeMarks = {
          blockquote: editor.isActive("blockquote"),
          bold: editor.isActive("bold"),
          code: editor.isActive("code"),
          codeBlock: editor.isActive("codeBlock"),
          italic: editor.isActive("italic"),
          strike: editor.isActive("strike"),
          underline: editor.isActive("underline"),
          link: selectionContainsLink(),
        };
      }, 100);

      updateActiveMarks();

      editor.on("selectionUpdate", updateActiveMarks);
      editor.on("transaction", updateActiveMarks);

      return () => {
        editor.off("selectionUpdate", updateActiveMarks);
        editor.off("transaction", updateActiveMarks);
      };
    },
  );
</script>

<div
  bind:this={menuElement}
  role="toolbar"
  aria-label="Text formatting"
  tabindex="-1"
  onfocus={handleFocus}
  onkeydown={handleKeydown}
  class="flex rounded-xl border border-card-foreground/15 bg-primary-foreground bg-opacity-100 p-2 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
>
  <HeadingDropdown {editor} />
  <Bold {editor} pressed={activeMarks.bold} />
  <Italic {editor} pressed={activeMarks.italic} />
  <Strike {editor} pressed={activeMarks.strike} />
  <Underline {editor} pressed={activeMarks.underline} />
  <Link {editor} pressed={activeMarks.link} />
  <Blockquote {editor} pressed={activeMarks.blockquote} />
  <InlineCode {editor} pressed={activeMarks.code} />
  <CodeBlock {editor} pressed={activeMarks.codeBlock} />
  <ListDropdown {editor} />
  <Separator orientation="vertical" class="mx-1 h-7" />
  <ClearFormatting {editor} />
</div>
