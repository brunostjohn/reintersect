<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

  interface Props {
    message: AgentUIMessage;
    continuesBelow?: boolean;
  }

  const { message, continuesBelow = false }: Props = $props();
</script>

<p data-testid={message.id} data-continues-below={continuesBelow}>{message.role}</p>
