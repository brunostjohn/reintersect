<script lang="ts" module>
  export interface TiptapProps {
    class?: string;
    className?: string;
    autofocus?: boolean;
    editable?: boolean;
    placeholder?: string;
    smallerHeadings?: boolean;
    json?: JSONContent | null;
    onFocusChange?: (focus: boolean) => void;
    onContentChange?: (content: JSONContent) => void;
    disableDragHandle?: boolean;
    ignoreCmdEnter?: boolean;
    ignoreEnter?: boolean;
    disableDefaultExtensions?: boolean;
    fuckYourPadding?: boolean;
    placeholderOnlyFirstLine?: boolean;
    shiftEnterIsNewLine?: boolean;
    disableBubbleMenu?: boolean;
    disableLinkBubbleMenu?: boolean;
    type: ExtensionType;
    saveKey?: string;
  }
</script>

<script lang="ts">
  import { getAllContexts, tick, untrack } from "svelte";
  import { Editor, type JSONContent } from "@tiptap/core";
  import { cn } from "$lib/components/ui";
  import BubbleMenuExt from "@tiptap/extension-bubble-menu";
  import BubbleMenu from "./BubbleMenu.svelte";
  import LinkBubbleMenu from "./LinkBubbleMenu.svelte";
  import { getExtensions, type ExtensionType } from "./extensions";
  import { appendIf, isEmptyContent, trimJsonContent } from "./utils";
  import { splitter } from "./stateOriginSplitter.svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { PersistedState, watch } from "runed";

  let {
    class: className,
    autofocus = false,
    editable = true,
    smallerHeadings = true,
    disableDragHandle = false,
    placeholder = "Start typing or press '/' for commands...",
    json = $bindable<JSONContent | null>(null),
    onFocusChange = () => {},
    onContentChange = () => {},
    ignoreCmdEnter = false,
    disableDefaultExtensions = false,
    fuckYourPadding = false,
    placeholderOnlyFirstLine = false,
    ignoreEnter = false,
    shiftEnterIsNewLine = false,
    disableBubbleMenu = false,
    type,
    disableLinkBubbleMenu = false,
    saveKey,
    ...rest
  }: TiptapProps & HTMLAttributes<HTMLDivElement> = $props();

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

  watch([() => saveKey, () => editor], ([saveKey, editor]) => {
    if (!saveKey) {
      persistedContent = null;
      return;
    }
    persistedContent = new PersistedState(`drafts::${saveKey}`, null);
    editor?.commands.setContent(persistedContent.current);
  });

  let editorContainer: HTMLDivElement | null = $state(null);
  let bubbleMenuContainer: HTMLDivElement | null = $state(null);

  export const focusEditor = () => {
    editor?.commands.focus();
  };
  export const blurEditor = () => editor?.commands.blur();
  export const getContent = () => editor?.getJSON();
  export const getTrimmedContent = () => trimJsonContent(editor!.getJSON());
  export const isContentEmpty = () => isEmptyContent(editor!.getJSON());
  export const setContent = (content: JSONContent) => editor?.commands.setContent(content);
  export const clearContent = () => editor?.commands.setContent("", true);
  export const get = () => editor;
  export const isActive = (name: string) => editor?.isActive(name);
  export const isEmpty = () => editor?.isEmpty;
  export const getEditorId = () => editorId;
  export const scollIntoView = () => editorContainer?.scrollIntoView({ behavior: "smooth" });

  const contexts = getAllContexts();

  $effect(() => {
    tick().then(() => {
      untrack(() => {
        if (!editorContainer) return;

        editor = new Editor({
          element: editorContainer,
          extensions: [
            ...getExtensions(type, contexts, {
              bubbleMenuContainer: bubbleMenuContainer!,
              editable,
              disableDragHandle,
              placeholder,
              ignoreCmdEnter,
              disableDefaultExtensions,
              ignoreEnter,
              shiftEnterIsNewLine,
              editorId,
              saveKey,
            }),
            ...appendIf(
              !disableBubbleMenu &&
                !!bubbleMenuContainer &&
                (type === "posts" || type === "comments"),
              BubbleMenuExt.configure({
                element: bubbleMenuContainer!,
                options: {
                  strategy: "fixed",
                },
              })
            ),
          ],
          autofocus,
          editable,
          onTransaction: () => {
            editor = editor;
          },
          onUpdate: ({ editor }) => {
            editor = editor;
            editorSetContent(editor.getJSON());
            onContentChange(getContent()!);
            if (persistedContent) {
              persistedContent.current = editor.getJSON();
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
    });

    return () => {
      untrack(() => editor?.destroy());
    };
  });
</script>

<div {...rest} class="w-full {className}">
  {#if !disableDefaultExtensions && editable && (type === "posts" || type === "comments") && !disableBubbleMenu}
    <div tabindex="-1" bind:this={bubbleMenuContainer}>
      <BubbleMenu {editor} />
    </div>
  {/if}

  {#if editable && editor && !disableLinkBubbleMenu}
    <LinkBubbleMenu {editor} />
  {/if}

  <div
    bind:this={editorContainer}
    class={cn("tiptapEditor w-full border-none focus:ring-0", {
      "pl-4": editable && !disableDragHandle && !fuckYourPadding,
    })}
    class:placeholder-all={!placeholderOnlyFirstLine}
    class:placeholder-first={placeholderOnlyFirstLine}
    class:smallerHeadings
    class:read-only={!editable}
    class:editable
  ></div>
</div>
