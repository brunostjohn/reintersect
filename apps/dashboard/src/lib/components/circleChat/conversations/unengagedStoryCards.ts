// i18n-ignore-file: storybook fixtures
import type { StoryCard } from "$lib/components/circleChat/pane/paneStoryFixtures";
import { Array, Option } from "effect";
import {
  STORY_NOW,
  STORY_VIEWER,
  WAITING_ON_YOU,
} from "$lib/components/circleChat/pane/paneStorySpecs";
import { BACKEND_CARDS } from "$lib/components/circleChat/pane/paneStoryViews";
import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { postCountsFixture } from "$lib/story/turnStateFixtures";

export type ConversationsStoryUnengaged = "none" | "mixed" | "only";

interface EngagementCardSpec {
  readonly id: string;
  readonly title: string;
  readonly whereStands: string;
  readonly phase: StoryCard["phase"];
  readonly engaged: boolean;
  readonly hoursAgo: number;
  readonly messages: number;
  readonly unread?: boolean;
}

type EngagementCard = StoryCard & { readonly engaged: boolean };

const HOUR_MS = 3_600_000;

export const STORY_ENGAGEMENT_CARD_IDS = {
  flakyTest: postIdOf("engagement-flaky-test"),
  sandboxKeys: postIdOf("engagement-sandbox-keys"),
  launchDay: postIdOf("engagement-launch-day"),
  stagingName: postIdOf("engagement-staging-name"),
  oldDashboards: postIdOf("engagement-old-dashboards"),
} as const;

export const STORY_UNENGAGED_IDS: ReadonlyArray<string> = [
  STORY_ENGAGEMENT_CARD_IDS.flakyTest,
  STORY_ENGAGEMENT_CARD_IDS.stagingName,
  STORY_ENGAGEMENT_CARD_IDS.oldDashboards,
];

export const STORY_ENGAGED_ONE_PERSON_IDS: ReadonlyArray<string> = [
  STORY_ENGAGEMENT_CARD_IDS.sandboxKeys,
  STORY_ENGAGEMENT_CARD_IDS.launchDay,
];

const ENGAGEMENT_CARD_SPECS: ReadonlyArray<EngagementCardSpec> = [
  {
    id: STORY_ENGAGEMENT_CARD_IDS.flakyTest,
    title: "Flaky checkout test on CI",
    whereStands: "Ada noticed the checkout test failing about one run in five.",
    phase: "discussing",
    engaged: false,
    hoursAgo: 1,
    messages: 2,
    unread: true,
  },
  {
    id: STORY_ENGAGEMENT_CARD_IDS.sandboxKeys,
    title: "Sandbox keys for Bramble",
    whereStands: "Ada asked Kai to issue sandbox API keys so Bramble can test their sync.",
    phase: "waiting",
    engaged: true,
    hoursAgo: 2,
    messages: 1,
  },
  {
    id: STORY_ENGAGEMENT_CARD_IDS.launchDay,
    title: "Start the Hexclave pilot on Thursday",
    whereStands: "Ada proposed moving the pilot kickoff from Monday to Thursday.",
    phase: "discussing",
    engaged: true,
    hoursAgo: 2.5,
    messages: 1,
  },
  {
    id: STORY_ENGAGEMENT_CARD_IDS.stagingName,
    title: "Rename the Staging workspace",
    whereStands: "Ada mentioned that the Staging workspace name gets confused with production.",
    phase: "discussing",
    engaged: false,
    hoursAgo: 3,
    messages: 1,
  },
  {
    id: STORY_ENGAGEMENT_CARD_IDS.oldDashboards,
    title: "Old Grafana dashboards",
    whereStands: "Ada noted that the 2025 dashboards are still around.",
    phase: "quiet",
    engaged: false,
    hoursAgo: 30,
    messages: 1,
  },
];

const engagementCard = (template: StoryCard, spec: EngagementCardSpec): EngagementCard => {
  const { id } = spec;
  const lastMessageAt = STORY_NOW - spec.hoursAgo * HOUR_MS;
  const createdAt = lastMessageAt - HOUR_MS;
  const author = Array.filterMap(template.members, (member) =>
    member.memberId === template.post.authorId
      ? Option.some({ ...member, participant: true, waitingOn: false })
      : Option.none(),
  );
  const waitingOn = Array.filterMap(template.members, (member) =>
    spec.phase === "waiting" && member.memberId === STORY_VIEWER
      ? Option.some({ ...member, participant: false, waitingOn: true })
      : Option.none(),
  );

  return {
    ...template,
    id,
    titleText: spec.title,
    titleSource: "machine",
    whereStands: spec.whereStands,
    phase: spec.phase,
    phaseSource: "machine",
    phaseChangedAt: lastMessageAt,
    engaged: spec.engaged,
    createdAt,
    lastMessageAt,
    agreedStatement: null,
    agreedMessageId: null,
    agreedAt: null,
    members: [...author, ...waitingOn],
    statusChanges: [],
    waitingOnRoom: false,
    circleStatusId: null,
    circleStatus: undefined,
    agentWorking: false,
    post: {
      ...template.post,
      ...postCountsFixture({ id, commentCount: spec.messages, updatedAt: lastMessageAt }),
      id,
      currentDecisionId: null,
      currentDecision: undefined,
      subscribers: spec.unread === true ? [{ hasUnreadActivity: true }] : [],
      createdAt,
      updatedAt: lastMessageAt,
    },
  };
};

const ENGAGEMENT_CARDS = Option.match(
  Option.fromNullable(BACKEND_CARDS.get(postIdOf(WAITING_ON_YOU.key))),
  {
    onNone: (): ReadonlyArray<EngagementCard> => [],
    onSome: ({ card }) => Array.map(ENGAGEMENT_CARD_SPECS, (spec) => engagementCard(card, spec)),
  },
);

export const unengagedStoryCards = (unengaged: ConversationsStoryUnengaged) => {
  if (unengaged === "only") {
    return Array.filter(ENGAGEMENT_CARDS, ({ engaged }) => !engaged);
  }

  return unengaged === "mixed" ? ENGAGEMENT_CARDS : [];
};
