// i18n-ignore-file: storybook fixtures for feed circle conversations in Activity

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ActivityItemSource } from "./activityEntry";
import type { ActivityDetailState } from "./activityIntegrationStoryFixtures";
import { Option, Schema } from "effect";
import { STORY_NOW, STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";
import { FAILED, LOADING_ONE, view } from "$lib/components/circleChat/pane/paneStoryViews";

export const POST_FEED_ID = "activity-post-feed";

export const POST_FEED_MISSING_ID = "activity-post-feed-missing";

export const POST_FEED_TITLE = "Reintersect - the work app for the post-AI company.";

export const POST_FEED_BODY =
  "Here's the deck narrative for the raise. The opening frames chat in, record out; the second section shows the decision loop.";

const HOUR = 3_600_000;

const POST_ID = "post-feed-raise";

const RAISE = {
  id: "team-raise",
  name: "Raise",
  emoji: "💸",
  slug: "raise",
  kind: "posts" as const,
};

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const AUTHOR = {
  id: "actor-bruno",
  kind: "member" as const,
  memberId: "member-bruno",
  displayName: null,
  avatarUrl: null,
  member: {
    id: "member-bruno",
    user: { id: "user-bruno", name: "Bruno St John", firstName: "Bruno", image: null },
  },
};

const feedItem = (id: string, postId: string): ActivityItemSource => ({
  id,
  subjectKind: "conversation",
  subjectId: postId,
  hasOpenRequest: false,
  reason: "inConversation",
  postId,
  title: POST_FEED_TITLE,
  titleByMachine: false,
  primaryVerb: "reply",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 3 * HOUR,
  lastStreamKey: null,
  reasonActor: null,
  circle: RAISE,
  card: null,
});

export const POST_ROWS: ReadonlyArray<ActivityItemSource> = [
  feedItem(POST_FEED_ID, POST_ID),
  feedItem(POST_FEED_MISSING_ID, "post-feed-gone"),
];

const POST = {
  id: POST_ID,
  teamId: RAISE.id,
  authorId: AUTHOR.id,
  author: AUTHOR,
  title: doc(POST_FEED_TITLE),
  aiGeneratedTitle: null,
  content: doc(POST_FEED_BODY),
  createdAt: STORY_NOW - 26 * HOUR,
  updatedAt: STORY_NOW - 3 * HOUR,
  editedAt: null,
  promotedAt: null,
  appStreamId: null,
  team: { ...RAISE, external: false, orgId: "organization-story" },
  reactions: [],
  subscribers: { memberId: STORY_VIEWER, notificationPreference: "following" },
  topCommenters: [],
  feedEvent: null,
  currentDecision: null,
  latestDecisionRun: null,
  memberAgentConversations: [],
  resources: [],
  mentions: [],
  mentionedIn: [],
  calls: [],
  appStream: null,
  connectReplica: null,
  publicLinks: [],
  counts: null,
};

export const postViewsFor = (
  detail: ActivityDetailState | undefined,
): Readonly<Record<string, (args: unknown) => StoryZeroView>> => ({
  "posts.thisPost": (args) => {
    if (detail === "loading") return LOADING_ONE;
    if (detail === "failed") return FAILED;

    const asked = Schema.decodeUnknownOption(Schema.Struct({ postId: Schema.String }))(args);

    return view(Option.exists(asked, ({ postId }) => postId === POST_ID) ? POST : undefined);
  },
});
