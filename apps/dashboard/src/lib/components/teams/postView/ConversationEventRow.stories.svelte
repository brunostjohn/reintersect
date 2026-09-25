<script module lang="ts">
  import type { DecisionStoryState } from "$storybook/decisionFixtures.ts";
  import type { ConversationEvent } from "./types";
  import { createUlid } from "@reintersect/database/ulid";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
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
        repliesToId,
        authorId: memberId,
        author: { user: { id: `user-${memberId}`, firstName, name } },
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
                messageCount: 3,
                lastMessageAt: NOW + index * 60_000,
              }
            : null,
        actorMemberId: "member-austin",
        actorMember: { user: { firstName: "Austin", name: "Austin Powers" } },
        reply: null,
        sourcePost:
          kind === "postMentioned" ? { id: "source-post", title: "Notification settings" } : null,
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
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import WorkspaceEmojiPickerPlayground from "$lib/components/ui/WorkspaceEmojiPickerPlayground.svelte";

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

  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  provideThreadComposerState();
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

<Story asChild name="Loading"> {@render timeline("loading", true)} </Story>

<Story asChild name="Error"> {@render timeline("error")} </Story>

<Story asChild name="Decision unavailable"> {@render timeline("unavailable")} </Story>

<Story asChild name="Empty">
  <DecisionStoryProvider state="populated"><div></div></DecisionStoryProvider>
</Story>

<Story asChild name="Selected reply thread">
  <div class="contents [&>main]:contents">
    <WorkspaceEmojiPickerPlayground>
      <DecisionStoryProvider state="populated">
        {#each replyEvents as event, index (event.id)}
          <ConversationEventRow
            {event}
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
</Story>
