<script lang="ts">
  import type { useReferenceHost } from "@reintersect/tiptap-svelte";
  import { providePostReferenceHost } from "./postReferenceHost.svelte";
  import ReferenceHostProbe from "./ReferenceHostProbe.test.svelte";

  interface Props {
    postId: string;
    onHost: (label: string, host: ReturnType<typeof useReferenceHost>) => void;
  }

  const { postId, onHost }: Props = $props();

  providePostReferenceHost(() => postId);
</script>

<ReferenceHostProbe label="post" {onHost} />

<ReferenceHostProbe label="reply" commentId="comment-1" {onHost}>
  <ReferenceHostProbe label="subreply" commentId="comment-2" {onHost} />
</ReferenceHostProbe>
