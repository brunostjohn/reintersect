<script module lang="ts">
  import type { DecisionStoryState } from "$storybook/decisionFixtures.ts";
  import type { ConversationEvent } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { createUlid } from "@reintersect/database/ulid";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import {
    AGENT_REPLY_STORY_TEAM,
    AGENT_THREAD_EVENTS,
    DECISION_DRAFTING_EVENTS,
    DECISION_NOT_ENOUGH_EVENTS,
    DECISION_PUBLISHED_EVENTS,
    FORGOT_EVENTS,
    NO_MODEL_EVENTS,
    REMEMBERED_EVENTS,
    RUN_FINISHED_EVENTS,
    RUN_RUNNING_EVENTS,
    SHORT_ANSWER_EVENTS,
    SMALL_ACTION_EVENTS,
    SMALL_ACTION_FAILED_EVENTS,
  } from "./agentReplyStoryFixtures";
  import ConversationEventRow from "./ConversationEventRow.svelte";

  const NOW = new Date("2026-09-17T18:00:00.000Z").getTime();
  const selectedThreadId = createUlid(NOW - 10 * 60_000);
  const selectedSubreplyId = createUlid(NOW - 5 * 60_000);
  const replyContent = (text: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  });
  interface ReplyEventOptions {
    id: string;
    repliesToId: string | null;
    memberId: string;
    firstName: string;
    name: string;
    text: string;
    createdAt: number;
  }

  const replyEvent = ({
    id,
    repliesToId,
    memberId,
    firstName,
    name,
    text,
    createdAt,
  }: ReplyEventOptions) =>
    ({
      id,
      sortPath: repliesToId === null ? id : `${selectedThreadId}${id}`,
      kind: "reply",
      rootPostId: "post-reply-thread-story",
      replyId: id,
      parentId: repliesToId,
      decisionId: null,
      actorMemberId: memberId,
      actorMember: { user: { firstName, name } },
      reply: {
        id,
        postId: "post-reply-thread-story",
        repliesToId,
        authorId: memberId,
        author: {
          id: memberId,
          kind: "member",
          member: { id: memberId, user: { id: `user-${memberId}`, firstName, name } },
        },
        content: replyContent(text),
        createdAt: new Date(createdAt),
        updatedAt: new Date(createdAt),
        editedAt: null,
        reactions: [],
      },
      sourcePost: null,
      sourceComment: null,
    }) as unknown as ConversationEvent;
  const replyEvents = [
    replyEvent({
      id: selectedThreadId,
      repliesToId: null,
      memberId: "member-austin",
      firstName: "Austin",
      name: "Austin Powers",
      text: "The selected thread keeps its context visible while I reply.",
      createdAt: NOW - 10 * 60_000,
    }),
    replyEvent({
      id: selectedSubreplyId,
      repliesToId: selectedThreadId,
      memberId: "member-bruno",
      firstName: "Bruno",
      name: "Bruno Mars",
      text: "The wash follows the whole thread, including this reply.",
      createdAt: NOW - 5 * 60_000,
    }),
  ];
  const events = [
    "postMentioned",
    "agentExecutionStarted",
    "postResolved",
    "postDecisionUpdated",
    "postMentioned",
    "agentExecutionStarted",
  ].map(
    (kind, index) =>
      ({
        id: createUlid(NOW + index * 60_000),
        sortPath: createUlid(NOW + index * 60_000),
        kind,
        rootPostId: "post-resolved-decision-story",
        replyId: null,
        parentId: null,
        decisionId:
          kind === "postResolved" || kind === "postDecisionUpdated"
            ? "decision-resolved-story"
            : null,
        agentConversation:
          kind === "agentExecutionStarted" && index === 1
            ? {
                id: "agent-run-story",
                title: "Release helper",
                ...turnStateFixture({ id: "agent-run-story", messageCount: 3 }),
                lastMessageAt: NOW + index * 60_000,
              }
            : null,
        actorMemberId: "member-austin",
        actorMember: { user: { firstName: "Austin", name: "Austin Powers" } },
        reply: null,
        sourcePost:
          kind === "postMentioned"
            ? { id: "source-post", title: replyContent("Notification settings") }
            : null,
        sourceComment: null,
      }) as unknown as ConversationEvent,
  );

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Conversation event row",
    component: ConversationEventRow,
    parameters: { layout: "fullscreen" },
  });
</script>

<script lang="ts">
  import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import {
    setAgentBlockAdapter,
    setExternalReferenceAdapter,
    setMentionAdapter,
  } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideZeroEditorData } from "$lib/components/editor/adapters/editorData";
  import AgentReplyChatBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyChatBlock.svelte";
  import AgentReplyDecisionBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte";
  import AgentReplyRunBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte";
  import { providePostExecuteState } from "$lib/components/teams/postView/postExecuteState.svelte";
  import { providePostUnread } from "$lib/components/teams/postView/postUnread.svelte";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import { agentReplyStoryReference, agentReplyStoryView } from "./agentReplyStoryFixtures";

  const AUTH_CONTEXT: AuthContext = {
    memberId: "member-austin",
    orgId: "organization-story",
    userId: "user-austin",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const noOp = () => undefined;

  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setAppShellContext();
  provideThreadComposerState();
  providePostExecuteState(() => ({
    postId: "post-resolved-decision-story",
    teamId: AGENT_REPLY_STORY_TEAM.id,
    open: noOp,
  }));

  setIsPhoneContext();
  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), noOp);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "agent-reply-storybook",
    context: {
      memberId: AUTH_CONTEXT.memberId,
      orgId: AUTH_CONTEXT.orgId,
      userId: AUTH_CONTEXT.userId,
    },
    current: { preload: () => ({ complete: Promise.resolve(), cleanup: noOp }) },
    mutate: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
    destroyView: noOp,
    materialize: (...args: [unknown, unknown, unknown, unknown?, string?]) => {
      const [, , , queryArgs, queryName] = args;

      return {
        get current() {
          return agentReplyStoryView(queryName, queryArgs).current;
        },
        get details() {
          return agentReplyStoryView(queryName, queryArgs).details;
        },
        destroy: noOp,
        updateTTL: noOp,
      };
    },
  });
  providePostUnread(() => ({
    postId: "post-resolved-decision-story",
    teamId: AGENT_REPLY_STORY_TEAM.id,
    viewport: null,
    viewportPosition: null,
  }));

  setIdleContext();

  const activity = setRealtimeActivityContext();

  activity.registerTypingScope = () => noOp;
  activity.stopTyping = noOp;
  activity.getTypers = () => [];

  setMentionAdapter({ search: () => Promise.resolve([]) });
  setExternalReferenceAdapter({
    resolve: (target) => {
      const details = agentReplyStoryReference(target);

      return details === undefined
        ? new Promise<ExternalReferenceDetails>(noOp)
        : Promise.resolve(details);
    },
    settingsHref: noOp,
    accountSettingsHref: noOp,
    scopeKey: () => "agent-reply-story",
  });
  setAgentBlockAdapter({
    Run: AgentReplyRunBlock,
    Decision: AgentReplyDecisionBlock,
    Chat: AgentReplyChatBlock,
  });
  provideZeroEditorData();
</script>

{#snippet timeline(state: DecisionStoryState, loadingMention = false)}
  <DecisionStoryProvider {state}>
    {#each events as event, index (event.id)}
      <ConversationEventRow
        event={loadingMention && event.kind === "postMentioned"
          ? { ...event, sourcePost: undefined }
          : event}
        previousEvent={events[index - 1]}
        nextEvent={events[index + 1]}
        teamId="team-resolved-decision-story"
        teamSlug="product"
      />
    {/each}
  </DecisionStoryProvider>
{/snippet}

<Story asChild name="Mentions, decisions, and agent starts">
  {@render timeline("populated")}
</Story>

<Story asChild name="Narrow activity spacing">
  <div class="w-80 max-w-full">
    {@render timeline("populated")}
  </div>
</Story>

<Story asChild name="Loading"> {@render timeline("loading", true)} </Story>

<Story
  asChild
  name="Former activity members"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText(m.circles_former_member_sentence_start())).toHaveLength(2);
  }}
>
  <DecisionStoryProvider state="populated">
    {#each events.slice(0, 2) as event (event.id)}
      <ConversationEventRow
        event={{ ...event, actorMemberId: null, actorMember: undefined }}
        teamId="team-resolved-decision-story"
        teamSlug="product"
      />
    {/each}
  </DecisionStoryProvider>
</Story>

<Story asChild name="Error"> {@render timeline("error")} </Story>

<Story asChild name="Decision unavailable"> {@render timeline("unavailable")} </Story>

<Story asChild name="Empty">
  <DecisionStoryProvider state="populated"><div></div></DecisionStoryProvider>
</Story>

{#snippet replyThread(loaded: boolean)}
  <div class="contents [&>main]:contents">
    <WorkspaceEmojiPickerPlayground>
      <DecisionStoryProvider state="populated">
        {#each replyEvents as event, index (event.id)}
          <ConversationEventRow
            event={loaded || !event.reply ? event : { ...event, reply: { ...event.reply, author: undefined } }}
            previousEvent={replyEvents[index - 1]}
            nextEvent={replyEvents[index + 1]}
            teamId="team-reply-thread-story"
            teamSlug="product"
            {selectedThreadId}
          />
        {/each}
      </DecisionStoryProvider>
    </WorkspaceEmojiPickerPlayground>
  </div>
{/snippet}

<Story asChild name="Selected reply thread">{@render replyThread(true)}</Story>

<Story
  asChild
  name="Narrow reply typography"
  play={async ({ canvasElement }) => {
    const page = within(canvasElement);

    await expect(page.getByText("The selected thread keeps its context visible while I reply.")).toHaveStyle({ fontSize: "16px" });
    await expect(page.getByText("The wash follows the whole thread, including this reply.")).toHaveStyle({ fontSize: "16px" });
  }}
>
  <div class="w-80 max-w-full">
    {@render replyThread(true)}
  </div>
</Story>

<Story asChild name="Unloaded reply authors">{@render replyThread(false)}</Story>

{#snippet agentReplies(thread: readonly ConversationEvent[])}
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
      {#each thread as event, index (event.id)}
        <ConversationEventRow
          {event}
          previousEvent={thread[index - 1]}
          nextEvent={thread[index + 1]}
          teamId={AGENT_REPLY_STORY_TEAM.id}
          teamSlug={AGENT_REPLY_STORY_TEAM.slug}
        />
      {/each}
    </main>
  </Tooltip.Provider>
{/snippet}

<Story asChild name="Short answer">{@render agentReplies(SHORT_ANSWER_EVENTS)}</Story>

<Story asChild name="Run reply, running">{@render agentReplies(RUN_RUNNING_EVENTS)}</Story>

<Story asChild name="Run reply, finished">{@render agentReplies(RUN_FINISHED_EVENTS)}</Story>

<Story asChild name="Decision reply, drafting">
  {@render agentReplies(DECISION_DRAFTING_EVENTS)}
</Story>

<Story asChild name="Decision reply, published">
  {@render agentReplies(DECISION_PUBLISHED_EVENTS)}
</Story>

<Story asChild name="Decision reply, not enough">
  {@render agentReplies(DECISION_NOT_ENOUGH_EVENTS)}
</Story>

<Story asChild name="Small action">{@render agentReplies(SMALL_ACTION_EVENTS)}</Story>

<Story asChild name="Small action, failed">
  {@render agentReplies(SMALL_ACTION_FAILED_EVENTS)}
</Story>

<Story asChild name="Remembered">{@render agentReplies(REMEMBERED_EVENTS)}</Story>

<Story asChild name="Forgot">{@render agentReplies(FORGOT_EVENTS)}</Story>

<Story asChild name="No model connected">{@render agentReplies(NO_MODEL_EVENTS)}</Story>

<Story asChild name="Agent's own thread">{@render agentReplies(AGENT_THREAD_EVENTS)}</Story>
