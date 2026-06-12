<script lang="ts">
  import type { NodeViewProps } from "@tiptap/core";
  import NodeViewWrapper from "@/lib/svelte/NodeViewWrapper.svelte";
  import CodeBlockShell from "./CodeBlockShell.svelte";

  const { editor, node, getPos, updateAttributes }: NodeViewProps = $props();

  const normalizeLanguage = (value: unknown) =>
    typeof value === "string" && value.length > 0 ? value : null;

  const language = $derived(normalizeLanguage(node.attrs.language));
  const lineCount = $derived(node.textContent.split("\n").length);

  const codeClass = $derived(language ? `language-${language}` : null);

  let selectionInside = $state(false);

  $effect(() => {
    const updateSelectionInside = () => {
      const pos = getPos();
      if (typeof pos !== "number") {
        selectionInside = false;
        return;
      }
      const { from, to } = editor.state.selection;
      const contentStart = pos + 1;
      const contentEnd = pos + node.nodeSize - 1;
      selectionInside = editor.isFocused && from >= contentStart && to <= contentEnd;
    };

    updateSelectionInside();
    editor.on("selectionUpdate", updateSelectionInside);
    editor.on("focus", updateSelectionInside);
    editor.on("blur", updateSelectionInside);

    return () => {
      editor.off("selectionUpdate", updateSelectionInside);
      editor.off("focus", updateSelectionInside);
      editor.off("blur", updateSelectionInside);
    };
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
    forceExpand={selectionInside}
  >
    <!-- This formatting is load-bearing for codeblock layout. -->
    <pre spellcheck="false"><code data-node-view-content class={codeClass}></code></pre>
  </CodeBlockShell>
</NodeViewWrapper>
