<script lang="ts">
  import type { MarkViewProps } from "@tiptap/core";
  import { decodeProvenanceAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import MarkViewContent from "#lib/svelte/MarkViewContent.svelte";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import { ProvenanceMark } from "#svelte/marks/provenance/index.ts";

  const { editor, mark }: MarkViewProps = $props();

  const editable = editorDerived({
    editor: () => editor,
    selector: (current) => current.isEditable,
  });

  const sources = $derived(
    Either.match(decodeProvenanceAttrs(mark.attrs), {
      onLeft: () => null,
      onRight: (attrs) => attrs.sources,
    }),
  );
</script>

<ProvenanceMark {sources} editable={editable.current}><MarkViewContent /></ProvenanceMark>
