<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useEmojiColour, type SessionStore } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fly } from "svelte/transition";

  interface Props {
    session: SessionStore;
    emoji: string;
    reactions: InferOutput["message"][":toMemberId"]["get"]["messages"][number]["reactions"][number][];
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reactions, session, onReact, onUnreact, emoji }: Props = $props();

  const isReacted = $derived(
    reactions.some((reaction) => reaction.member.user.id === session.user?.id)
  );

  let userClicked = $state(false);
  const debouncedClicked = useDebounce(() => {
    userClicked = false;
  }, 50);
  const handleClick = () => {
    userClicked = true;
    if (isReacted) {
      onUnreact?.(emoji);
    } else {
      onReact?.(emoji);
    }
    debouncedClicked();
  };

  const colourStore = useEmojiColour(() => ({ emoji }));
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
              "bg-background pointer-events-none absolute inset-0 rounded-full transition-all",
              isReacted
                ? "bg-opacity-60 group-hover:bg-opacity-50"
                : "bg-opacity-100 group-hover:bg-opacity-75"
            )}
            aria-hidden="true"
          ></div>
          <p class="relative leading-none">
            {emoji}
          </p>
          <div class="relative">
            <p class="relative leading-none text-transparent">
              {reactions.length}
            </p>
            {#key reactions.length}
              <p
                class="text-muted-foreground absolute inset-0 leading-none"
                style={colourStore.textStyle}
                transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
              >
                {reactions.length}
              </p>
            {/key}
          </div>
        </div></button
      >
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content></Tooltip.Content>
</Tooltip.Root>
