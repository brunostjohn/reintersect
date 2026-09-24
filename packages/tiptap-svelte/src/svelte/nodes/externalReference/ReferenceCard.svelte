<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import { useExternalReferenceAdapter } from "./adapter";
  import Preview from "./Preview.svelte";
  import { useConnectorReference } from "./useConnectorReference.svelte.ts";

  interface Props {
    attrs: ExternalReferenceAttrs;
    open?: boolean;
  }

  const { attrs, open = true }: Props = $props();

  const adapter = useExternalReferenceAdapter();
  const reference = useConnectorReference(() => attrs, { preview: () => open });
</script>

<Preview {reference} {adapter} fallbackTitle={attrs.title ?? attrs.identifier} />
