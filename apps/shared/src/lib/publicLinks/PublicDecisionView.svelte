<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ViewerDecision from "@reintersect/connect-svelte/components/ViewerDecision";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    link: Extract<PublicLinkWire, { kind: "decision" }>;
  }

  const { link }: Props = $props();
</script>

<ViewerDecision decision={link.payload.decision} variant="page">
  {#snippet subtitle()}
    {m.public_links_viewer_decision_from({ title: link.payload.post.title })}
  {/snippet}
</ViewerDecision>
