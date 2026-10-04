<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import CodeBlockShell from "./CodeBlockShell.svelte";

  const { editor, node, getPos, updateAttributes }: NodeViewProps = $props();

  const normalizeLanguage = (value: unknown) =>
    typeof value === "string" && value.length > 0 ? value : null;

  const language = $derived(normalizeLanguage(node.attrs.language));
  const lineCount = $derived(node.textContent.split("\n").length);

  const codeClass = $derived(language ? `language-${language}` : null);

  const selectionInside = editorDerived({
    editor: () => editor,
    selector: (currentEditor) => {
      const pos = getPos();
      if (typeof pos !== "number") return false;

      const { from, to } = currentEditor.state.selection;
      return currentEditor.isFocused && from >= pos + 1 && to <= pos + node.nodeSize - 1;
    },
  });

  const onLanguageChange = (newLanguage: string | null) => {
    updateAttributes({ language: newLanguage });
  };
</script>

<NodeViewWrapper>
  <CodeBlockShell
    {language}
    {lineCount}
    copyText={() => node.textContent}
    onLanguageChange={editor.isEditable ? onLanguageChange : undefined}
    forceExpand={selectionInside.current}
  >
    <!-- This formatting is load-bearing for codeblock layout. -->
    <pre spellcheck="false"><code data-node-view-content class={codeClass}></code></pre>
  </CodeBlockShell>
</NodeViewWrapper>
