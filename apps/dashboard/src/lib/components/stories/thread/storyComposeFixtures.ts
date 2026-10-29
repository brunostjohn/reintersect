// i18n-ignore-file: storybook fixtures standing in for stories someone asked Reintersect to find
import type { StoryComposeFailure, StoryComposeState } from "@reintersect/effect/schema";
import { screenStory } from "$lib/components/stories/page/storyScreenFixtures";
import { STORY_NOW, STORY_VIEWER_ID, storyRow } from "$lib/components/stories/storiesFixtures";

const MINUTE_MS = 60_000;

export const COMPOSE_PROMPT = "everything about pricing";

export const COMPOSE_SHORT_PROMPT = "ab";

export const COMPOSE_WORKING_TITLE = "Everything about pricing";

export const COMPOSE_EMOJI = "🏷️";

export const COMPOSE_LONG_PROMPT =
  "everything about how we price the team plan, the founder discount we promised the first forty teams, and whether annual billing ships before the March launch";

interface ComposeFixtureOptions {
  readonly state: StoryComposeState;
  readonly failure?: StoryComposeFailure | null;
  readonly prompt?: string;
}

const composeFields = ({
  state,
  failure = null,
  prompt = COMPOSE_PROMPT,
}: ComposeFixtureOptions) => ({
  composeState: state,
  composePrompt: prompt,
  composeFailure: failure,
  composeRequestedByMemberId: STORY_VIEWER_ID,
});

interface ComposeRowOptions extends ComposeFixtureOptions {
  readonly id?: string;
  readonly title?: string;
  readonly emoji?: string | null;
}

export const composeRow = ({
  id,
  title = COMPOSE_WORKING_TITLE,
  emoji = COMPOSE_EMOJI,
  ...options
}: ComposeRowOptions) =>
  storyRow({
    id: id ?? `story-compose-${options.state}`,
    title,
    emoji,
    phase: "discussing",
    titleSource: "machine",
    createdByKind: "person",
    createdByMemberId: STORY_VIEWER_ID,
    startedAt: STORY_NOW - 2 * MINUTE_MS,
    lastActivityAt: STORY_NOW - 2 * MINUTE_MS,
    createdAt: STORY_NOW - 2 * MINUTE_MS,
    updatedAt: STORY_NOW - MINUTE_MS,
    ...composeFields(options),
  });

export const COMPOSE_ROWS = {
  finding: composeRow({ state: "finding" }),
  writing: composeRow({ state: "writing", title: "Team plan pricing", emoji: "💸" }),
  empty: composeRow({ state: "empty", failure: "no_match" }),
  failed: composeRow({ state: "failed", failure: "model_failed" }),
} as const;

interface ComposeScreenOptions extends ComposeFixtureOptions {
  readonly title?: string;
  readonly emoji?: string | null;
}

export const composeScreenStory = ({
  title = COMPOSE_WORKING_TITLE,
  emoji = COMPOSE_EMOJI,
  ...options
}: ComposeScreenOptions) => ({
  ...screenStory({
    phase: "discussing",
    waitingOnMemberIds: [],
    participantMemberIds: [],
    whereStands: null,
  }),
  title,
  emoji,
  ...composeFields(options),
});

export const COMPOSE_SCREENS = {
  finding: composeScreenStory({ state: "finding" }),
  findingLong: composeScreenStory({ state: "finding", prompt: COMPOSE_LONG_PROMPT }),
  writing: composeScreenStory({ state: "writing", title: "Team plan pricing", emoji: "💸" }),
  empty: composeScreenStory({ state: "empty", failure: "no_match" }),
  failed: composeScreenStory({ state: "failed", failure: "model_failed" }),
  storiesOff: composeScreenStory({ state: "failed", failure: "stories_off" }),
} as const;
