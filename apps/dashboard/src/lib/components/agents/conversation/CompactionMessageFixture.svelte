<script lang="ts">
  import type { AgentUIMessage } from "@reintersect/background-jobs/ai";

  interface Props {
    message: AgentUIMessage;
  }

  const { message }: Props = $props();
</script>

<p data-testid={message.id}>{message.role}</p>
