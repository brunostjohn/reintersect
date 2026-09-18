<script lang="ts">
  import type { ExecuteIntentState } from "./executeIntent.svelte";
  import Bot from "@lucide/svelte/icons/bot";
  import { Button, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { createNonPropagatingHandler, testIdProps } from "$lib/utils";
  import HoldToSkipHint from "./HoldToSkipHint.svelte";

  interface Props {
    intent: ExecuteIntentState;
    variant?: "default" | "floating";
  }

  const { intent, variant = "default" }: Props = $props();

  const handleClick = createNonPropagatingHandler((event: MouseEvent) => {
    void intent.request({ skipDialog: event.altKey });
  });
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <Button
        {...mergeProps(props, { onclick: handleClick })}
        variant="ghost"
        aria-label={intent.label}
        aria-disabled={intent.blockedReason ? "true" : undefined}
        disabled={intent.pending}
        class={cn(
          "aspect-square rounded-full p-0 text-muted-foreground transition-colors hover:text-primary",
          variant === "floating" ? "size-11" : "size-10 md:size-auto md:p-2",
          { "cursor-not-allowed": intent.blockedReason !== undefined }
        )}
        {...testIdProps("executeConversation")}
      >
        <Bot class={variant === "floating" ? "!size-5" : "!size-5 md:!size-4"} />
      </Button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content
    class="max-w-xs whitespace-normal break-words bg-opacity-10 backdrop-blur-md backdrop-saturate-150"
  >
    {#if intent.blockedReason}
      <p>{intent.blockedReason}</p>
    {:else}
      <p>{intent.label}</p>
      <HoldToSkipHint />
    {/if}
  </Tooltip.Content>
</Tooltip.Root>
