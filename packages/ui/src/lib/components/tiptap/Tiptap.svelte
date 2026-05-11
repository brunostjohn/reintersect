<script lang="ts" module>
  export interface TiptapProps {
    class?: string;
    className?: string;
    autofocus?: boolean | "start" | "end" | "all" | number;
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
    shiftEnterIsNewLine?: boolean;
    disableBubbleMenu?: boolean;
    disableLinkBubbleMenu?: boolean;
    type: ExtensionType;
    saveKey?: string;
    onEscapeStart?: () => void;
    onEscapeEnd?: () => void;
  }
</script>

<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import { Editor, type JSONContent } from "@tiptap/core";
  import BubbleMenuExt from "@tiptap/extension-bubble-menu";
  import { PersistedState, watch } from "runed";
  import { getAllContexts, tick, untrack } from "svelte";
  import BubbleMenu from "$lib/components/tiptap/BubbleMenu.svelte";
  import { type ExtensionType, getExtensions } from "$lib/components/tiptap/extensions";
  import LinkBubbleMenu from "$lib/components/tiptap/LinkBubbleMenu.svelte";
  import { splitter } from "$lib/components/tiptap/stateOriginSplitter.svelte";
  import { appendIf, isEmptyContent, trimJsonContent } from "$lib/components/tiptap/utils";
  import { cn } from "$lib/components/ui";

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
    onEscapeStart,
    onEscapeEnd,
    ignoreCmdEnter = false,
    disableDefaultExtensions = false,
    fuckYourPadding = false,
    ignoreEnter = false,
    shiftEnterIsNewLine = false,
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

  export const focusEditor = (pos: "start" | "end" | undefined = undefined) => {
    editor?.commands.focus(pos);
  };
  export const blurEditor = () => editor?.commands.blur();
  export const getContent = () => editor?.getJSON();
  export const getTrimmedContent = () => trimJsonContent(editor!.getJSON());
  export const isContentEmpty = () => isEmptyContent(editor!.getJSON());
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
            onEscapeStart,
            onEscapeEnd,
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
            }),
          ),
        ],
        autofocus,
        editable,
        onTransaction: ({ transaction }) => {
          // Blur-only transactions (no doc/selection changes) can fire during
          // Svelte's template evaluation (tiptap unmounting), so skip the reactivity trigger to
          // avoid state_unsafe_mutation. The onBlur callback handles focus state.
          if (transaction.getMeta("blur")) return;
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
          editor = editor;
        },
        onUpdate: ({ editor }) => {
          // biome-ignore lint/correctness/noSelfAssign: this is tiptap being tiptap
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

    return () => {
      untrack(() => editor?.destroy());
    };
  });
</script>

<div {...rest} class="w-full {className}">
  {#if !disableDefaultExtensions && editable && (type === "posts" || type === "comments") && !disableBubbleMenu}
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
