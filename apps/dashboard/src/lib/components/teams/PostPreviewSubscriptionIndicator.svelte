<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
  import { Bell } from "@reintersect/ui/icons";
  import { usePostSubscription } from "$lib/hooks";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const subscription = usePostSubscription(() => ({ postId }));
</script>

{#if subscription.isSubscribed}
  <Tooltip.Root delayDuration={300}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <span {...props}>
          <Bell class="size-4 text-muted-foreground" />
        </span>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal to={document.body}>
      <Tooltip.Content>
        <p>You'll be notified when there's a new reply here</p>
      </Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/if}
