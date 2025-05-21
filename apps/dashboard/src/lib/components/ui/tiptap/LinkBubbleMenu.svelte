<script lang="ts">
  import { Editor } from "@tiptap/core";
  import BubbleMenuWrapper from "./BubbleMenuWrapper.svelte";
  import LinkEditBlock from "./LinkEditBlock.svelte";
  import LinkPopoverBlock from "./LinkPopoverBlock.svelte";

  interface Props {
    editor: Editor;
  }

  const { editor }: Props = $props();

  interface LinkAttributes {
    href: string;
    target: string;
  }
  const linkAttributes = $state<LinkAttributes>({ href: "", target: "" });
  let selectedText = $state("");
  let showEdit = $state(false);
  const recalculateLinkAttributes = () => {
    if (!editor) return;

    const { from, to } = editor.state.selection;
    const { href, target } = editor.getAttributes("link");
    const text = editor?.state.doc.textBetween(from, to, " ");

    linkAttributes.href = href;
    linkAttributes.target = target;
    selectedText = text;
  };
  const shouldShow = ({ editor, from, to }: { editor: Editor; from: number; to: number }) => {
    if (from === to) {
      return false;
    }
    const { href } = editor.getAttributes("link");

    if (!editor.isActive("link") || !editor.isEditable) {
      return false;
    }

    if (href) {
      recalculateLinkAttributes();
      return true;
    }
    return false;
  };
  const editorChangeHandler = () => {
    recalculateLinkAttributes();
  };

  $effect(() => {
    if (!editor) return;

    editor.on("selectionUpdate", editorChangeHandler);
    editor.on("transaction", editorChangeHandler);
    editor.on("update", editorChangeHandler);

    return () => {
      editor.off("selectionUpdate", editorChangeHandler);
      editor.off("transaction", editorChangeHandler);
      editor.off("update", editorChangeHandler);
    };
  });

  const onSetLink = (url: string, text?: string) => {
    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .insertContent({
        type: "text",
        text: text || url,
        marks: [
          {
            type: "link",
            attrs: {
              href: url,
              target: "_blank",
            },
          },
        ],
      })
      .setLink({ href: url, target: "_blank" })
      .run();
    showEdit = false;
    recalculateLinkAttributes();
  };

  const onUnsetLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    showEdit = false;
    recalculateLinkAttributes();
  };

  const handleEdit = () => {
    showEdit = true;
  };
</script>

<BubbleMenuWrapper
  {editor}
  {shouldShow}
  pluginKey="linkBubbleMenu"
  tippyOptions={{
    placement: "top",
    onHidden: () => (showEdit = false),
  }}
>
  {#if showEdit}
    <LinkEditBlock
      defaultUrl={linkAttributes.href}
      defaultText={selectedText}
      onSave={onSetLink}
      class="bg-popover text-popover-foreground w-full min-w-80 rounded-md border p-4 shadow-md outline-none"
    />
  {:else}
    <LinkPopoverBlock onClear={onUnsetLink} url={linkAttributes.href} onEdit={handleEdit} />
  {/if}
</BubbleMenuWrapper>
