<script lang="ts">
  import type { HomeAroundCircle } from "./homeRiver";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { m } from "@reintersect/copy/messages";
  import { HOME_AROUND_ENTRIES_PER_CIRCLE } from "@reintersect/zero";
  import CircleHoverCard from "$lib/components/circleAbout/CircleHoverCard.svelte";
  import HomeSection from "./HomeSection.svelte";
  import { aroundView } from "./homeRiver";

  interface Props {
    circles: ReadonlyArray<HomeAroundCircle>;
  }

  const { circles }: Props = $props();

  const messagesLabel = (count: number) =>
    count >= HOME_AROUND_ENTRIES_PER_CIRCLE
      ? m.home_around_messages_capped({ count: HOME_AROUND_ENTRIES_PER_CIRCLE })
      : m.home_around_messages({ count });

  const detail = ({ messages, appUpdates }: HomeAroundCircle) =>
    [
      messages > 0 ? messagesLabel(messages) : null,
      appUpdates > 0 ? m.home_around_app_updates({ count: appUpdates }) : null,
    ]
      .filter((part) => part !== null)
      .join(" · ");
</script>

<HomeSection title={m.home_around_title()}>
  <ul class="flex flex-col" data-home-around="">
    {#each circles as around (around.circle.id)}
      <li>
        <CircleHoverCard
          slug={around.circle.slug}
          teamId={around.circle.id}
          view={aroundView(around)}
          class="group grid w-full min-w-0 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors hover:bg-muted/40"
        >
          <span class="text-center text-[15px] leading-none" aria-hidden="true">
            {around.circle.emoji}
          </span>
          <span class="flex min-w-0 flex-col">
            <span class="truncate font-medium leading-5 text-foreground/90">
              {around.circle.name}
            </span>
            <span class="min-w-0 truncate text-xs leading-4 tabular-nums text-muted-foreground">
              {detail(around)}
            </span>
          </span>
          <ChevronRight
            class="size-3.5 shrink-0 text-muted-foreground/60 transition-colors group-hover:text-muted-foreground"
            aria-hidden="true"
          />
        </CircleHoverCard>
      </li>
    {/each}
  </ul>
</HomeSection>
