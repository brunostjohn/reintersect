// i18n-ignore-file: storybook fixtures for integration and app stream rows in Activity

import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ActivityItemSource } from "./activityEntry";
import { Option, Schema } from "effect";
import { STORY_NOW } from "$lib/components/circleChat/pane/paneStorySpecs";
import {
  circleRow,
  FAILED,
  LOADING_MANY,
  view,
} from "$lib/components/circleChat/pane/paneStoryViews";

export type ActivityDetailState = "loading" | "failed" | "sourceFailed";

export const INTEGRATION_LOST_ID = "activity-integration-lost";

export const INTEGRATION_KEY_ID = "activity-integration-key";

export const INTEGRATION_BACK_ID = "activity-integration-back";

export const INTEGRATION_GONE_ID = "activity-integration-gone";

export const MODEL_ACCOUNT_LOST_ID = "activity-model-account-lost";

export const MODEL_ACCOUNT_SHARED_ID = "activity-model-account-shared";

export const MODEL_ACCOUNT_BACK_ID = "activity-model-account-back";

export const MODEL_ACCOUNT_GONE_ID = "activity-model-account-gone";

export const APP_STREAM_ID = "activity-app-stream";

export const APP_STREAM_REVOKED_ID = "activity-app-stream-revoked";

export const APP_STREAM_GONE_ID = "activity-app-stream-gone";

export const APP_STREAM_EVENT_GONE_ID = "activity-app-stream-event-gone";

export const APP_STREAM_QUIET_ID = "activity-app-stream-quiet";

export const APP_STREAM_EMPTY_ID = "activity-app-stream-empty";

export const APP_EARLIER_EVENT_TEXT = "Launch checklist opened with 6 items for Thursday.";

export const APP_EVENT_TEXT =
  "Launch checklist: 4 of 6 done. Pricing page and invite email are still open.";

export const APP_STREAM_NAME = "Launchpad";

export const APP_CONVERSATION_TITLE = "Launch checklist for Thursday";

const HOUR = 3_600_000;

const CIRCLE = {
  id: circleRow.id,
  name: circleRow.name,
  emoji: circleRow.emoji,
  slug: circleRow.slug,
  kind: circleRow.kind,
};

const integration = (id: string, provider: "Linear" | "Granola", lost: boolean) => ({
  id,
  organizationId: "organization-story",
  provider,
  status: "Active",
  accountLabel: "Acme",
  refreshFailedAt: lost ? STORY_NOW - 6 * HOUR : null,
  createdAt: STORY_NOW - 90 * 24 * HOUR,
  updatedAt: STORY_NOW - 6 * HOUR,
  metadata: null,
  installedByMember: { user: { name: "Kai Lindqvist" } },
});

const INTEGRATIONS = [
  integration("integration-linear", "Linear", true),
  integration("integration-granola", "Granola", true),
  integration("integration-back", "Linear", false),
];

const integrationItem = (id: string, subjectId: string): ActivityItemSource => ({
  id,
  subjectKind: "integration",
  subjectId,
  hasOpenRequest: subjectId !== "integration-back",
  reason: "integrationLost",
  postId: null,
  title: null,
  titleByMachine: false,
  primaryVerb: "reconnect",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 6 * HOUR,
  reasonActor: null,
  circle: null,
  card: null,
});

const modelAccount = (id: string, lost: boolean) => ({
  id,
  organizationId: "organization-story",
  provider: "AnthropicClaudeCode",
  accountEmail: "ops@acme.example",
  refreshFailedAt: lost ? STORY_NOW - 6 * HOUR : null,
  createdAt: STORY_NOW - 60 * 24 * HOUR,
  scopedLimits: [],
  connectedByMember: { user: { name: "Kai Lindqvist" } },
});

const MODEL_ACCOUNTS = [modelAccount("auth-lost", true), modelAccount("auth-back", false)];

const MODEL_SHARES = [
  {
    authId: "auth-shared",
    organizationId: "organization-story",
    createdAt: STORY_NOW - 30 * 24 * HOUR,
    auth: modelAccount("auth-shared", true),
    sharedByMember: { user: { name: "Kai Lindqvist" } },
  },
];

const modelAccountItem = (
  id: string,
  subjectId: string,
  target: "workspace" | "shared",
): ActivityItemSource => ({
  id,
  subjectKind: "modelAccount",
  subjectId,
  hasOpenRequest: subjectId !== "auth-back",
  reason: "modelAccountLapsed",
  postId: null,
  title: "Claude subscription",
  titleByMachine: false,
  primaryVerb: "reconnect",
  target,
  unread: true,
  lastEventAt: STORY_NOW - 6 * HOUR,
  reasonActor: null,
  circle: null,
  card: null,
});

const stream = (id: string, revoked: boolean) => ({
  id,
  teamId: circleRow.id,
  name: APP_STREAM_NAME,
  revokedAt: revoked ? STORY_NOW - HOUR : null,
  createdAt: STORY_NOW - 30 * 24 * HOUR,
  subscriptions: [],
});

const appStreamItem = (
  id: string,
  subjectId: string,
  lastStreamKey: string | null = "log-launch-1",
): ActivityItemSource => ({
  lastStreamKey,
  id,
  subjectKind: "appStream",
  subjectId,
  hasOpenRequest: false,
  reason: "appActivity",
  postId: null,
  title: APP_STREAM_NAME,
  titleByMachine: false,
  primaryVerb: "openApp",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 2 * HOUR,
  reasonActor: null,
  circle: CIRCLE,
  card: null,
});

export const INTEGRATION_ROWS: ReadonlyArray<ActivityItemSource> = [
  integrationItem(INTEGRATION_LOST_ID, "integration-linear"),
  integrationItem(INTEGRATION_KEY_ID, "integration-granola"),
  integrationItem(INTEGRATION_BACK_ID, "integration-back"),
  integrationItem(INTEGRATION_GONE_ID, "integration-gone"),
  modelAccountItem(MODEL_ACCOUNT_LOST_ID, "auth-lost", "workspace"),
  modelAccountItem(MODEL_ACCOUNT_SHARED_ID, "auth-shared", "shared"),
  modelAccountItem(MODEL_ACCOUNT_BACK_ID, "auth-back", "workspace"),
  modelAccountItem(MODEL_ACCOUNT_GONE_ID, "auth-gone", "workspace"),
  appStreamItem(APP_STREAM_ID, "stream-launchpad"),
  appStreamItem(APP_STREAM_REVOKED_ID, "stream-revoked"),
  appStreamItem(APP_STREAM_GONE_ID, "stream-gone"),
  appStreamItem(APP_STREAM_EVENT_GONE_ID, "stream-launchpad", "log-gone"),
  appStreamItem(APP_STREAM_QUIET_ID, "stream-launchpad", null),
  appStreamItem(APP_STREAM_EMPTY_ID, "stream-empty", null),
];

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const APP_PERSONA = {
  id: "actor-launchpad",
  kind: "app" as const,
  displayName: APP_STREAM_NAME,
  appStream: { id: "stream-launchpad", name: APP_STREAM_NAME, avatarToolkitSlug: null },
};

interface LogEntryOptions {
  readonly id: string;
  readonly postId: string;
  readonly text: string;
  readonly hoursAgo: number;
}

const logEntry = ({ id, postId, text, hoursAgo }: LogEntryOptions) => ({
  id,
  appStreamId: "stream-launchpad",
  commentId: null,
  createdAt: STORY_NOW - hoursAgo * HOUR,
  appStream: APP_PERSONA.appStream,
  post: {
    id: postId,
    title: doc(APP_CONVERSATION_TITLE),
    aiGeneratedTitle: null,
    content: doc(text),
    promotedAt: null,
    updatedAt: STORY_NOW - hoursAgo * HOUR,
    author: APP_PERSONA,
    reactions: [],
  },
});

const LOG_ENTRIES = [
  logEntry({
    id: "log-launch-1",
    postId: "post-launch-checklist",
    text: APP_EVENT_TEXT,
    hoursAgo: 2,
  }),
  logEntry({
    id: "log-launch-0",
    postId: "post-launch-checklist",
    text: APP_EARLIER_EVENT_TEXT,
    hoursAgo: 3,
  }),
];

const readsStream = (args: unknown, streamId: string) =>
  Option.exists(
    Schema.decodeUnknownOption(Schema.Struct({ streamIds: Schema.Array(Schema.String) }))(args),
    ({ streamIds }) => streamIds.includes(streamId),
  );

const conversation = (id: string, aiGeneratedTitle: string, hoursAgo: number) => ({
  id,
  title: null,
  aiGeneratedTitle,
  lastAppActivityAt: STORY_NOW - hoursAgo * HOUR,
});

export const integrationViewsFor = (
  detail: ActivityDetailState | undefined,
): Readonly<Record<string, (args: unknown) => StoryZeroView>> => {
  const or = (ready: StoryZeroView) => {
    if (detail === "loading") return LOADING_MANY;
    if (detail === "failed") return FAILED;

    return ready;
  };

  return {
    "integrations.workspaceIntegrations": () => or(view(INTEGRATIONS)),
    "modelPool.workspaceAccounts": () => or(view(MODEL_ACCOUNTS)),
    "modelPool.shares": () => or(view(MODEL_SHARES)),
    "appStreams.forCircle": () =>
      or(
        view([
          stream("stream-launchpad", false),
          stream("stream-revoked", true),
          stream("stream-empty", false),
        ]),
      ),
    "appStreams.log": (args) =>
      detail === "sourceFailed"
        ? FAILED
        : view(readsStream(args, "stream-launchpad") ? LOG_ENTRIES : []),
    "appStreams.conversations": () =>
      view([
        conversation("post-launch-checklist", APP_CONVERSATION_TITLE, 2),
        conversation("post-launch-metrics", "Signups since the launch email", 5),
      ]),
  };
};
