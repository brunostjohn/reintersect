<script lang="ts">
  import { useReferenceHost } from "@reintersect/tiptap-svelte";
  import { type Snippet, untrack } from "svelte";
  import { provideReplyReferenceHost } from "./postReferenceHost.svelte";

  interface Props {
    label: string;
    commentId?: string;
    onHost: (label: string, host: ReturnType<typeof useReferenceHost>) => void;
    children?: Snippet;
  }

  const { label, commentId, onHost, children }: Props = $props();

  untrack(() => {
    if (commentId !== undefined) provideReplyReferenceHost(() => commentId);
    onHost(label, useReferenceHost());
  });
</script>

{@render children?.()}
