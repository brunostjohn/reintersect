<script lang="ts">
  import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { cn } from "@reintersect/ui/utils";
  import {
    REFERENCE_BLOCK_FRAME_CLASS,
    REFERENCE_BLOCK_SELECTED_CLASS,
  } from "#svelte/nodes/externalReference/visual.ts";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    attrs: ExternalReferenceAttrs;
    selected?: boolean;
    bare?: boolean;
    class?: string;
    children: Snippet;
  }

  const {
    attrs,
    selected = false,
    bare = false,
    class: className,
    children,
    ...rest
  }: Props = $props();
</script>

<div
  {...rest}
  class={cn(
    bare ? "notiptap my-3 block min-w-0" : REFERENCE_BLOCK_FRAME_CLASS,
    selected && REFERENCE_BLOCK_SELECTED_CLASS,
    className,
  )}
  data-type="referenceBlock"
  data-provider={attrs.provider}
  data-identifier={attrs.identifier}
  data-url={attrs.url}
  data-title={attrs.title ?? undefined}
>
  {@render children()}
</div>
