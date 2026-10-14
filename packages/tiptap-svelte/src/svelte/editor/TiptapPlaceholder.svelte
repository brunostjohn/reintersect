<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";
  import type { ExtensionType } from "./types";
  import { cn } from "@reintersect/ui";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import "#svelte/staticRenderer/tiptap.css";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    type: ExtensionType;
    placeholder: string;
    editorClass?: string;
    class?: string;
    compactProse?: boolean;
    disableDragHandle?: boolean;
    fuckYourPadding?: boolean;
  }

  const {
    type,
    placeholder,
    editorClass,
    class: className,
    compactProse = false,
    disableDragHandle = false,
    fuckYourPadding = false,
    ...rest
  }: Props = $props();
</script>

<div {...rest} class={cn("w-full", className)} data-tiptap-placeholder="">
  <div
    class={cn(
      tiptapContentClass({
        compactProse,
        contentType: type,
        editable: true,
        placeholder: "placeholder-first",
        readOnly: false,
      }),
      "w-full border-none focus:ring-0",
      { "pl-4": !(disableDragHandle || fuckYourPadding) },
    )}
  >
    <div class={cn("tiptap ProseMirror cursor-text", editorClass)} translate="no">
      <p class="is-empty is-editor-empty" data-placeholder={placeholder}>
        <br class="ProseMirror-trailingBreak">
      </p>
    </div>
  </div>
</div>
