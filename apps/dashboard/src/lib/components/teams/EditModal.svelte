<script lang="ts">
  import { Button, Tooltip, mergeProps, Dialog } from "@reintersect/ui";
  import { Pencil } from "@reintersect/ui/icons";
  import EditModalContents from "./EditModalContents.svelte";

  interface Props {
    name: string;
    slug: string;
  }

  const { name, slug }: Props = $props();
</script>

<Dialog.Root>
  <Dialog.Trigger>
    {#snippet child({ props: dialogProps })}
      <Tooltip.Root delayDuration={700}>
        <Tooltip.Trigger>
          {#snippet child({ props: tooltipProps })}
            <Button {...mergeProps(tooltipProps, dialogProps)} variant="outline">
              <Pencil />
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>
          <p>{name} Settings</p>
        </Tooltip.Content>
      </Tooltip.Root>
    {/snippet}
  </Dialog.Trigger>
  <Dialog.Content
    class="overflow-hidden p-0 md:max-h-[500px] md:max-w-[700px] lg:max-h-[700px] lg:max-w-[900px] xl:max-w-[1100px] 2xl:max-w-[1300px]"
    trapFocus={false}
  >
    <Dialog.Title class="sr-only">{name} Settings</Dialog.Title>
    <Dialog.Description class="sr-only">Customize {name}'s settings here.</Dialog.Description>
    <EditModalContents {name} {slug} />
  </Dialog.Content>
</Dialog.Root>
