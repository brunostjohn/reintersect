import type { ZeroMutationErrorReporter } from "@reintersect/zero-svelte";
import type { AppConversation, AppStream } from "./types";
import { getContext, setContext } from "svelte";
import { type StoryZeroView, setStoryZero } from "$lib/components/agents/storyZero";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { provideCircleNotificationState } from "$lib/components/teams/circleNotificationState.svelte";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
import { appStreamActivityFixture, postCountsFixture } from "$lib/story/turnStateFixtures";

interface StoryStreamOptions {
  readonly id: string;
  readonly name: string;
  readonly toolkit?: string | null;
  readonly subscribed?: boolean;
  readonly revoked?: boolean;
  readonly lastSeenAt?: number | null;
}

interface StoryConversationOptions {
  readonly id: string;
  readonly stream: AppStream;
  readonly title: string;
  readonly body: ReadonlyArray<string>;
  readonly persona?: string | null;
  readonly updates?: number;
  readonly promoted?: boolean;
  readonly minutesAgo?: number;
  readonly reactions?: ReadonlyArray<StoryReactionOptions>;
}

interface StoryReactionOptions {
  readonly emoji: string;
  readonly firstName: string;
  readonly lastName: string;
}

export const STORY_NOW = Date.UTC(2026, 8, 24, 16, 0);
export const STORY_JOINED_AT = Date.UTC(2026, 0, 1);

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

const storyReaction = ({ emoji, firstName, lastName }: StoryReactionOptions, index: number) => ({
  id: `reaction-${index}`,
  emoji,
  createdAt: STORY_NOW - index * 60_000,
  createdByTeamMember: {
    member: {
      id: `member-${firstName.toLowerCase()}`,
      user: {
        id: `user-${firstName.toLowerCase()}`,
        firstName,
        lastName,
        name: `${firstName} ${lastName}`,
        image: null,
      },
    },
  },
});

export const storyStream = ({
  id,
  name,
  toolkit = null,
  subscribed = true,
  revoked = false,
  lastSeenAt = null,
}: StoryStreamOptions) =>
  ({
    id,
    teamId: "team-story",
    name,
    avatarKey: null,
    avatarUrl: null,
    avatarToolkitSlug: toolkit,
    delivery: "digest",
    remember: false,
    revokedAt: revoked ? STORY_NOW - 86_400_000 : null,
    createdByMemberId: "member-story",
    createdAt: STORY_JOINED_AT - 1000,
    updatedAt: STORY_JOINED_AT,
    ...appStreamActivityFixture({ id, lastEventAt: STORY_NOW, eventCount: 12 }),
    appInstallId: null,
    subscriptions:
      subscribed && lastSeenAt === null
        ? undefined
        : { id: `subscription-${id}`, subscribed, lastSeenAt },
  }) as unknown as AppStream;

export const storyConversation = ({
  id,
  stream,
  title,
  body,
  persona = null,
  updates = 0,
  promoted = false,
  minutesAgo = 5,
  reactions = [],
}: StoryConversationOptions) => {
  const activityAt = STORY_NOW - minutesAgo * 60_000;

  return {
    id,
    teamId: "team-story",
    authorId: `actor-${stream.id}`,
    appStreamId: stream.id,
    title: { type: "doc", content: [paragraph(title)] },
    content: { type: "doc", content: body.map(paragraph) },
    ...postCountsFixture({
      id,
      commentCount: updates,
      lastAppEventAt: activityAt,
      lastAppActivityAt: activityAt,
    }),
    promotedAt: promoted ? activityAt : null,
    createdAt: activityAt - 3_600_000,
    updatedAt: activityAt,
    author: {
      id: `actor-${stream.id}`,
      kind: "app",
      displayName: persona,
      avatarUrl: null,
      member: undefined,
      appStream: stream,
    },
    appStream: stream,
    subscribers: undefined,
    reactions: reactions.map(storyReaction),
    currentDecision: undefined,
    latestDecisionRun: undefined,
  } as unknown as AppConversation;
};

export const setAppStreamsStoryZero = (
  viewFor: (queryName: string | undefined, args: unknown) => StoryZeroView,
) => {
  const settled = Promise.resolve({ type: "success" });

  setStoryZero(viewFor);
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
  provideCircleNotificationState(() => "relevant");
  Object.assign(getContext<object>(ZERO_CONTEXT_KEY), {
    mutateRaw: () => ({ client: settled, server: settled }),
  });
  setContext<ZeroMutationErrorReporter>(Symbol.for("zero-mutation-reporter"), () => undefined);
};
