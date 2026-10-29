<script lang="ts">
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import { useZeroQuery } from "$lib/components/zero";
  import { storyLivePage, storyLiveState, storyLiveToggle } from "./livePaging";
  import { STORY_LIVE_ROW_CLASS } from "./liveRowClasses";
  import StoryLiveFrame from "./StoryLiveFrame.svelte";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  let pages = $state(0);

  const query = useZeroQuery(() => queries.stories.settled({ storyId }));

  const facts = $derived((query.current ?? []).filter(({ memory }) => memory != null));
  const page = $derived(storyLivePage(facts, pages));
  const liveState = $derived(
    storyLiveState({
      count: page.rows.length,
      complete: query.complete,
      failed: query.error !== undefined,
    }),
  );
</script>

<StoryLiveFrame
  kind="settled"
  title={m.stories_document_live_settled_title()}
  state={liveState}
  toggle={storyLiveToggle({ pages, more: page.more })}
  onmore={() => (pages += 1)}
  onfewer={() => (pages = 0)}
  onretry={() => query.refetch()}
>
  {#each page.rows as fact (fact.id)}
    <div
      class={cn(STORY_LIVE_ROW_CLASS, "grid-cols-[16px_minmax(0,1fr)_auto]")}
      data-story-live-row="settled"
    >
      <span class="flex h-5 items-center justify-center">
        <CheckCheck class="size-3.5 text-muted-foreground" aria-hidden="true" />
      </span>
      <MachineText wrap class="line-clamp-2 text-[13px] leading-5">{fact.memory?.text}</MachineText>
      <Timestamp
        size="xs"
        time={fact.createdAt}
        live={false}
        class="leading-5 tabular-nums text-muted-foreground"
      />
    </div>
  {/each}
</StoryLiveFrame>
