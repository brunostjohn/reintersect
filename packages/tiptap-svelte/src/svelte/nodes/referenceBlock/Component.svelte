<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import type { ReferenceBlockAction } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import { referenceTargetOfAttrs } from "#svelte/nodes/externalReference/targets.ts";
  import ReferenceBlock from "./ReferenceBlock.svelte";

  const { node, selected, editor, getPos }: NodeViewProps = $props();

  const adapter = useExternalReferenceAdapter();
  const attrs = $derived(node.attrs as ExternalReferenceAttrs);

  const showAs = (to: "chip" | "link") => {
    const pos = getPos();
    if (pos === undefined) return;
    if (!editor.commands.setReferenceDisplay({ pos, display: to })) return;

    adapter?.onReferenceDisplayChanged?.({
      provider: attrs.provider,
      from: "block",
      to,
      url: attrs.url,
    });
  };

  const remove = () => {
    const pos = getPos();
    if (pos !== undefined) editor.commands.removeReference({ pos });
  };

  const refresh = () => {
    const target = referenceTargetOfAttrs(attrs);
    if (target) void adapter?.requestRefresh?.(target);
  };

  const copyLink = () =>
    copyTextToClipboard(attrs.url).then(
      () => toast.success(m.common_status_link_copied()),
      () => toast.error(m.editor_references_link_copy_failed()),
    );

  const onAction = (action: ReferenceBlockAction) => {
    if (action === "chip" || action === "link") showAs(action);
    else if (action === "remove") remove();
    else if (action === "refresh") refresh();
    else void copyLink();
  };
</script>

<NodeViewWrapper class="block-node" data-drag-handle>
  <ReferenceBlock {attrs} editable={editor.isEditable} {selected} {onAction} />
</NodeViewWrapper>
