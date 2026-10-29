// i18n-ignore-file: storybook fixtures standing in for a conversation and the stories it belongs to
import type { StoryForConversationRow, StoryPageRow } from "@reintersect/zero";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import { conversationSourceKey } from "@reintersect/effect/schema";
import { Array, Match } from "effect";
import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
import {
  LAUNCH_STORY,
  LONG_TITLE_STORY,
  MOBILE_STORY,
  PRICING_STORY,
  STORY_NOW,
  UNTITLED_STORY,
} from "$lib/components/stories/storiesFixtures";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

export type PaneStoryLineReads = "loading" | "error" | ReadonlyArray<StoryPageRow>;

export const PANE_STORY_POST_ID = "post-testflight-review";

export const PANE_STORY_CONVERSATION = {
  title: "TestFlight build for the onboarding review",
  whereStands: "Kai uploaded build 41. Grace is going through the onboarding screens today.",
};

const MINUTE_MS = 60_000;

export const paneStorySource = (story: StoryPageRow, index: number) =>
  ({
    id: `source-${story.id}`,
    storyId: story.id,
    organizationId: STORY_ZERO_SESSION.orgId,
    kind: "conversation",
    sourceKey: conversationSourceKey(PANE_STORY_POST_ID),
    postId: PANE_STORY_POST_ID,
    callId: null,
    decisionId: null,
    agentConversationId: null,
    codingSessionId: null,
    dmMemberAId: null,
    dmMemberBId: null,
    dmFirstMessageId: null,
    dmLastMessageId: null,
    gateKind: "story",
    gateKey: "story",
    gateTeamId: null,
    gateAgentConversationId: null,
    gatePairAId: null,
    gatePairBId: null,
    gateMemberId: null,
    assignedBy: "machine",
    assignedRule: "similar",
    assignedByMemberId: null,
    score: null,
    state: "active",
    stateChangedAt: null,
    stateChangedByMemberId: null,
    occurredAt: STORY_NOW - (index + 1) * 90 * MINUTE_MS,
    lastActivityAt: STORY_NOW - (index + 1) * 30 * MINUTE_MS,
    momentKind: null,
    momentTitle: null,
    evidenceAt: null,
    createdAt: STORY_NOW - (index + 1) * 90 * MINUTE_MS,
    updatedAt: STORY_NOW - (index + 1) * 30 * MINUTE_MS,
    story,
  }) satisfies StoryForConversationRow;

export const PANE_PERSON_TITLED_STORY = { ...MOBILE_STORY, titleSource: "person" as const };

export const PANE_STORIES_ONE = [MOBILE_STORY];

export const PANE_STORIES_SEVERAL = [MOBILE_STORY, PRICING_STORY, LAUNCH_STORY, UNTITLED_STORY];

export const PANE_STORIES_LONG = [LONG_TITLE_STORY, MOBILE_STORY];

export const PANE_STORIES_UNTITLED = [UNTITLED_STORY];

export const PANE_STORIES_PERSON_TITLED = [PANE_PERSON_TITLED_STORY];

const settled = (current: unknown): StoryZeroView => ({ current, details: COMPLETE });

const sourcesView = (reads: PaneStoryLineReads) =>
  Match.value(reads).pipe(
    Match.when("loading", (): StoryZeroView => ({ current: [], details: UNKNOWN })),
    Match.when("error", (): StoryZeroView => ({ current: [], details: ERRORED })),
    Match.orElse((stories) => settled(Array.map(stories, paneStorySource))),
  );

export const paneStoryLineViews =
  (reads: () => PaneStoryLineReads) =>
  (queryName: string | undefined): StoryZeroView =>
    queryName === "stories.forConversation" ? sourcesView(reads()) : settled(undefined);
