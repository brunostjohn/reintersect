<script lang="ts">
  import { Button, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    icon: any;
    tooltip: string;
    onClick?: () => void;
    reversePropsOrder?: boolean;
  }

  const { icon: Icon, tooltip, onClick, reversePropsOrder, ...props }: Props = $props();
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props: tooltipProps })}
      <Button
        {...mergeProps(
          reversePropsOrder ? props : tooltipProps,
          reversePropsOrder ? tooltipProps : props,
          {
            onclick: onClick,
          }
        )}
        variant="ghost"
        size="sm"
        class="h-6 w-6 p-1 text-muted-foreground hover:text-primary"
      >
        <Icon class="!h-4 !w-4" />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    {tooltip}
  </Tooltip.Content>
</Tooltip.Root>
