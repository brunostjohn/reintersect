<script lang="ts">
  import Link from "@lucide/svelte/icons/link";
  import { m } from "@reintersect/copy/messages";
  import { LinkEditBlock, type TiptapController } from "@reintersect/tiptap-svelte";
  import { mergeProps, Popover, Toggle, Tooltip } from "@reintersect/ui";
  import { getMarkRange } from "@tiptap/core";
  import { TextSelection } from "@tiptap/pm/state";

  interface LinkProps {
    tiptap: TiptapController;
  }

  const { tiptap }: LinkProps = $props();

  let popoverOpen = $state(false);

  // svelte-ignore state_referenced_locally -- the controller's identity is fixed for the
  // consumer's lifetime; derived() must subscribe during init
  const linkState = tiptap.derived((editor) => {
    const { from, to } = editor.state.selection;
    const { href } = editor.getAttributes("link");

    return {
      active: Boolean(href && editor.isEditable && editor.isActive("link")),
      href: typeof href === "string" ? href : "",
      text: editor.state.doc.textBetween(from, to, " "),
    };
  });

  const isActive = $derived(linkState.current.active || popoverOpen);

  const handleSave = (href: string, text?: string) => {
    tiptap.editor
      .chain()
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

    const { editor } = tiptap;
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
          <p>{m.dms_format_link()}</p>
        </Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content>
    <LinkEditBlock
      defaultUrl={linkState.current.href}
      defaultText={linkState.current.text}
      onSave={handleSave}
    />
  </Popover.Content>
</Popover.Root>
