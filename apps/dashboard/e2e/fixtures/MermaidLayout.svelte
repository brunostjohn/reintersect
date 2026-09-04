<script lang="ts">
  import { Streamdown } from "svelte-streamdown";
  import Mermaid from "svelte-streamdown/mermaid";

  const content = "```mermaid\nflowchart LR\n  start[Start] --> finish[Finish]\n```";
</script>

<div data-testid="mermaid-fixture">
  <Streamdown
    {content}
    baseTheme="shadcn"
    components={{ mermaid: Mermaid }}
    controls={{ mermaid: true }}
    animation={{ enabled: false }}
  />
</div>
