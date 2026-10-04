<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { NodeViewProps } from "@tiptap/core";
  import type { ReferenceEditAction } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { copyTextToClipboard } from "@reintersect/ui/clipboard";
  import { cn } from "@reintersect/ui/utils";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import NodeViewWrapper from "#lib/svelte/NodeViewWrapper.svelte";
  import { useExternalReferenceAdapter } from "./adapter";
  import ExternalReferenceNode from "./ExternalReferenceNode.svelte";

  const { node, selected, editor, getPos }: NodeViewProps = $props();

  const adapter = useExternalReferenceAdapter();
  const attrs = $derived(node.attrs as ExternalReferenceAttrs);

  const showAs = (to: "block" | "link") => {
    const pos = getPos();
    if (pos === undefined) return;
    if (!editor.commands.setReferenceDisplay({ pos, display: to })) return;

    adapter?.onReferenceDisplayChanged?.({
      provider: attrs.provider,
      from: "chip",
      to,
      url: attrs.url,
    });
  };

  const remove = () => {
    const pos = getPos();
    if (pos !== undefined) editor.commands.removeReference({ pos });
  };

  const copyLink = () =>
    copyTextToClipboard(attrs.url).then(
      () => toast.success(m.common_status_link_copied()),
      () => toast.error(m.editor_references_link_copy_failed()),
    );

  const onAction = (action: ReferenceEditAction) => {
    if (action === "block" || action === "link") showAs(action);
    else if (action === "remove") remove();
    else void copyLink();
  };
  const switchable = untrack(() => editor.schema.nodes.referenceBlock !== undefined);
</script>

<NodeViewWrapper as="span" class="inline">
  <ExternalReferenceNode
    {...attrs}
    editable={editor.isEditable}
    class={cn("select-none", selected && "ring-2 ring-ring/60")}
    onAction={switchable ? onAction : undefined}
  />
</NodeViewWrapper>
