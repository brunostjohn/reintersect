<script lang="ts">
  import type { ReferenceAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
  import { m } from "@reintersect/copy/messages";
  import { parseReferenceUrl, webReferenceDisplayUrl } from "@reintersect/tiptap/isomorphic";
  import { useExternalReferenceAdapter } from "#svelte/nodes/externalReference/adapter.ts";
  import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
  import ReferenceBlockRequest from "./ReferenceBlockRequest.svelte";

  interface Props {
    attrs: Pick<ReferenceAttrs, "url" | "display">;
  }

  const { attrs }: Props = $props();

  const adapter = useExternalReferenceAdapter();

  const reference = $derived(
    parseReferenceUrl(attrs.url, {
      appOrigins: adapter?.appOrigins ?? [],
      shareOrigins: adapter?.shareOrigins,
    }),
  );
</script>

{#if reference !== undefined && attrs.display === "block"}
  <ReferenceBlockRequest {reference} />
{:else if reference !== undefined && attrs.display === "chip"}
  <span class="notiptap inline-flex max-w-full" data-type="uiReference" data-display="chip">
    <ExternalReferenceNode {...reference} />
  </span>
{:else}
  <span class="notiptap inline max-w-full break-all" data-type="uiReference" data-display="link"
    ><a href={attrs.url} target="_blank" rel="noopener noreferrer"
      >{webReferenceDisplayUrl(attrs.url)}
      <span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span></a
    ></span
  >
{/if}
