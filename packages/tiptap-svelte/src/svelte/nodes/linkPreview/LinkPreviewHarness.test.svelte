<script lang="ts">
  import { useLinkPreview } from "./useLinkPreview.svelte.ts";

  const controller = useLinkPreview({ appOrigins: () => [] });
</script>

<div
  data-testid="root"
  data-open={controller.hover.open}
  data-intent={controller.intentActive}
  data-url={controller.attrs?.url}
  {@attach controller.attach}
>
  <p>
    <a
      data-testid="internal"
      href="https://app.reintersect.com/circles/engineering/conversation/post-1"
      >Conversation</a
    >
    <a data-testid="plain" href="https://example.com/ready"
      ><strong data-testid="inner">Ready</strong></a
    >
    <a data-testid="other" href="https://example.com/other">Other</a>
    <a data-testid="mailto" href="mailto:someone@example.com">Mail</a>
    <a data-testid="notiptap" class="notiptap" href="https://example.com/notiptap">Skip</a>
  </p>
  <span data-type="externalReference">
    <a data-testid="chip" href="https://example.com/chip">Chip</a>
  </span>
  <div data-type="referenceBlock">
    <a data-testid="block" href="https://example.com/block">Block</a>
  </div>
  <a data-testid="mention" data-type="mention" href="https://example.com/mention">Mention</a>
  <span data-agent-citation>
    <a data-testid="citation" href="https://example.com/citation">Citation</a>
  </span>
</div>
