<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { StoryChipView, StoryMenuRow, StoryRowFacesView } from "./types";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { analytics } from "$lib/analytics";
  import {
    FaceStack,
    MACHINE_TITLE_TONE,
    MachineText,
  } from "$lib/components/circleChat/primitives";
  import { useStoryProjectionIntent } from "$lib/components/stories/document/storyProjectionIntent";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { useStoryOpenIntent } from "$lib/components/stories/storyOpenPrefetch.svelte";
  import StoryComposeActions from "$lib/components/stories/thread/StoryComposeActions.svelte";
  import {
    storyComposeLine,
    storyComposeStalled,
  } from "$lib/components/stories/thread/storyCompose";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import StoriesGroupLabel from "./StoriesGroupLabel.svelte";
  import StoryPhaseChip from "./StoryPhaseChip.svelte";
  import { useStoriesListMenu } from "./storiesListMenuContext.svelte";
  import { storyGroupStarts } from "./storyRows";

  interface Props {
    story: StoryPageRow;
    chip: StoryChipView;
    faces: StoryRowFacesView;
    previous?: StoryPageRow | null;
    unread?: boolean;
    onretry: (storyId: string) => void;
    ondismiss: (storyId: string) => void;
  }

  const TITLE_CLASS = "line-clamp-2 [overflow-wrap:anywhere] @[36rem]/story-row:line-clamp-1";

  const { story, chip, faces, previous, unread = false, onretry, ondismiss }: Props = $props();

  const menu = useStoriesListMenu();
  const projectionIntent = useStoryProjectionIntent();
  const openIntent = useStoryOpenIntent();

  let rowElement = $state<HTMLElement | null>(null);

  const interactive = useRowInteractive(() => rowElement);

  const storyId = $derived(story.id);
  const title = $derived(story.title.trim());
  const whereStands = $derived(story.whereStands?.trim() ?? "");
  const groupStarts = $derived(storyGroupStarts(story, previous));
  const menuShown = $derived(menu.isOpenFor(storyId));
  const compose = $derived(story.composeState);
  const stalled = $derived(compose !== null && storyComposeStalled(compose));

  const menuRow: StoryMenuRow = {
    get storyId() {
      return story.id;
    },
    get compose() {
      return story.composeState;
    },
  };

  $effect(() => menu.register(storyId, () => menuRow));

  const trackOpen = () => {
    analytics.capture("story_opened", { story_id: story.id, from: "list" });
  };
</script>

<div class="@container/story-row" data-story-row={story.id}>
  {#if groupStarts}
    <StoriesGroupLabel phase={story.phase} first={previous === undefined} />
  {/if}

  <div
    bind:this={rowElement}
    {@attach interactive.ready ? projectionIntent(story.id) : undefined}
    {@attach interactive.ready ? openIntent?.attach(story.id) : undefined}
    class={cn(
      "group/row relative grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 rounded-lg py-2 pr-1.5 pl-3 transition-colors",
      "[@media(hover:hover)]:hover:bg-muted/40",
      menuShown && "bg-muted/40",
    )}
    data-story-row-body={story.id}
  >
    <div class="flex min-w-0 flex-col">
      <p class="flex min-w-0 items-start gap-1.5 text-sm leading-5">
        <span
          class="relative flex h-5 w-5 shrink-0 items-center justify-center text-[15px] leading-none"
          aria-hidden="true"
          data-story-emoji=""
        >
          {#if unread && compose === null}
            <span
              class="absolute top-1/2 -left-2 size-1.5 -translate-y-1/2 rounded-full bg-brand-600 animate-in fade-in-0 duration-150 motion-reduce:animate-none dark:bg-brand-300"
              data-story-unread=""
            ></span>
          {/if}
          {#if story.emoji}
            {story.emoji}
          {:else}
            <BookOpenText class="size-3.5 text-muted-foreground" />
          {/if}
        </span>
        <a
          href={storyPath(story.id)}
          onclick={trackOpen}
          class="min-w-0 rounded-sm font-medium after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        >
          {#if unread && compose === null}
            <span class="sr-only">{m.stories_row_unread()}</span>
          {/if}
          {#if title.length === 0}
            <span class={cn(TITLE_CLASS, "text-muted-foreground")}>{m.stories_untitled()}</span>
          {:else if story.titleSource === "machine"}
            <MachineText wrap class={cn(TITLE_CLASS, MACHINE_TITLE_TONE)}>{title}</MachineText>
          {:else}
            <span class={TITLE_CLASS}>{title}</span>
          {/if}
        </a>
      </p>
      {#if compose !== null}
        <p class="text-[13px] leading-5 text-muted-foreground" data-story-compose-line={compose}>
          {storyComposeLine(compose)}
        </p>
      {:else if whereStands}
        <MachineText class="text-[13px] leading-5">{whereStands}</MachineText>
      {/if}
    </div>

    <div class="flex min-w-0 items-center justify-end gap-2 text-xs text-muted-foreground">
      {#if stalled}
        <StoryComposeActions {storyId} {onretry} {ondismiss} />
      {:else if compose !== null}
        <LoaderCircle
          class="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
          aria-hidden="true"
          data-story-compose-spinner=""
        />
      {:else}
        <StoryPhaseChip
          {chip}
          labelClass="sr-only @[34rem]/story-row:not-sr-only"
          class="max-w-52"
        />
      {/if}
      {#if faces.shown.length > 0 && compose === null}
        <span
          class="flex shrink-0 items-center"
          role="img"
          aria-label={m.stories_row_faces({ count: faces.count })}
        >
          <FaceStack
            faces={faces.shown}
            key={(shown) =>
              shown.kind === "member" ? shown.memberId : `person:${shown.personId}`}
            overflow={faces.count - faces.shown.length}
          >
            {#snippet face(shown)}
              {#if shown.kind === "member"}
                <AvatarWrapper
                  memberId={shown.memberId}
                  user={shown.user}
                  sizes="16px"
                  class="size-full"
                />
              {:else}
                <ExternalPersonAvatar
                  id={shown.personId}
                  name={shown.name}
                  sizes="16px"
                  class="size-full"
                />
              {/if}
            {/snippet}
          </FaceStack>
        </span>
      {/if}
      {#if !stalled}
        <Timestamp
          time={story.lastActivityAt}
          format="compact"
          live={interactive.ready}
          size="xs"
          class="min-w-6 shrink-0 text-end text-xs tabular-nums"
        />
      {/if}
    </div>

    <span class="flex items-center">
      <DropdownContextMenu.Button>
        {#snippet child({ props: triggerProps })}
          <button
            {...mergeProps({ onclick: () => menu.openFrom(storyId) }, triggerProps)}
            type="button"
            aria-label={m.stories_row_actions()}
            class={cn(
              buttonVariants({ variant: "ghost", size: "icon" }),
              "relative z-10 size-7 shrink-0 rounded-full text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-4 [@media(hover:hover)]:group-hover/row:text-foreground/80 [@media(pointer:coarse)]:size-9",
              menuShown && "text-foreground",
            )}
            data-story-row-menu=""
          >
            <Ellipsis />
          </button>
        {/snippet}
      </DropdownContextMenu.Button>
    </span>
  </div>
</div>
