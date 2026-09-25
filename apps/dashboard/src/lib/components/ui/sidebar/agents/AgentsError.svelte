<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";
  import { testIdProps } from "$lib/utils";

  interface Props {
    onRetry: () => void;
  }

  const { onRetry }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

<div
  class="mx-2 flex flex-col items-center justify-center gap-2 rounded-md border p-4 py-4 text-muted-foreground"
  {...testIdProps("agentsQueryError")}
>
  <CircleAlert class="size-6 shrink-0 text-red-500" />
  <p class="text-center text-xs">
    {m.sidebar_agents_load_failed({ nounPlural: agentNoun.lowerPlural })}
  </p>
  <Button class="h-fit w-fit px-4 py-2" variant="secondary" onclick={onRetry}
    >{m.common_actions_try_again()}</Button
  >
</div>
