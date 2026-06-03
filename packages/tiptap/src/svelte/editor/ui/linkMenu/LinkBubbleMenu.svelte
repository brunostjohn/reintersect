<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import BubbleMenuWrapper from "@/svelte/editor/ui/bubbleMenu/BubbleMenuWrapper.svelte";
  import LinkPopoverBlock from "./LinkPopoverBlock.svelte";

  interface Props {
    editor: Editor;
    appendTo?: HTMLElement | (() => HTMLElement);
  }

  const { editor, appendTo }: Props = $props();

  let menuRange = $state<{ from: number; to: number } | null>(null);

  const linkUrl = $derived.by(() => {
    menuRange;

    const { href } = editor.getAttributes("link");
    return typeof href === "string" ? href : "";
  });

  const selectionIsEntirelyLink = () => {
    const { from, to, empty } = editor.state.selection;
    const linkMarkType = editor.state.schema.marks.link;

    if (empty || !linkMarkType) return false;

    let hasText = false;
    let isEntirelyLink = true;

    editor.state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return;

      hasText = true;
      if (!node.marks.some((mark) => mark.type === linkMarkType)) {
        isEntirelyLink = false;
      }
    });

    return hasText && isEntirelyLink;
  };

  interface ShouldShowOptions {
    editor: Editor;
    from: number;
    to: number;
  }

  const shouldShow = ({ editor: currentEditor, from, to }: ShouldShowOptions) => {
    if (from === to) return false;

    if (selectionIsEntirelyLink() && currentEditor.isEditable) {
      menuRange = { from, to };
      return true;
    }

    return false;
  };

  const editorChangeHandler = () => {
    if (selectionIsEntirelyLink()) {
      const { from, to } = editor.state.selection;
      menuRange = { from, to };
      return;
    }

    menuRange = null;
  };

  $effect(() => {
    if (!editor) return;

    editor.on("selectionUpdate", editorChangeHandler);
    editor.on("update", editorChangeHandler);

    return () => {
      editor.off("selectionUpdate", editorChangeHandler);
      editor.off("update", editorChangeHandler);
    };
  });

  const onSetLink = (url: string, options: { close?: boolean } = {}) => {
    const trimmedUrl = url.trim();
    const range = menuRange;

    if (!range) return;

    editor
      .chain()
      .setTextSelection(range)
      .extendMarkRange("link")
      .setLink({ href: trimmedUrl, target: "_blank" })
      .setTextSelection(range)
      .run();

    if (options.close) {
      editor.chain().focus().setTextSelection(range.to).unsetMark("link").run();
    }
  };

  const onUnsetLink = () => {
    const range = menuRange;
    const chain = editor.chain();

    if (range) {
      chain.setTextSelection(range);
    }

    chain.extendMarkRange("link").unsetLink().run();
  };

  const onClose = () => {
    const range = menuRange;

    menuRange = null;

    if (range) {
      editor.chain().focus().setTextSelection(range.to).unsetMark("link").run();
    }
  };
</script>

<BubbleMenuWrapper {editor} {shouldShow} {appendTo} pluginKey="linkBubbleMenu">
  <LinkPopoverBlock {onClose} onClear={onUnsetLink} url={linkUrl} onSave={onSetLink} />
</BubbleMenuWrapper>
