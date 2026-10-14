<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { MyCirclesResult } from "$lib/customEmoji";
  import type { floatingReplyPane } from "./floatingReplyPane.svelte";
  import {
    paragraphNode,
    quoteNode,
    reintersectMentionNode,
    textNode,
  } from "@reintersect/tiptap/isomorphic";
  import { setCustomEmojiAdapter, setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_SLACK_CIRCLE } from "$lib/components/connect/connectStoryFixtures";
  import CreateNewPostReply from "$lib/components/teams/postView/CreateNewPostReply.svelte";
  import { provideQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { makeStoryCustomEmojiStore } from "$lib/customEmoji/storyCustomEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { setIdleContext } from "$lib/stores/idle.svelte";

  type StoryState = "loading" | "error" | "empty" | "populated";

  type ConnectedThread = "agentAnswered" | "peopleOnly" | "loading" | "error";

  type StoryDraft = "reintersectMention";

  interface Props {
    state?: StoryState;
    connectedThread?: ConnectedThread;
    draft?: StoryDraft;
  }

  let { state: storyState = "empty", connectedThread, draft }: Props = $props();

  // svelte-ignore state_referenced_locally
  const POST_ID = draft ? `reply-composer-${draft}-story` : "reply-composer-keyboard-story";
  const TEAM_ID = "team-reply-composer-story";
  const REPLY_ID = "reply-composer-target-story";
  const AUTH_CONTEXT: AuthContext = {
    memberId: "member-reply-composer-story",
    orgId: "organization-story",
    userId: "user-reply-composer-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };
  const POST: NonNullable<QueryResultType<typeof queries.posts.thisPost>> = {
    id: POST_ID,
    teamId: TEAM_ID,
    team: { id: TEAM_ID, name: "Product" },
    author: { kind: "member" },
  } as unknown as NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
  const BOUNDS = { left: 0, top: 0, bottom: 720, width: 1080 };
  const pane: ReturnType<typeof floatingReplyPane> = {
    bounds: BOUNDS,
    viewportInsets: { top: 0 },
  };
  const NOOP = () => undefined;
  const STORY_COMPLETE = { type: "complete" as const };
  const STORY_UNKNOWN = { type: "unknown" as const };
  const STORY_ERRORED = {
    type: "error" as const,
    error: { message: "The sync connection dropped", name: "QueryError" },
  };
  const STORY_SESSION = {
    memberId: AUTH_CONTEXT.memberId,
    orgId: AUTH_CONTEXT.orgId,
    userId: AUTH_CONTEXT.userId,
  };
  const STORY_REPLY = {
    id: `event-${REPLY_ID}`,
    replyId: REPLY_ID,
    reply: {
      author: {
        kind: "member",
        member: { user: { firstName: "Maya", name: "Maya Chen" } },
      },
    },
  };
  const MAYA_REPLY = { author: STORY_REPLY.reply.author };
  const AGENT_REPLY = { author: { kind: "agent", displayName: "Reintersect" } };
  const SETTLED = Promise.resolve({ type: "success" as const });

  setIsPhoneContext();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setContext(Symbol.for("zero-mutation-reporter"), NOOP);
  setContext("postDecisionState", {
    decision: null,
    latestRun: null,
    enabled: false,
    pending: false,
    failed: false,
    decided: false,
    removing: false,
    resolve: async () => true,
    remove: async () => true,
  });

  const connectedCurrent = (queryName: string | undefined) => {
    if (connectedThread === undefined) return undefined;
    if (queryName === "connect.forCircle") return STORY_SLACK_CIRCLE.connectPeer;
    if (queryName !== "replies.replyById") return undefined;
    if (connectedThread === "agentAnswered") {
      return { id: REPLY_ID, replies: [MAYA_REPLY, AGENT_REPLY] };
    }
    if (connectedThread === "peopleOnly") return { id: REPLY_ID, replies: [MAYA_REPLY] };

    return undefined;
  };

  const materialize = (...args: [unknown, unknown, unknown, unknown?, string?]) => {
    const [, , , , queryName] = args;
    const isTargetQuery = queryName === "events.conversationEventByRowKey";
    const isThreadQuery = queryName === "replies.replyById";

    return {
      get current() {
        if (isTargetQuery) return storyState === "populated" ? STORY_REPLY : undefined;

        return connectedCurrent(queryName);
      },
      get details() {
        if (isTargetQuery && storyState === "loading") return STORY_UNKNOWN;
        if (isTargetQuery && storyState === "error") return STORY_ERRORED;
        if (isThreadQuery && connectedThread === "loading") return STORY_UNKNOWN;
        if (isThreadQuery && connectedThread === "error") return STORY_ERRORED;
        return STORY_COMPLETE;
      },
      destroy: NOOP,
      updateTTL: NOOP,
    };
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "reply-composer-storybook",
    context: STORY_SESSION,
    current: {},
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
    tryMutate: () => ({ client: SETTLED, server: SETTLED }),
    destroyView: NOOP,
    materialize,
  });

  setSendKeyPreferencesContext(AUTH_CONTEXT.userId);
  setIdleContext();

  const activity = setRealtimeActivityContext();
  activity.registerTypingScope = () => NOOP;
  activity.stopTyping = NOOP;
  activity.getTypers = () => [];

  setMentionAdapter({ search: () => Promise.resolve([]) });
  const circles: MyCirclesResult = [];
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles })));

  const threadComposer = provideThreadComposerState();
  $effect(() => {
    threadComposer.restoreTarget(storyState === "empty" ? null : REPLY_ID);
  });
  const quoteComposer = provideQuoteComposer(threadComposer, () => POST_ID);
  let editingLastReply = $state(false);

  const quoteOnlyDraft = quoteNode({
    source: { kind: "post", id: POST_ID },
    anchor: { exact: "The launch is ready.", prefix: "", suffix: "", start: 0 },
    content: [{ type: "paragraph", content: [{ type: "text", text: "The launch is ready." }] }],
  });

  const reintersectMentionDraft = paragraphNode([
    reintersectMentionNode(),
    textNode(" what did we agree on pricing?"),
  ]);

  const insertQuote = () =>
    quoteComposer.insertQuote({ kind: "thread", rootReplyId: REPLY_ID }, quoteOnlyDraft);
  const seedDraft = () => {
    if (draft !== "reintersectMention") return;

    const timer = setTimeout(() =>
      quoteComposer.insertQuote({ kind: "thread", rootReplyId: REPLY_ID }, reintersectMentionDraft),
    );

    return () => clearTimeout(timer);
  };
  const onEditLastReply = () => {
    editingLastReply = true;
    return true;
  };
</script>

<main class="min-h-screen bg-background p-6 pb-48 text-foreground" {@attach seedDraft}>
  <section class="mx-auto max-w-2xl space-y-4 rounded-xl border bg-card p-6">
    <p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Post view</p>
    <h1 class="text-lg font-semibold">Reply keyboard behavior</h1>
    <article class="rounded-lg bg-muted/40 p-4">
      <p class="text-sm font-medium">Maya Chen</p>
      <p class="mt-2 text-sm">The latest reply is ready to edit from the empty composer.</p>
    </article>
    {#if storyState === "populated"}
      <button type="button" class="rounded-md border px-3 py-2 text-sm" onclick={insertQuote}>
        Insert quote-only draft
      </button>
    {/if}
    <p aria-live="polite" class="text-sm text-muted-foreground">
      {editingLastReply ? "Editing the latest reply" : "Latest reply remains below"}
    </p>
  </section>
  <Tooltip.Provider>
    <CreateNewPostReply
      post={POST}
      {pane}
      onCreated={NOOP}
      onNavigateTarget={NOOP}
      {onEditLastReply}
    />
  </Tooltip.Provider>
</main>
