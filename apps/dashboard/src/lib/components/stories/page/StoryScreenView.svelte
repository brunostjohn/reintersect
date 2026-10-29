<script module lang="ts">
  const SKELETON_DELAY_MS = 300;

  const PANE_SHOWN = "visible";

  const PANE_HIDDEN =
    "pointer-events-none invisible absolute inset-x-0 top-0 @[56rem]/story-page:pointer-events-auto @[56rem]/story-page:visible";

  const STORY_PANE_ENTER =
    "[&_*:has([data-story-title-row])~*]:animate-in [&_*:has([data-story-title-row])~*]:fade-in-0 [&_*:has([data-story-title-row])~*]:duration-150 [&_*:has([data-story-title-row])~*]:motion-reduce:animate-none";

  const CONTEXT_PANE_ENTER =
    "[&_[data-story-aside]]:animate-in [&_[data-story-aside]]:fade-in-0 [&_[data-story-aside]]:duration-150 [&_[data-story-aside]]:motion-reduce:animate-none";

  const STORY_PANE_CLASS = "min-w-0 motion-reduce:[transition:none] @[56rem]/story-page:relative";

  const CONTEXT_PANE_CLASS =
    "min-w-0 motion-reduce:[transition:none] @[56rem]/story-page:sticky @[56rem]/story-page:top-6 @[56rem]/story-page:col-start-2 @[56rem]/story-page:row-start-2 @[56rem]/story-page:-mx-2 @[56rem]/story-page:max-h-[calc(100dvh-3rem)] @[56rem]/story-page:self-start @[56rem]/story-page:overflow-y-auto @[56rem]/story-page:overscroll-contain @[56rem]/story-page:px-2 @[56rem]/story-page:pb-6 @[56rem]/story-page:[scrollbar-width:thin]";
</script>

<script lang="ts">
  import type { StoryByIdResult, StoryPhaseChangeRow } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import type { StoryScreenTab } from "$lib/components/stories/aside/storyScreenTabParam";
  import type {
    StoryDocumentChromeSlot,
    StoryEditorSlot,
  } from "$lib/components/stories/document/types";
  import type { StoryPresenceEntry } from "$lib/components/stories/presence/storyPresence";
  import type { StoryComposePageState } from "$lib/components/stories/thread/types";
  import type { StoryReactionSource } from "./storyReactions";
  import type { StoryCollabNotice } from "./storyScreenState";
  import type { StoryHeaderShare } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import StoryAside from "$lib/components/stories/aside/StoryAside.svelte";
  import StoryTabs from "$lib/components/stories/aside/StoryTabs.svelte";
  import { storyHistoryBlocks } from "$lib/components/stories/aside/storyHistoryEntries";
  import StoryDocument from "$lib/components/stories/document/StoryDocument.svelte";
  import { useStoryDocumentReadiness } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import StoryComposeStatus from "$lib/components/stories/thread/StoryComposeStatus.svelte";
  import StoryHeaderActions from "./StoryHeaderActions.svelte";
  import StoryNoticePill from "./StoryNoticePill.svelte";
  import StoryReactionsRow from "./StoryReactionsRow.svelte";
  import StoryScreenSkeleton from "./StoryScreenSkeleton.svelte";
  import StoryUnavailable from "./StoryUnavailable.svelte";
  import { storyFallbackDoc } from "./storyScreenState";

  type StoryScreenRow = NonNullable<StoryByIdResult>;

  interface Props {
    storyId: string;
    story: StoryScreenRow | undefined;
    content: JSONContent | undefined;
    memoKey: string;
    unavailable: boolean;
    loadFailed: boolean;
    live: boolean;
    notice: StoryCollabNotice;
    presence: ReadonlyArray<StoryPresenceEntry>;
    phaseChanges: ReadonlyArray<StoryPhaseChangeRow>;
    reactions: ReadonlyArray<StoryReactionSource> | undefined;
    historyBlocks?: ReadonlyArray<JSONContent>;
    tab?: StoryScreenTab;
    orphanedAnchorKeys?: ReadonlySet<string>;
    editor?: Snippet<[StoryEditorSlot]>;
    chrome?: Snippet<[StoryDocumentChromeSlot]>;
    onreact: (emoji: string) => void;
    onunreact: (emoji: string) => void;
    onmerge: () => void;
    share?: StoryHeaderShare;
    compose?: StoryComposePageState;
    onretry: () => void;
    onretrycollab: () => void;
  }

  let {
    storyId,
    story,
    content,
    memoKey,
    unavailable,
    loadFailed,
    live,
    notice,
    presence,
    phaseChanges,
    reactions,
    historyBlocks,
    tab = $bindable("story"),
    orphanedAnchorKeys,
    editor,
    chrome,
    onreact,
    onunreact,
    onmerge,
    share,
    compose,
    onretry,
    onretrycollab,
  }: Props = $props();

  const paneId = $props.id();

  let switched = $state(false);
  const readiness = useStoryDocumentReadiness();

  const veiled = $derived(readiness !== undefined && !readiness.revealed);
  const emojiTeamId = $derived(story?.audienceKind === "circle" ? story.audienceTeamId : null);
  const panels = $derived({ story: `${paneId}-story`, context: `${paneId}-context` });
  const history = $derived(historyBlocks ?? storyHistoryBlocks(content));
  const shown = $derived(
    compose === undefined || story === undefined ? content : storyFallbackDoc(story),
  );
  const shownKey = $derived(
    compose === undefined || story === undefined
      ? memoKey
      : `story:${storyId}:compose:${story.emoji ?? ""}:${story.title}`,
  );
</script>

{#snippet tabs(home: StoryScreenTab)}
  <div class="@[56rem]/story-page:hidden">
    <StoryTabs
      {tab}
      {home}
      {panels}
      onselect={(next) => {
        tab = next;
        switched = true;
      }}
    />
  </div>
{/snippet}

{#snippet storyTabs()}
  {@render tabs("story")}
{/snippet}

{#snippet contextTabs()}
  {@render tabs("context")}
{/snippet}

{#snippet storyFooter()}
  {#if loadFailed}
    <p class="m-0 mt-2 flex items-center gap-2 text-[13px] text-muted-foreground" role="alert">
      {m.stories_page_load_failed()}
      <button
        type="button"
        class="rounded-md px-1.5 font-medium text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </button>
    </p>
  {/if}

  {#if reactions !== undefined}
    <div class={cn((editor === undefined || loadFailed) && "mt-6")}>
      <StoryReactionsRow {reactions} {orphanedAnchorKeys} {emojiTeamId} {onreact} {onunreact} />
    </div>
  {/if}
{/snippet}

{#snippet composeFooter()}
  {#if compose !== undefined}
    <StoryComposeStatus view={compose.view} onretry={compose.retry} ondismiss={compose.dismiss} />
  {/if}
{/snippet}

{#snippet noticeLine()}
  {#if notice !== "none"}
    <StoryNoticePill {notice} onretry={onretrycollab} />
  {/if}
{/snippet}

<div
  class="@container/story-page px-4 pb-16 pt-4 sm:px-6 lg:px-8 lg:pt-6"
  data-story-screen={storyId}
>
  <div
    class="relative mx-auto w-full max-w-[68ch] @[56rem]/story-page:max-w-[calc(68ch+3rem+19rem)]"
  >
    {#if unavailable}
      <StoryUnavailable />
    {:else if story === undefined || shown === undefined}
      <div class="max-w-[68ch] pt-11 @[56rem]/story-page:pt-12" aria-busy="true">
        <DelayedShow delayMs={SKELETON_DELAY_MS}>
          <StoryScreenSkeleton />
        </DelayedShow>
      </div>
    {:else}
      {#if veiled}
        <div
          class="absolute inset-x-0 top-0 max-w-[68ch] pt-11 @[56rem]/story-page:pt-12"
          aria-hidden="true"
        >
          <DelayedShow delayMs={SKELETON_DELAY_MS}>
            <StoryScreenSkeleton />
          </DelayedShow>
        </div>
      {/if}

      <div
        class={cn(
          "flex flex-col @[56rem]/story-page:grid @[56rem]/story-page:grid-cols-[minmax(0,1fr)_19rem] @[56rem]/story-page:gap-x-12",
          veiled && "pointer-events-none opacity-0",
        )}
        inert={veiled}
        aria-busy={veiled}
        data-story-veiled={veiled ? "" : undefined}
      >
        <div
          class="mb-3 flex h-8 items-center justify-end @[56rem]/story-page:col-span-2 @[56rem]/story-page:mb-4"
          data-story-top-bar=""
        >
          {#if compose === undefined}
            <StoryHeaderActions
              {storyId}
              phase={story.phase}
              waitingOnMemberIds={story.waitingOnMemberIds}
              updateRequestedAt={story.updateRequestedAt}
              {presence}
              {onmerge}
              {share}
            />
          {/if}
        </div>

        <div class="relative overflow-y-clip @[56rem]/story-page:contents">
          <div
            id={panels.story}
            class={cn(
              STORY_PANE_CLASS,
              tab === "story" ? PANE_SHOWN : PANE_HIDDEN,
              switched && tab === "story" && STORY_PANE_ENTER,
            )}
            data-story-pane="story"
          >
            <StoryDocument
              content={shown}
              memoKey={shownKey}
              live={compose === undefined && live}
              editor={compose === undefined ? editor : undefined}
              chrome={compose === undefined ? chrome : undefined}
              status={storyTabs}
              footer={compose === undefined ? storyFooter : composeFooter}
              notice={compose !== undefined || notice === "none" ? undefined : noticeLine}
            />
          </div>

          <div
            id={panels.context}
            class={cn(
              CONTEXT_PANE_CLASS,
              tab === "context" ? PANE_SHOWN : PANE_HIDDEN,
              switched && tab === "context" && CONTEXT_PANE_ENTER,
            )}
            data-story-pane="context"
          >
            <div class="mb-1 @[56rem]/story-page:hidden" data-story-context-title="">
              <StoryDocument
                content={storyFallbackDoc(story)}
                memoKey={`story:${storyId}:context-title:${story.emoji ?? ""}:${story.title}`}
                live={false}
                status={contextTabs}
              />
            </div>

            <aside aria-label={m.stories_page_aside_label()} data-story-aside="">
              <StoryAside
                {story}
                {phaseChanges}
                historyBlocks={history}
                composing={compose !== undefined}
              />
            </aside>
          </div>
        </div>
      </div>
    {/if}
  </div>
</div>
