<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useEmojiColour, type SessionStore } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";

  interface Props {
    session: SessionStore;
    reaction: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number]["reactions"][number];
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reaction, session, onReact, onUnreact }: Props = $props();

  const isReacted = $derived(reaction.users?.some((user) => user.id === session.user?.id));

  const handleClick = () => {
    if (isReacted) {
      onUnreact?.(reaction.emoji);
    } else {
      onReact?.(reaction.emoji);
    }
  };

  const colourStore = useEmojiColour(() => ({ emoji: reaction.emoji }));
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...mergeProps(props, { onclick: createNonPropagatingHandler(handleClick) })}
        class:bg-muted-foreground={colourStore.isLoading}
        class:bg-opacity-20={colourStore.isLoading && !isReacted}
        class:bg-opacity-50={colourStore.isLoading && isReacted}
        style={isReacted ? colourStore.borderStyleReacted : colourStore.borderStyleUnreacted}
        class="relative flex items-center justify-center rounded-full p-0.5"
      >
        <div
          class="group relative flex h-full w-full items-center gap-1 rounded-full px-2 py-1 text-xs"
          style={colourStore.backgroundStyle}
        >
          <div
            class={cn(
              "pointer-events-none absolute inset-0 rounded-full bg-background transition-all",
              isReacted
                ? "bg-opacity-60 group-hover:bg-opacity-50"
                : "bg-opacity-100 group-hover:bg-opacity-75"
            )}
            aria-hidden="true"
          ></div>
          <p class="relative leading-none">
            {reaction.emoji}
          </p>
          <p class="relative leading-none text-muted-foreground" style={colourStore.textStyle}>
            {reaction.count}
          </p>
        </div>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content></Tooltip.Content>
</Tooltip.Root>
