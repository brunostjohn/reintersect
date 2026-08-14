<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { useScrollHover } from "./scrollHover.svelte";

  const scrollHover = useScrollHover();
  let hovering = $state(false);
  const _attachment: Attachment = (node) => {
    hovering = scrollHover?.containsPointer(node) ?? false;
  };
</script>

<div data-testid="hover-target" {@attach _attachment}>
  {hovering ? "hovering" : "idle"}
</div>
