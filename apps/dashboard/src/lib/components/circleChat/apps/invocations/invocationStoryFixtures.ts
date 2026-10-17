import type { AppInvocationNotice, AppInvocationRow } from "./types";

const STORY_NOW = Date.now();

const ANSWER_EXPIRES_AT = STORY_NOW + 60 * 60_000;

const LINEAR = { name: "Linear", iconAssetId: null };

const PRIVATE_ANSWER = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "api", marks: [{ type: "bold" }] },
        { type: "text", text: " is on 4211 in production. Last deploy went out 12 minutes ago." },
      ],
    },
  ],
};

export const runningCommand: AppInvocationRow = {
  id: "invocation-running",
  kind: "Command",
  name: "deploy",
  installId: "install-linear",
  teamId: "circle-story",
  options: { service: "api", env: "prod" },
  optionsSummary: "api · prod",
  status: "Running",
  createdAt: STORY_NOW,
  expiresAt: null,
  app: LINEAR,
};

export const slowCommand: AppInvocationRow = {
  ...runningCommand,
  id: "invocation-slow",
  createdAt: STORY_NOW - 15_000,
};

export const deferredCommand: AppInvocationRow = {
  ...runningCommand,
  id: "invocation-deferred",
  status: "Deferred",
};

export const sentAction: AppInvocationRow = {
  ...runningCommand,
  id: "invocation-action",
  kind: "MessageAction",
  name: "create-issue",
  optionsSummary: null,
  options: null,
};

export const privateAnswer: AppInvocationRow = {
  ...runningCommand,
  id: "invocation-private",
  status: "Answered",
  expiresAt: ANSWER_EXPIRES_AT,
  visibility: "Private",
  privateContent: PRIVATE_ANSWER,
};

export const privateAnswerWithNotice: AppInvocationRow = {
  ...privateAnswer,
  id: "invocation-private-notice",
  notice: { tone: "warning", text: "Staging is two deploys behind production." },
};

export const privateAnswerWithBlock: AppInvocationRow = {
  ...privateAnswer,
  id: "invocation-private-block",
  blocks: [
    { id: "block-story", appId: "app-linear", blockType: "deploy", summary: "api · prod rollout" },
  ],
};

export const failedWithMessage: AppInvocationRow = {
  ...runningCommand,
  id: "invocation-failed",
  status: "Failed",
  failureReason: "app",
  failureMessage: "Production is frozen until 18:00.",
};

export const failedTimeout: AppInvocationRow = {
  ...failedWithMessage,
  id: "invocation-timeout",
  failureReason: "timeout",
  failureMessage: null,
};

export const failedAction: AppInvocationRow = {
  ...sentAction,
  id: "invocation-action-failed",
  status: "Failed",
  failureReason: "unreachable",
};

export const failedActionAfterUninstall: AppInvocationRow = {
  ...failedAction,
  id: "invocation-action-uninstalled",
  name: "file-as-task",
  label: "File as a task",
};

export const failedDevOffline: AppInvocationRow = {
  ...failedWithMessage,
  id: "invocation-dev-offline",
  failureReason: "dev_offline",
  failureMessage: null,
};

const answeredNotice = (tone: AppInvocationNotice["tone"], text: string): AppInvocationRow => ({
  ...runningCommand,
  id: `invocation-notice-${tone}`,
  status: "Answered",
  expiresAt: ANSWER_EXPIRES_AT,
  visibility: "Public",
  notice: { tone, text },
});

export const successNotice = answeredNotice("success", "Deployed api 4211 to production.");

export const infoNotice = answeredNotice("info", "The deploy is queued behind two others.");

export const warningNotice = answeredNotice("warning", "Deployed, but two health checks are slow.");

export const dangerNotice = answeredNotice("danger", "Production is frozen until 18:00.");

export const longNotice = answeredNotice(
  "info",
  "Deploys to production pause during the weekly freeze. Your request is saved and will go out at 18:00.",
);

export const boardReplyAnswer: AppInvocationRow = {
  ...privateAnswer,
  id: "invocation-board-reply",
  kind: "MessageAction",
  name: "create-issue",
  options: null,
  optionsSummary: null,
  postId: "post-story",
  targetCommentId: "reply-story",
};

export const boardReplyNotice: AppInvocationRow = {
  ...successNotice,
  id: "invocation-board-notice",
  kind: "MessageAction",
  name: "create-issue",
  postId: "post-story",
  targetCommentId: "reply-story",
};

export const boardReplyFailed: AppInvocationRow = {
  ...failedAction,
  id: "invocation-board-failed",
  postId: "post-story",
  targetCommentId: "reply-story",
};

export const boardPostDeferred: AppInvocationRow = {
  ...sentAction,
  id: "invocation-board-post",
  status: "Deferred",
  postId: "post-story",
};
