<script lang="ts">
  import { type InferOutput } from "$lib/backendClient";
  import { useEmojiColour, type SessionStore } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";
  import { Avatar, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fly, type FlyParams } from "svelte/transition";

  interface Props {
    session: SessionStore;
    reaction: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number]["reactions"][number];
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reaction, session, onReact, onUnreact }: Props = $props();

  const isReacted = $derived(
    reaction.users?.some((user) => user.createdByMember.user.id === session.user?.id)
  );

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

  const others = $derived(reaction._count.emoji - (reaction.users?.length ?? 0));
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
          class="group relative flex h-full w-full items-center gap-2 rounded-full px-3 py-2 text-sm"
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
            <p class="relative leading-none text-transparent">
              {reaction._count.emoji}
            </p>
            {#key reaction._count.emoji}
              <p
                class="absolute inset-0 leading-none text-muted-foreground"
                style={colourStore.textStyle}
                transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
              >
                {reaction._count.emoji}
              </p>
            {/key}
          </div>
        </div>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    <div class="flex flex-col gap-1">
      {#each reaction.users ?? [] as user (user.createdByMember.user.id)}
        <div class="flex items-center gap-2">
          <Avatar.Root class="size-4">
            <Avatar.Image
              src={user.createdByMember.user.imageUrl}
              alt={user.createdByMember.user.name}
            />
            <Avatar.Fallback class="text-[0.5rem]">
              {user.createdByMember.user.firstName?.slice(
                0,
                1
              )}{user.createdByMember.user.lastName?.slice(0, 1)}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="text-sm">
            {user.createdByMember.user.firstName}
            {user.createdByMember.user.lastName}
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
