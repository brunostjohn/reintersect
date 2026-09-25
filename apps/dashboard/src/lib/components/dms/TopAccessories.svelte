<script lang="ts">
  import type { TiptapController } from "@reintersect/tiptap-svelte";
  import type { Editor } from "@tiptap/core";
  import Bold from "@lucide/svelte/icons/bold";
  import Code from "@lucide/svelte/icons/code";
  import CodeSquare from "@lucide/svelte/icons/code-square";
  import Italic from "@lucide/svelte/icons/italic";
  import List from "@lucide/svelte/icons/list";
  import ListOrdered from "@lucide/svelte/icons/list-ordered";
  import Strikethrough from "@lucide/svelte/icons/strikethrough";
  import { m } from "@reintersect/copy/messages";
  import { Separator } from "@reintersect/ui";
  import Link from "$lib/components/dms/Link.svelte";
  import StyleToggle from "$lib/components/dms/StyleToggle.svelte";

  interface Props {
    tiptap: TiptapController;
  }

  const { tiptap }: Props = $props();
</script>

<div class="w-full overflow-hidden rounded-t-xl">
  <div
    class="flex w-full min-w-0 flex-row gap-1 overflow-x-auto py-0.5 [scrollbar-width:none] sm:gap-2 [&>*]:shrink-0 [&::-webkit-scrollbar]:hidden"
  >
    <StyleToggle
      icon={Bold}
      key="B"
      {tiptap}
      getActive={(editor) => editor?.isActive("bold")}
      onEnable={({ editor }) => {
        editor.chain().focus().setBold().run();
      }}
      onDisable={({ editor }: { editor: Editor }) => {
        editor.chain().focus().unsetBold().run();
      }}
    >
      {m.editor_bubble_bold()}
    </StyleToggle>
    <StyleToggle
      icon={Italic}
      key="I"
      {tiptap}
      getActive={(editor) => editor?.isActive("italic")}
      onEnable={({ editor }) => {
        editor.chain().focus().setItalic().run();
      }}
      onDisable={({ editor }: { editor: Editor }) => {
        editor.chain().focus().unsetItalic().run();
      }}
    >
      {m.editor_bubble_italic()}
    </StyleToggle>
    <StyleToggle
      icon={Strikethrough}
      key="X"
      shift
      {tiptap}
      getActive={(editor) => editor?.isActive("strike")}
      onEnable={({ editor }) => {
        editor.chain().focus().setStrike().run();
      }}
      onDisable={({ editor }: { editor: Editor }) => {
        editor.chain().focus().unsetStrike().run();
      }}
    >
      {m.dms_format_strikethrough()}
    </StyleToggle>
    <Link {tiptap} />
    <Separator orientation="vertical" class="my-2 shrink-0" />
    <StyleToggle
      icon={List}
      key="8"
      shift
      {tiptap}
      getActive={(editor) => editor?.isActive("bulletList")}
      onToggle={({ editor }) => {
        editor.chain().focus().toggleBulletList().run();
      }}
      >{m.editor_slash_list_title()}</StyleToggle
    >
    <StyleToggle
      icon={ListOrdered}
      command
      shift
      key="7"
      {tiptap}
      getActive={(editor) => editor?.isActive("orderedList")}
      onToggle={({ editor }) => {
        editor.chain().focus().toggleOrderedList().run();
      }}
    >
      {m.editor_slash_numbered_list_title()}
    </StyleToggle>
    <StyleToggle
      icon={Code}
      command
      shift
      key="C"
      {tiptap}
      getActive={(editor) => editor?.isActive("code")}
      onEnable={({ editor }) => {
        editor.chain().focus().setCode().run();
      }}
      onDisable={({ editor }: { editor: Editor }) => {
        editor.chain().focus().unsetCode().run();
      }}
    >
      {m.dms_format_code()}
    </StyleToggle>
    <StyleToggle
      icon={CodeSquare}
      command
      option
      shift
      key="C"
      {tiptap}
      getActive={(editor) => editor?.isActive("codeBlock")}
      onToggle={({ editor }) => {
        editor.chain().focus().toggleCodeBlock().run();
      }}
    >
      {m.editor_slash_code_block_title()}
    </StyleToggle>
  </div>
</div>
