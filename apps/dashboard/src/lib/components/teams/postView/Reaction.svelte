<script lang="ts">
  import type { queries } from "@reintersect/backend/zero";
  import type { QueryResultType } from "@reintersect/database/zero";
  import { Avatar, cn, IsPhone, mergeProps, Tooltip } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { fly } from "svelte/transition";
  import { useAuthContext } from "$lib/components/AuthGuard.svelte";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useEmojiColour } from "$lib/hooks";
  import { createNonPropagatingHandler } from "$lib/utils";

  interface Props {
    reaction: NonNullable<QueryResultType<typeof queries.posts.thisPost>>["reactions"][number][];
    emoji: string;
    onReact?: (emoji: string) => void;
    onUnreact?: (emoji: string) => void;
  }

  const { reaction, onReact, onUnreact, emoji }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();

  const isLizard = $derived(emoji === "🦎");

  const isReacted = $derived(
    reaction.some((user) => user?.createdByTeamMember?.member?.user?.id === auth.userId),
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

  const others = $derived(reaction.length - (reaction.length ?? 0));
</script>

{#if isPhone.current}
  <button
    onclick={createNonPropagatingHandler(handleClick)}
    type="button"
    class:bg-muted-foreground={colourStore.isLoading}
    class:bg-opacity-20={colourStore.isLoading && !isReacted}
    class:bg-opacity-50={colourStore.isLoading && isReacted}
    style={isReacted ? colourStore.borderStyleReacted : colourStore.borderStyleUnreacted}
    class="relative flex items-center justify-center rounded-full p-0.5"
  >
    <div
      class="group relative flex h-full w-full items-center gap-2 rounded-full px-2 py-1 text-sm"
      style={colourStore.backgroundStyle}
    >
      <div
        class={cn(
          "pointer-events-none absolute inset-0 rounded-full bg-background transition-all",
          isReacted ? "bg-opacity-60 md:group-hover:bg-opacity-50" : "bg-opacity-100 md:group-hover:bg-opacity-75"
        )}
        aria-hidden="true"
      ></div>
      <p class="relative text-xs leading-none">{emoji}</p>
      <div class="relative">
        <p class="relative text-xs leading-none text-transparent">{reaction.length}</p>
        {#key reaction.length}
          <p
            class="absolute inset-0 text-xs leading-none text-muted-foreground"
            style={colourStore.textStyle}
            transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
          >
            {reaction.length + (isLizard ? 1 : 0)}
          </p>
        {/key}
      </div>
    </div>
  </button>
{:else}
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
            class="group relative flex h-full w-full items-center gap-2 rounded-full px-2 py-1 text-sm"
            style={colourStore.backgroundStyle}
          >
            <div
              class={cn(
                "pointer-events-none absolute inset-0 rounded-full bg-background transition-all",
                isReacted
                  ? "bg-opacity-60 md:group-hover:bg-opacity-50"
                  : "bg-opacity-100 md:group-hover:bg-opacity-75"
              )}
              aria-hidden="true"
            ></div>
            <p class="relative text-xs leading-none">{emoji}</p>
            <div class="relative">
              <p class="relative text-xs leading-none text-transparent">{reaction.length}</p>
              {#key reaction.length}
                <p
                  class="absolute inset-0 text-xs leading-none text-muted-foreground"
                  style={colourStore.textStyle}
                  transition:fly={{ y: userClicked ? 0 : 10, duration: userClicked ? 0 : 100 }}
                >
                  {reaction.length + (isLizard ? 1 : 0)}
                </p>
              {/key}
            </div>
          </div>
        </button>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Content>
      <div class="flex flex-col gap-1">
        {#if isLizard}
          <div class="flex items-center gap-2.5">
            🦎
            <p class="text-sm">Lizard</p>
          </div>
        {/if}
        {#each reaction ?? [] as reactions (reactions?.createdByTeamMember?.member?.user?.id)}
          <div class="flex items-center gap-2">
            <AvatarWrapper memberId={reactions?.createdByTeamMember?.member?.id} class="size-4" />
            <p class="text-sm">
              {reactions?.createdByTeamMember?.member?.user?.firstName}
              {reactions?.createdByTeamMember?.member?.user?.lastName}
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
{/if}
