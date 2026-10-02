<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import AgentDiffBlock from "./AgentDiffBlock.svelte";

  interface DiffChange {
    path: string;
    patch: string;
    additions?: number;
    lineNumbers?: boolean;
  }

  interface Props {
    change: DiffChange;
  }

  const { change }: Props = $props();
</script>

<Tooltip.Provider>
  <AgentDiffBlock
    patch={change.patch}
    path={change.path}
    additions={change.additions}
    lineNumbers={change.lineNumbers}
  />
</Tooltip.Provider>
