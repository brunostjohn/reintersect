<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Tooltip } from "@reintersect/ui";

  interface Props {
    editedAt: number;
    live?: boolean;
  }

  const { editedAt, live = true }: Props = $props();
</script>

{#snippet label(triggerProps: Record<string, unknown>)}
  <span class="text-xs text-muted-foreground" {...triggerProps}
    >{m.sidebar_chrome_edited_label()}</span
  >
{/snippet}

{#if live}
  <Tooltip.Root delayDuration={500}>
    <Tooltip.Trigger>
      {#snippet child({ props: triggerProps })}
        {@render label(triggerProps)}
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>
      {m.sidebar_chrome_edited_at()}
      {new Date(editedAt).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" })}
    </Tooltip.Content>
  </Tooltip.Root>
{:else}
  {@render label({})}
{/if}
