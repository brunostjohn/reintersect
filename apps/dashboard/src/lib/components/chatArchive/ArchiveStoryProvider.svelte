<script module lang="ts">
  import type { ArchiveMessage } from "./archiveGrouping";
  import { Array, Option, Order, Schema } from "effect";

  const FeedPageArgs = Schema.Struct({
    dir: Schema.optional(Schema.Literal("forward", "backward")),
    start: Schema.optional(Schema.NullOr(Schema.Struct({ id: Schema.String }))),
  });

  const decodeFeedPage = Schema.decodeUnknownOption(FeedPageArgs);

  const byCreatedAt = Order.mapInput(Order.number, ({ createdAt }: ArchiveMessage) => createdAt);
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "$lib/customEmoji";
  import { provideArchiveExpansion } from "./archiveExpansion.svelte";
  import { provideArchiveMessageIndex } from "./archiveMessageIndex.svelte";
  import {
    STORY_CHANNELS,
    STORY_CIRCLE_SLUG,
    STORY_DISCORD_CHANNELS,
    STORY_DISCORD_FEED,
    STORY_DISCORD_REPLIES,
    STORY_DISCORD_SERVER_EMOJI,
    STORY_FEED,
    STORY_REPLIES,
  } from "./archiveStoryFixtures";

  type StoryListState = "loading" | "error" | "empty" | "populated";

  interface Props {
    children: Snippet;
    provider?: ChatImportProvider;
    feed?: StoryListState;
    thread?: StoryListState;
    channels?: StoryListState;
    expandedIds?: ReadonlyArray<string>;
    jumpTarget?: "found" | "none";
    messageById?: "found" | "missing" | "loading";
  }

  const {
    children,
    provider = "slack",
    feed = "populated",
    thread = "populated",
    channels = "populated",
    expandedIds = [],
    jumpTarget = "found",
    messageById = "found",
  }: Props = $props();

  setContext(AUTH_CTX_KEY, {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setIsPhoneContext();
  setCustomEmojiAdapter(
    makeStoryCustomEmojiAdapter([...STORY_CUSTOM_EMOJI, STORY_DISCORD_SERVER_EMOJI]),
  );

  const queryClient = new QueryClient();

  const fixtures = $derived(
    provider === "discord"
      ? {
          feed: STORY_DISCORD_FEED,
          replies: STORY_DISCORD_REPLIES,
          channels: STORY_DISCORD_CHANNELS,
        }
      : { feed: STORY_FEED, replies: STORY_REPLIES, channels: STORY_CHANNELS },
  );
  const channelRows = $derived(
    fixtures.channels.map((channel, index) => ({
      ...channel,
      id: `channel-${channel.sourceChannelId}`,
      newestMessageAt: fixtures.feed.at(-1)?.createdAt ?? null,
      messagesImported: 120 - index * 30,
    })),
  );

  const expansion = provideArchiveExpansion();

  for (const id of untrack(() => expandedIds)) expansion.toggle(id);

  provideArchiveMessageIndex(() => [...fixtures.feed, ...fixtures.replies]);

  const listView = (state: StoryListState, rows: ReadonlyArray<unknown>) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: rows, details: COMPLETE };
  };

  const feedPage = (args: unknown) => {
    const rows = Array.sort(fixtures.feed, byCreatedAt);
    const page = Option.getOrUndefined(decodeFeedPage(args));
    const at = Option.flatMap(Option.fromNullable(page?.start), (start) =>
      Array.findFirstIndex(rows, ({ id }) => id === start.id),
    );

    if (page?.dir === "forward") {
      return Option.match(at, { onNone: () => rows, onSome: (index) => rows.slice(index + 1) });
    }

    return Array.reverse(
      Option.match(at, { onNone: () => rows, onSome: (index) => rows.slice(0, index) }),
    );
  };

  const singleView = () => {
    if (messageById === "loading") return { current: undefined, details: UNKNOWN };
    if (messageById === "missing") return { current: undefined, details: COMPLETE };

    return { current: fixtures.feed[0], details: COMPLETE };
  };

  setStoryZero((queryName, args) => {
    if (queryName === "chatArchive.thread") return listView(thread, fixtures.replies);
    if (queryName === "chatArchive.feed") return listView(feed, feedPage(args));
    if (queryName === "chatArchive.firstAtOrAfter") {
      return { current: jumpTarget === "found" ? fixtures.feed[0] : undefined, details: COMPLETE };
    }
    if (queryName === "chatArchive.messageById") return singleView();
    if (queryName === "chatArchive.circleChannels") return listView(channels, channelRows);
    if (queryName === "circles.thisCircle") {
      return {
        current: { slug: STORY_CIRCLE_SLUG, name: "Engineering", emoji: "🛠️" },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="bg-background text-foreground">
    {@render children()}
  </div>
</QueryClientProvider>
