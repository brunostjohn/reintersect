<script lang="ts">
  import { Button, Tooltip } from "@reintersect/ui";
  import { Pencil } from "@reintersect/ui/icons";
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="outline">
        <Pencil />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    <p>Circle Settings</p>
  </Tooltip.Content>
</Tooltip.Root>
