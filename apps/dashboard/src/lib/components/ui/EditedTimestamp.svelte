<script lang="ts">
  import { Tooltip } from "@reintersect/ui";

  interface Props {
    editedAt: number;
  }

  const { editedAt }: Props = $props();
</script>

<Tooltip.Provider>
  <Tooltip.Root delayDuration={500}>
    <Tooltip.Trigger>
      {#snippet child({ props: triggerProps })}
        <span class="text-xs text-muted-foreground" {...triggerProps}>(edited)</span>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>
      Edited at
      {new Date(editedAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
    </Tooltip.Content>
  </Tooltip.Root>
</Tooltip.Provider>
