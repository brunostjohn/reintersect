<script lang="ts">
  import type { AgentBlockKind } from "@reintersect/tiptap/isomorphic";
  import type { Snippet } from "svelte";
  import { AGENT_BLOCK_BARE_FRAME_CLASS, AGENT_BLOCK_FRAME_CLASS } from "./visual.ts";

  interface Props {
    kind: AgentBlockKind;
    id: string;
    bordered?: boolean;
    children: Snippet;
  }

  const { kind, id, bordered = true, children }: Props = $props();
</script>

<div
  class={bordered ? AGENT_BLOCK_FRAME_CLASS : AGENT_BLOCK_BARE_FRAME_CLASS}
  data-type="agentBlock"
  data-kind={kind}
  data-id={id}
  data-rei-copy-ignore
  data-anchor-skip
>
  {@render children()}
</div>
