<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, Skeleton } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Duration } from "effect";
  import { onMount } from "svelte";
  import { on } from "svelte/events";
  import { analytics } from "$lib/analytics";
  import ActivityListSkeleton from "$lib/components/activity/ActivityListSkeleton.svelte";
  import ActivityPaneState from "$lib/components/activity/ActivityPaneState.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import HomeAround from "./HomeAround.svelte";
  import HomeAwayBrief from "./HomeAwayBrief.svelte";
  import HomeNeedsYouLine from "./HomeNeedsYouLine.svelte";
  import HomeRiver from "./HomeRiver.svelte";
  import HomeSince from "./HomeSince.svelte";
  import { HomeData } from "./homeData.svelte";
  import { awayHoursOf, homeTimeLabel } from "./homeRiver";

  const LOOKED_AT_PING = Duration.minutes(4);
  const SKELETON_ROWS = ["w-2/3", "w-1/2", "w-3/5"];
  const NEEDS_HREF = "/activity?from=home_needs_line";
  const CAUGHT_UP_HREF = "/activity?from=home_caught_up";

  const home = new HomeData();

  const lookedAt = useZeroMutation(() => ({ mutator: mutators.home.lookedAt }));
  const feedback = useZeroMutation(() => ({
    mutator: mutators.brief.feedback,
    errorMessage: m.home_brief_feedback_failed(),
  }));

  const shownBriefs = new Set<string>();

  const caughtUp = $derived(
    home.needsYou === 0 && !home.showsBrief && home.sinceLines.length === 0,
  );

  useAppStartupReady(() => home.status !== "loading", "home");

  onMount(() => {
    const ping = () => {
      if (document.visibilityState === "visible") void lookedAt.mutate({});
    };
    const timer = setInterval(ping, Duration.toMillis(LOOKED_AT_PING));
    const offVisibility = on(document, "visibilitychange", ping);

    ping();

    return () => {
      clearInterval(timer);
      offVisibility();
    };
  });

  $effect(() => {
    const { brief, awayWindow } = home;

    if (!(home.showsBrief && home.briefReady && brief && awayWindow)) return;
    if (shownBriefs.has(brief.id)) return;

    shownBriefs.add(brief.id);
    analytics.capture("home_brief_shown", {
      away_hours: awayHoursOf(awayWindow),
      sentences: home.briefSentenceCount,
      fallback: brief.fallback,
    });
  });

  const sendFeedback = (useful: boolean) => {
    if (home.brief) void feedback.mutate({ id: home.brief.id, useful });
  };
</script>

<div class="@container/home w-full" data-home-v2={home.status}>
  {#if home.status === "error"}
    <div class="flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
      <CircleAlert class="size-5 text-muted-foreground" aria-hidden="true" />
      <p class="text-sm font-medium text-foreground">{m.home_load_failed()}</p>
      <Button variant="outline" size="sm" class="h-8 rounded-md text-[13px]" onclick={home.retry}>
        {m.common_actions_try_again()}
      </Button>
    </div>
  {:else}
    <div class="grid gap-10 @[60rem]/home:grid-cols-[minmax(0,1fr)_17rem]">
      <div class="flex min-w-0 flex-col gap-8">
        {#if home.status === "loading"}
          <div class="flex flex-col gap-8" role="status" aria-busy="true" data-home-skeleton="">
            <div class="flex flex-col gap-3">
              <div class="flex h-9 items-center px-2.5">
                <Skeleton class="h-3.5 w-36" />
              </div>
              <div class="flex flex-col gap-1">
                <div class="flex h-7 items-center px-2.5 pt-1">
                  <Skeleton class="h-3 w-28" />
                </div>
                {#each SKELETON_ROWS as width (width)}
                  <div class="grid h-10 grid-cols-[16px_minmax(0,1fr)] items-center gap-x-3 px-2.5">
                    <Skeleton class="size-4 rounded-full" />
                    <Skeleton class="h-3.5 {width}" />
                  </div>
                {/each}
              </div>
            </div>
            <div class="flex flex-col gap-2">
              <div class="flex h-7 items-center px-2.5">
                <Skeleton class="h-3 w-16" />
              </div>
              <ActivityListSkeleton count={4} />
            </div>
          </div>
        {:else}
          {#if caughtUp}
            <ActivityPaneState
              icon={Check}
              tone="done"
              size="section"
              title={m.activity_since_nothing_new({ time: homeTimeLabel(home.since, home.now) })}
              body={m.activity_nothing_needs_you()}
              class="border border-border/70"
              data-home-caught-up=""
            >
              {#snippet action()}
                <Button
                  variant="outline"
                  size="sm"
                  class="h-8 px-3 text-[13px]"
                  href={CAUGHT_UP_HREF}
                >
                  {m.home_needs_you_open()}
                </Button>
              {/snippet}
            </ActivityPaneState>
          {:else}
            <div class="flex flex-col gap-3">
              <HomeNeedsYouLine count={home.needsYou} href={NEEDS_HREF} />
              {#if home.showsBrief && home.awayWindow}
                <HomeAwayBrief
                  sinceLabel={m.home_brief_since({
                  when: homeTimeLabel(home.awayWindow.startedAt, home.now),
                })}
                  ready={home.briefReady}
                  groups={home.briefGroups}
                  useful={home.brief?.useful ?? null}
                  onfeedback={sendFeedback}
                />
              {:else}
                <HomeSince
                  lines={home.sinceLines}
                  lookedAtLabel={homeTimeLabel(home.since, home.now)}
                />
              {/if}
            </div>
          {/if}

          <HomeRiver groups={home.riverGroups} />
        {/if}
      </div>

      {#if home.status === "ready" && home.around.length > 0}
        <aside class="@[60rem]/home:sticky @[60rem]/home:top-0 @[60rem]/home:self-start">
          <HomeAround circles={home.around} />
        </aside>
      {/if}
    </div>
  {/if}
</div>
