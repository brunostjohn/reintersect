<script module lang="ts">
  import type { AppStreamsSubscribed } from "./types";
  import { Schema } from "effect";
  import { APP_LOG_STORY_STREAMS } from "./appLogStoryEvents";

  const PromoteArgs = Schema.Struct({ postId: Schema.String });

  const SubscriptionArgs = Schema.Struct({ appStreamId: Schema.String });

  const decodePromote = Schema.decodeUnknownOption(PromoteArgs);

  const decodeSubscription = Schema.decodeUnknownOption(SubscriptionArgs);

  const UNSUBSCRIBED: Record<AppStreamsSubscribed, ReadonlyArray<string>> = {
    all: [],
    none: APP_LOG_STORY_STREAMS.map(({ id }) => id),
    some: ["stream-linear"],
  };
</script>

<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { AppLogStoryEvent } from "./appLogStoryEvents";
  import type { AppLogStoryState } from "./appLogStoryFixtures";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import AppLog from "./AppLog.svelte";
  import { appLogStoryLiveEvent } from "./appLogStoryEvents";
  import {
    APP_LOG_STORY_MOVED_POST,
    APP_LOG_STORY_NOW,
    APP_LOG_STORY_TEAM,
    appLogStoryView,
  } from "./appLogStoryFixtures";

  interface Props {
    state?: AppLogStoryState;
    admin?: boolean;
    theme?: StoryTheme;
    initialFocus?: string | null;
    subscribed?: AppStreamsSubscribed;
    live?: boolean;
    appendEveryMs?: number;
    sequence?: ReadonlyArray<AppLogStoryState>;
    stepMs?: number;
  }

  const {
    state: logState = "populated",
    admin = false,
    theme,
    initialFocus = null,
    subscribed = "all",
    live = false,
    appendEveryMs = 0,
    sequence = [],
    stepMs = 0,
  }: Props = $props();

  const movedPosts = new SvelteSet<string>([APP_LOG_STORY_MOVED_POST]);
  const unsubscribed = new SvelteSet<string>(untrack(() => UNSUBSCRIBED[subscribed]));

  let moves = $state<ReadonlyArray<string>>([]);
  let opened = $state<ReadonlyArray<string>>([]);
  let liveEvents = $state<ReadonlyArray<AppLogStoryEvent>>([]);
  let step = $state(0);

  const shownState = $derived(sequence[step] ?? logState);
  const viewFor = $derived(
    appLogStoryView({ state: shownState, admin, movedPosts, liveEvents, unsubscribed }),
  );

  const appendEvent = () => {
    liveEvents = [...liveEvents, appLogStoryLiveEvent(liveEvents.length)];
  };

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    const promoted = decodePromote(args);
    const subscription = decodeSubscription(args);

    if (mutatorName === "post.promote" && Option.isSome(promoted)) {
      moves = [...moves, promoted.value.postId];
      movedPosts.add(promoted.value.postId);
    }
    if (mutatorName === "appStream.subscribe" && Option.isSome(subscription)) {
      unsubscribed.delete(subscription.value.appStreamId);
    }
    if (mutatorName === "appStream.unsubscribe" && Option.isSome(subscription)) {
      unsubscribed.add(subscription.value.appStreamId);
    }

    return Promise.resolve();
  };

  $effect(() => {
    if (stepMs <= 0 || step >= sequence.length - 1) return;

    const timer = setTimeout(() => (step += 1), stepMs);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (appendEveryMs <= 0) return;

    const timer = setInterval(appendEvent, appendEveryMs);

    return () => clearInterval(timer);
  });
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => viewFor(queryName, args)}
  {mutate}
  team={APP_LOG_STORY_TEAM}
  {theme}
  width="main"
  {initialFocus}
  onopenconversation={(postId) => (opened = [...opened, postId])}
>
  {#if live}
    <div class="flex justify-end pb-2">
      <Button
        variant="outline"
        size="sm"
        class="h-8 text-[13px]"
        onclick={appendEvent}
        data-testid="app-log-story-append"
      >
        <!-- i18n-ignore: Storybook-only control -->
        Send an app event
      </Button>
    </div>
  {/if}

  <div
    class="h-[70vh] min-h-[480px] overflow-hidden rounded-lg border border-border/70 max-md:rounded-none max-md:border-x-0"
    data-app-log-story=""
  >
    <AppLog teamSlug={APP_LOG_STORY_TEAM.slug} now={APP_LOG_STORY_NOW} />
  </div>
  <output class="sr-only" data-testid="app-log-story-moves">{moves.join(",")}</output>
  <output class="sr-only" data-testid="app-log-story-opened">{opened.join(",")}</output>
</ChatStoryProvider>
