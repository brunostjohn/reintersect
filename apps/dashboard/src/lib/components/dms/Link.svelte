<script lang="ts">
  import { Toggle, Tooltip, Popover, mergeProps } from "@reintersect/ui";
  import { Link } from "@reintersect/ui/icons";
  import { getMarkRange, type Editor } from "@tiptap/core";
  import { TextSelection } from "@tiptap/pm/state";
  import type { Tiptap } from "../ui";
  import LinkEditBlock from "../ui/tiptap/LinkEditBlock.svelte";

  interface LinkProps {
    editorRef: ReturnType<typeof Tiptap> | null;
  }

  const { editorRef }: LinkProps = $props();

  let linkAttributes = $state<{ href: string; text: string }>({ href: "", text: "" });
  let active = $state(false);
  let popoverOpen = $state(false);
  const getActive = (editor: Editor) => {
    const { from, to } = editor.state.selection;
    const { href } = editor.getAttributes("link");
    const text = editor.state.doc.textBetween(from, to, " ");
    linkAttributes = { href, text };
    return href && editor.isEditable && editor.isActive("link");
  };

  $effect(() => {
    const editor = editorRef?.get();
    if (!editor) return;

    const handleUpdateOrTransaction = () => {
      active = getActive(editor) ?? false;
    };

    editor.on("update", handleUpdateOrTransaction);
    editor.on("transaction", handleUpdateOrTransaction);

    return () => {
      editor.off("update", handleUpdateOrTransaction);
      editor.off("transaction", handleUpdateOrTransaction);
    };
  });

  const isActive = $derived(active || popoverOpen);

  const handleSave = (href: string, text?: string) => {
    editorRef
      ?.get()
      ?.chain()
      .focus()
      .extendMarkRange("link")
      .insertContent({
        type: "text",
        text: text || href,
        marks: [
          {
            type: "link",
            attrs: {
              href,
              target: "_blank",
            },
          },
        ],
      })
      .setLink({ href, target: "_blank" })
      .run();

    popoverOpen = false;
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      return;
    }

    const editor = editorRef?.get();
    if (!editor) return;
    const { schema, doc, tr } = editor.state;
    const pos = editor.state.selection.from;
    const range = getMarkRange(doc.resolve(pos), schema.marks.link);

    if (!range) {
      return;
    }

    const { from, to } = range;
    const start = Math.min(from, to);
    const end = Math.max(from, to);

    if (pos < start || pos > end) {
      return;
    }

    const resStart = doc.resolve(start);
    const resEnd = doc.resolve(end);
    const transaction = tr.setSelection(new TextSelection(resStart, resEnd));
    editor.view.dispatch(transaction);
  };
</script>

<Popover.Root bind:open={popoverOpen} onOpenChange={handleOpenChange}>
  <Popover.Trigger>
    {#snippet child({ props: popoverProps })}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props: _tooltipProps })}
            <Toggle
              pressed={isActive}
              {...mergeProps(popoverProps)}
              class="hover:bg-opacity-50 data-[state=on]:bg-opacity-50"
            >
              <Link class="size-4" />
            </Toggle>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content class="flex flex-col justify-center gap-1 text-center">
          <p>Link</p>
        </Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content>
    <LinkEditBlock
      defaultUrl={linkAttributes.href}
      defaultText={linkAttributes.text}
      onSave={handleSave}
    />
  </Popover.Content>
</Popover.Root>
