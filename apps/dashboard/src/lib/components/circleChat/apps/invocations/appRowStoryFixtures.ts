// i18n-ignore-file: story fixtures stand in for app answers, app names and people
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
import type { AppInvocationRow } from "./types";
import { Option } from "effect";
import { plainTextDoc } from "$lib/components/agents/composer/plainTextDoc";
import { COMPLETE } from "$lib/components/agents/storyZero";

export const APP_ROW_STORY_NOW = Date.now();

export const APP_ROW_STORY_VIEWER = "member-bruno";

export const APP_ROW_STORY_ME = {
  id: APP_ROW_STORY_VIEWER,
  userId: "user-bruno",
  user: { id: "user-bruno", name: "Bruno St John", firstName: "Bruno", lastName: "St John" },
};

const SAM = {
  id: "member-sam",
  userId: "user-sam",
  user: { id: "user-sam", name: "Sam Rivera", firstName: "Sam", lastName: "Rivera" },
};

const BARTHOLOMEW = {
  id: "member-bartholomew",
  userId: "user-bartholomew",
  user: {
    id: "user-bartholomew",
    name: "Bartholomew Featherstonehaugh",
    firstName: "Bartholomew",
    lastName: "Featherstonehaugh",
  },
};

const DEPLOYS = { id: "app_deploys", name: "Acme Deploys", iconAssetId: null };

const TRACKER = { id: "app_tracker", name: "Acme Tracker", iconAssetId: null };

const SMOKE_POLL = { id: "app_smoke_poll", name: "Smoke Poll", iconAssetId: null };

const MINUTE_MS = 60_000;

const ANSWER_EXPIRES_AT = APP_ROW_STORY_NOW + 60 * MINUTE_MS;

const installed = (
  app: typeof DEPLOYS,
  messageActions: ReadonlyArray<{ readonly id: string; readonly label: string }>,
): InstalledIntegrationApp => ({
  appId: app.id,
  installId: `install_${app.id.replace("app_", "")}`,
  slug: app.id,
  name: app.name,
  iconAssetId: null,
  dev: false,
  versionId: `${app.id}-v1`,
  manifest: Option.some({ blocks: [], references: [], messageActions, commands: [], events: [] }),
});

export const APP_ROW_STORY_APPS: ReadonlyArray<InstalledIntegrationApp> = [
  installed(DEPLOYS, []),
  installed(TRACKER, [{ id: "create-issue", label: "Create issue" }]),
];

export const thinkingCommand: AppInvocationRow = {
  id: "row-thinking",
  kind: "Command",
  name: "deploy",
  appId: DEPLOYS.id,
  installId: "install_deploys",
  invokerMemberId: APP_ROW_STORY_VIEWER,
  teamId: "circle-story",
  options: { service: "api", env: "prod" },
  optionsSummary: "api · prod",
  status: "Running",
  createdAt: APP_ROW_STORY_NOW - 2000,
  expiresAt: null,
  app: DEPLOYS,
  blocks: [],
};

export const thinkingWithoutOptions: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-thinking-status",
  name: "status",
  options: {},
  optionsSummary: null,
};

export const stillWaiting: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-still-waiting",
  createdAt: APP_ROW_STORY_NOW - 15_000,
};

export const deferredCommand: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-deferred",
  status: "Deferred",
  visibility: "Public",
  createdAt: APP_ROW_STORY_NOW - 40_000,
};

export const sharedThinking: AppInvocationRow = {
  ...deferredCommand,
  id: "row-shared-thinking",
  invokerMemberId: SAM.id,
  invoker: SAM,
};

export const longOptions: AppInvocationRow = {
  ...deferredCommand,
  id: "row-long-options",
  invokerMemberId: BARTHOLOMEW.id,
  invoker: BARTHOLOMEW,
  optionsSummary: "payments-gateway · production-eu-west-1 · notify Maya",
};

export const actionThinking: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-action-thinking",
  kind: "MessageAction",
  name: "create-issue",
  appId: TRACKER.id,
  installId: "install_tracker",
  options: null,
  optionsSummary: null,
  targetCommentId: "message-checkout",
  app: TRACKER,
};

export const uninstalledAction: AppInvocationRow = {
  ...actionThinking,
  id: "row-action-uninstalled",
  name: "file-as-task",
  label: "File as a task",
  appId: SMOKE_POLL.id,
  installId: "install_smoke_poll",
  app: SMOKE_POLL,
};

export const failedRunAgain: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-failed",
  status: "Failed",
  failureReason: "app_error",
  failureMessage: "Production is frozen until 18:00.",
  createdAt: APP_ROW_STORY_NOW - 3 * MINUTE_MS,
};

export const failedTimeout: AppInvocationRow = {
  ...failedRunAgain,
  id: "row-timeout",
  failureReason: "timeout",
  failureMessage: null,
};

export const devServerOffline: AppInvocationRow = {
  ...failedRunAgain,
  id: "row-dev-offline",
  failureReason: "dev_offline",
  failureMessage: null,
};

export const actionUnreachable: AppInvocationRow = {
  ...actionThinking,
  id: "row-action-unreachable",
  status: "Failed",
  failureReason: "unreachable",
  createdAt: APP_ROW_STORY_NOW - 4 * MINUTE_MS,
};

export const privateText: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-private",
  name: "status",
  options: {},
  optionsSummary: null,
  status: "Answered",
  visibility: "Private",
  privateContent: plainTextDoc(
    "api is on 4211 in production. Last deploy went out 12 minutes ago.",
  ),
  expiresAt: ANSWER_EXPIRES_AT,
  createdAt: APP_ROW_STORY_NOW - 5 * MINUTE_MS,
};

export const privateBlock: AppInvocationRow = {
  ...privateText,
  id: "row-private-block",
  privateContent: null,
  blocks: [
    { id: "block-story", appId: DEPLOYS.id, blockType: "deploy", summary: "api · prod rollout" },
  ],
};

export const privateNotice: AppInvocationRow = {
  ...privateText,
  id: "row-private-notice",
  notice: { tone: "warning", text: "Staging is two deploys behind production." },
};

export const noticeOnly: AppInvocationRow = {
  ...thinkingCommand,
  id: "row-notice",
  status: "Answered",
  visibility: "Public",
  notice: { tone: "success", text: "Deployed api 4211 to production." },
  expiresAt: ANSWER_EXPIRES_AT,
  createdAt: APP_ROW_STORY_NOW - 6 * MINUTE_MS,
};

export const appRowViewFor = (queryName: string | undefined): StoryZeroView | undefined =>
  queryName === "people.meMember" ? { current: APP_ROW_STORY_ME, details: COMPLETE } : undefined;
