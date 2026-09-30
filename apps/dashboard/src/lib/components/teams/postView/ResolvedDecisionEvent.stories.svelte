<script module lang="ts">
  import type { ConversationEvent } from "$lib/components/teams/postView/types";
  import { createUlid } from "@reintersect/database/ulid";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionStoryProvider from "$storybook/DecisionStoryProvider.svelte";
  import ResolvedDecisionEvent from "./ResolvedDecisionEvent.svelte";

  const NOW = new Date("2026-09-17T18:00:00.000Z").getTime();
  const POST_ID = "post-resolved-decision-story";
  const TEAM_ID = "team-resolved-decision-story";
  const DECISION_ID = "decision-resolved-story";
  const event = {
    id: createUlid(NOW - 2 * 60 * 60 * 1000),
    kind: "postResolved",
    rootPostId: POST_ID,
    sortPath: createUlid(NOW - 2 * 60 * 60 * 1000),
    replyId: null,
    parentId: null,
    decisionId: DECISION_ID,
    actorMemberId: "member-austin",
    actorMember: { user: { firstName: "Austin", lastName: "Powers", name: "Austin Powers" } },
    reply: null,
    sourcePost: null,
    sourceComment: null,
  } as unknown as ConversationEvent;
  const longNameEvent = {
    ...event,
    actorMemberId: "member-christopher",
    actorMember: {
      user: {
        firstName: "Christopher-Alexander",
        lastName: "Montgomery",
        name: "Christopher-Alexander Montgomery",
      },
    },
  } as unknown as ConversationEvent;

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Resolved decision event",
    component: ResolvedDecisionEvent,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet eventRow(open = true, rowEvent = event)}
  <div class="mx-auto w-full max-w-screen-xl px-2 sm:px-6 lg:px-8">
    <div
      class="relative flex items-center gap-1 py-2 pl-[17px] pr-3 text-[13px] leading-none text-muted-foreground sm:pl-[21px] sm:pr-4"
    >
      <ResolvedDecisionEvent event={rowEvent} teamId={TEAM_ID} {open} />
    </div>
  </div>
{/snippet}

<Story asChild name="Loading">
  <DecisionStoryProvider state="loading"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Failed to load">
  <DecisionStoryProvider state="error"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Decision unavailable">
  <DecisionStoryProvider state="unavailable"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Active decision">
  <DecisionStoryProvider state="populated"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Long decision">
  <DecisionStoryProvider state="long-history"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Superseded decision">
  <DecisionStoryProvider state="superseded"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Removed decision">
  <DecisionStoryProvider state="removed"> {@render eventRow()} </DecisionStoryProvider>
</Story>

<Story asChild name="Removed decision preview">
  <DecisionStoryProvider state="removed"> {@render eventRow(false)} </DecisionStoryProvider>
</Story>

<Story asChild name="Replacement date loading">
  <DecisionStoryProvider state="successor-loading">
    {@render eventRow(false)}
  </DecisionStoryProvider>
</Story>

<Story asChild name="Replacement date unavailable">
  <DecisionStoryProvider state="successor-error"> {@render eventRow(false)} </DecisionStoryProvider>
</Story>

<Story asChild name="Long resolver name">
  <DecisionStoryProvider state="populated">
    {@render eventRow(false, longNameEvent)}
  </DecisionStoryProvider>
</Story>

<Story asChild name="Updated decision">
  <DecisionStoryProvider state="populated">
    {@render eventRow(false, { ...event, kind: "postDecisionUpdated" })}
  </DecisionStoryProvider>
</Story>

<Story asChild name="Long resolver name, narrow">
  <DecisionStoryProvider state="populated">
    <div class="w-[280px]">{@render eventRow(false, longNameEvent)}</div>
  </DecisionStoryProvider>
</Story>

<Story asChild name="Updated decision, narrow">
  <DecisionStoryProvider state="populated">
    <div class="w-[240px]">
      {@render eventRow(false, { ...longNameEvent, kind: "postDecisionUpdated" })}
    </div>
  </DecisionStoryProvider>
</Story>
