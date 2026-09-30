<script module lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";

  export type StoryNotificationRow = NonNullable<
    QueryResultType<typeof queries.notifications.byId>
  >;

  export interface StoryNotificationInput {
    readonly id: string;
    readonly subject: string;
    readonly body: string;
    readonly createdAt: number;
    readonly isRead?: boolean;
    readonly relevance?: number | null;
    readonly workflow?: string;
    readonly data?: Record<string, unknown>;
    readonly richSubject?: unknown;
    readonly richBody?: unknown;
  }

  export const storyNotification = ({
    id,
    subject,
    body,
    createdAt,
    isRead = false,
    relevance = null,
    workflow = "new-circle-post",
    data = { circleName: "Design systems", postId: "post-story" },
    richSubject = null,
    richBody = null,
  }: StoryNotificationInput) =>
    ({
      id,
      subject,
      body,
      richSubject,
      richBody,
      createdAt,
      isRead,
      relevance,
      memberId: STORY_ZERO_SESSION.memberId,
      avatar: null,
      updatedAt: createdAt,
      readAt: null,
      firstSeenAt: null,
      archivedAt: null,
      snoozedUntil: null,
      deliveredAt: [],
      isArchived: false,
      isSnoozed: false,
      primaryActionLabel: null,
      primaryActionUrl: null,
      secondaryActionLabel: null,
      secondaryActionUrl: null,
      tags: ["circles", "posts"],
      deleteKeys: [],
      readKeys: [],
      redirectUrl: null,
      notificationType: workflow,
      data: { workflow, ...data },
      activeEpisodeGroupId: null,
    }) as unknown as StoryNotificationRow;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import {
    provideStoryZero,
    STORY_COMPLETE,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji/storyCustomEmoji";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setIdleContext();
  setRealtimeActivityContext();
  provideCircleActivityVisit();
  setNotificationReadContext();
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
  provideStoryZero(() => ({ current: undefined, details: STORY_COMPLETE }), {
    current: { preload: () => ({ cleanup: () => undefined, complete: Promise.resolve() }) },
    mutate: () => undefined,
  });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background text-foreground">
    {@render children()}
  </main>
</QueryClientProvider>
