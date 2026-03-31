<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Avatar, cn, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fly } from "svelte/transition";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import { useEmojiColour } from "$lib/hooks";
  import { createNonPropagatingHandler, wrapApollo } from "$lib/utils";

  interface Props {
    reactions: NonNullable<
      QueryResultType<typeof queries.replies.replies>
    >[number]["reactions"][number][];
    emoji: string;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reactions, onReact, onUnreact, emoji }: Props = $props();

  const auth = useAuthContext();

  const isReacted = $derived(
    reactions.some((reaction) => reaction.createdByTeamMember?.member?.user?.id === auth.userId),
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

  const others = $derived(reactions.length - (reactions.length ?? 0));
</script>

<Tooltip.Root delayDuration={700}>
  <Tooltip.Trigger>
    {#snippet child({ props })}
      <button
        {...mergeProps(props, { onclick: createNonPropagatingHandler(handleClick) })}
        type="button"
        class:bg-muted-foreground={colourStore.isLoading}
        class:bg-opacity-20={colourStore.isLoading && !isReacted}
        class:bg-opacity-50={colourStore.isLoading && isReacted}
        style={isReacted ? colourStore.borderStyleReacted : colourStore.borderStyleUnreacted}
        class="relative flex items-center justify-center rounded-full p-0.5"
      >
        <div
          class="group relative flex h-full w-full items-center gap-2 rounded-full px-2 py-1 text-xs"
          style={colourStore.backgroundStyle}
        >
          <div
            class={cn(
              "pointer-events-none absolute inset-0 rounded-full bg-muted transition-all",
              isReacted
                ? "bg-opacity-60 group-hover:bg-opacity-50"
                : "bg-opacity-100 group-hover:bg-opacity-75"
            )}
            aria-hidden="true"
          ></div>
          <p class="relative leading-none">{emoji}</p>
          <div class="relative">
            <p class="leading-none text-transparent">{reactions.length}</p>
            {#key reactions.length}
              <p
                class="absolute inset-0 leading-none text-muted-foreground"
                style={colourStore.textStyle}
                transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
              >
                {reactions.length}
              </p>
            {/key}
          </div>
        </div>
      </button>
    {/snippet}
  </Tooltip.Trigger>
  <Tooltip.Content>
    <div class="flex flex-col gap-1">
      {#each reactions ?? [] as reaction (reaction.createdByTeamMember?.member?.user?.id)}
        <div class="flex items-center gap-2">
          <Avatar.Root class="size-4">
            <Avatar.Image
              src={wrapApollo(reaction.createdByTeamMember?.member?.user?.image)}
              alt={reaction.createdByTeamMember?.member?.user?.firstName}
            />
            <Avatar.Fallback class="text-[0.5rem]">
              {reaction.createdByTeamMember?.member?.user?.firstName?.slice(
                0,
                1
              )}{reaction.createdByTeamMember?.member?.user?.lastName?.slice(0, 1)}
            </Avatar.Fallback>
          </Avatar.Root>
          <p class="text-sm">
            {reaction.createdByTeamMember?.member?.user?.firstName}
            {reaction.createdByTeamMember?.member?.user?.lastName}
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
