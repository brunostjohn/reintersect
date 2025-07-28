<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useEmojiColour, type SessionStore } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Avatar, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fly } from "svelte/transition";

  interface Props {
    session: SessionStore;
    reaction: InferOutput["team"][":slug"]["messageBoardPost"][":postId"]["infiniteComments"]["get"]["comments"][number]["reactions"][number];
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reaction, session, onReact, onUnreact }: Props = $props();

  const isReacted = $derived(reaction.users?.some((user) => user.id === session.user?.id));

  let userClicked = $state(false);
  const debouncedClicked = useDebounce(() => {
    userClicked = false;
  }, 50);

  const handleClick = () => {
    userClicked = true;
    if (isReacted) {
      onUnreact?.(reaction.emoji);
    } else {
      onReact?.(reaction.emoji);
    }
    debouncedClicked();
  };

  const colourStore = useEmojiColour(() => ({ emoji: reaction.emoji }));

  const others = $derived(reaction.count - (reaction.users?.length ?? 0));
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
          <div class="relative">
            <p class="leading-none text-transparent">
              {reaction.count}
            </p>
            {#key reaction.count}
              <p
                class="absolute inset-0 leading-none text-muted-foreground"
                style={colourStore.textStyle}
                transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
              >
                {reaction.count}
              </p>
            {/key}
          </div>
        </div>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    <div class="flex flex-col gap-1">
      {#each reaction.users ?? [] as user (user.id)}
        <div class="flex items-center gap-2">
          <Avatar.Root class="size-4">
            <Avatar.Image src={user.imageUrl} alt={user.name} />
            <Avatar.Fallback class="text-[0.5rem]">
              {user.firstName?.slice(0, 1)}{user.lastName?.slice(0, 1)}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="text-sm">
            {user.firstName}
            {user.lastName}
          </p>
        </div>
      {/each}
      {#if others > 0}
        <p class="text-sm text-muted-foreground">
          {others}
          {others === 1 ? "other" : "others"}.
        </p>
      {/if}
    </div>
  </Tooltip.Content>
</Tooltip.Root>
