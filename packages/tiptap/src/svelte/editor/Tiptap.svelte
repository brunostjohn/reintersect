<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { HTMLAttributes } from "svelte/elements";
  import type { TiptapProps } from "./types";
  import { cn } from "@reintersect/ui";
  import { Editor } from "@tiptap/core";
  import BubbleMenuExt from "@tiptap/extension-bubble-menu";
  import { PersistedState, watch } from "runed";
  import { getAllContexts, untrack } from "svelte";
  import { isEmptyContent, trimJsonContent } from "@/isomorphic";
  import BubbleMenu from "@/svelte/editor/ui/bubbleMenu/BubbleMenu.svelte";
  import LinkBubbleMenu from "@/svelte/editor/ui/linkMenu/LinkBubbleMenu.svelte";
  import { getSvelteExtensions } from "./extensions";
  import { splitter } from "./stateOriginSplitter.svelte";

  let {
    class: className,
    autofocus = false,
    editable = true,
    smallerHeadings = false,
    disableDragHandle = false,
    placeholder = "Start typing or press '/' for commands...",
    json = $bindable<JSONContent | null>(null),
    onFocusChange = () => {},
    onContentChange = () => {},
    onEscapeStart,
    onEscapeEnd,
    ignoreCmdEnter = false,
    ignoreEnter = false,
    disableDefaultExtensions = false,
    shiftEnterIsNewLine = false,
    fuckYourPadding = false,
    disableBubbleMenu = false,
    type,
    disableLinkBubbleMenu = false,
    saveKey,
    ...rest
  }: TiptapProps & Omit<HTMLAttributes<HTMLDivElement>, "autofocus"> = $props();

  let editor: Editor | null = $state.raw(null);

  const { set: editorSetContent } = splitter({
    originalGetter: () => json,
    originalSetter: (newValue) => (json = newValue),
    onchange: (newValue) => {
      if (!newValue) return;

      editor?.commands.setContent(newValue);
      onContentChange(newValue);
    },
  });

  const editorId = $props.id();
  let persistedContent = $state<PersistedState<JSONContent | null> | null>(null);

  watch([() => saveKey, () => editor], ([currentSaveKey, currentEditor]) => {
    if (!currentSaveKey) {
      persistedContent = null;
      return;
    }
    persistedContent = new PersistedState(`drafts::${currentSaveKey}`, null);
    currentEditor?.commands.setContent(persistedContent.current);
  });

  let editorContainer: HTMLDivElement | null = $state(null);
  let bubbleMenuContainer: HTMLDivElement | null = $state(null);

  export const focusEditor = (pos: "start" | "end" | undefined = undefined) => {
    editor?.commands.focus(pos);
  };
  export const blurEditor = () => editor?.commands.blur();
  export const getContent = () => editor?.getJSON();
  export const getTrimmedContent = () => {
    const content = editor?.getJSON();
    return content ? trimJsonContent(content) : undefined;
  };
  export const isContentEmpty = () => isEmptyContent(editor?.getJSON());
  export const setContent = (content: JSONContent) => editor?.commands.setContent(content);
  export const clearContent = () => editor?.commands.setContent("");
  export const get = () => editor;
  export const isActive = (name: string) => editor?.isActive(name);
  export const isEmpty = () => editor?.isEmpty;
  export const getEditorId = () => editorId;
  export const scollIntoView = () => editorContainer?.scrollIntoView({ behavior: "smooth" });

  const contexts = getAllContexts();

  $effect(() => {
    untrack(() => {
      if (!editorContainer) return;

      const bubbleMenuExtensions =
        !(disableDefaultExtensions || disableBubbleMenu) &&
        bubbleMenuContainer &&
        (type === "posts" || type === "comments")
          ? [
              BubbleMenuExt.configure({
                element: bubbleMenuContainer,
                options: {
                  strategy: "fixed",
                },
              }),
            ]
          : [];

      editor = new Editor({
        element: editorContainer,
        extensions: [
          ...getSvelteExtensions({
            type,
            contexts,
            config: {
              editable,
              placeholder,
              editorId,
              onEscapeStart,
              onEscapeEnd,
              disableDefaultExtensions,
              ignoreCmdEnter,
              ignoreEnter,
              shiftEnterIsNewLine,
            },
          }),
          ...bubbleMenuExtensions,
        ],
        autofocus,
        editable,
        onTransaction: ({ transaction }) => {
          if (transaction.getMeta("blur")) return;
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
          editor = editor;
        },
        onUpdate: ({ editor: updatedEditor }) => {
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
          editor = editor;
          const content = updatedEditor.getJSON();
          editorSetContent(content);
          onContentChange(content);
          if (persistedContent) {
            persistedContent.current = content;
          }
        },
        onFocus: () => {
          onFocusChange(true);
        },
        onBlur: () => {
          onFocusChange(false);
        },
      });

      if (json) {
        editor?.commands.setContent(json);
      } else if (persistedContent) {
        editor?.commands.setContent(persistedContent.current);
      }
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });
</script>

<div {...rest} class="w-full {className}">
  {#if !(disableDefaultExtensions || disableBubbleMenu) && editable && (type === "posts" || type === "comments")}
    <div tabindex="-1" bind:this={bubbleMenuContainer}><BubbleMenu {editor} /></div>
  {/if}

  {#if editable && editor && !disableLinkBubbleMenu}
    <LinkBubbleMenu {editor} />
  {/if}

  <div
    bind:this={editorContainer}
    class={cn("tiptapEditor placeholder-first w-full border-none focus:ring-0", {
      "pl-4": editable && !disableDragHandle && !fuckYourPadding,
    })}
    class:smallerHeadings
    class:read-only={!editable}
    class:editable
  ></div>
</div>
