<script module lang="ts">
  import type { DecisionStoryState } from "$storybook/decisionFixtures.ts";
  import type { ConversationEvent } from "./types";
  import { createUlid } from "@reintersect/database/ulid";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import ConversationEventRow from "./ConversationEventRow.svelte";

  const NOW = new Date("2026-09-17T18:00:00.000Z").getTime();
  const events = ["postMentioned", "postResolved", "postDecisionUpdated", "postMentioned"].map(
    (kind, index) =>
      ({
        id: createUlid(NOW + index * 60_000),
        sortPath: createUlid(NOW + index * 60_000),
        kind,
        rootPostId: "post-resolved-decision-story",
        replyId: null,
        parentId: null,
        decisionId: kind !== "postMentioned" ? "decision-resolved-story" : null,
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

<Story asChild name="Mixed mentions and decisions"> {@render timeline("populated")} </Story>

<Story asChild name="Loading"> {@render timeline("loading", true)} </Story>

<Story asChild name="Error"> {@render timeline("error")} </Story>

<Story asChild name="Decision unavailable"> {@render timeline("unavailable")} </Story>

<Story asChild name="Empty">
  <DecisionStoryProvider state="populated"><div></div></DecisionStoryProvider>
</Story>
