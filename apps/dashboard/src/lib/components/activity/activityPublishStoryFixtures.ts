// i18n-ignore-file: storybook fixtures for app publish requests in Activity

import type { ActivityItemSource } from "./activityEntry";
import type { ActivityPublishRequest } from "./activityPublishRequest";
import { AppPublishRequestNotFoundError } from "@reintersect/backend/client";
import { Effect } from "effect";
import { STORY_NOW, STORY_VIEWER } from "$lib/components/circleChat/pane/paneStorySpecs";

export const PUBLISH_READY_ID = "activity-publish-ready";

export const PUBLISH_REVIEW_ID = "activity-publish-review";

export const PUBLISH_DECIDED_ID = "activity-publish-decided";

export const PUBLISH_WAITING_ID = "activity-publish-waiting";

export const PUBLISH_LOADING_ID = "activity-publish-loading";

export const PUBLISH_FAILED_ID = "activity-publish-failed";

export const PUBLISH_MISSING_ID = "activity-publish-missing";

export const PUBLISH_APP_NAME = "Launchpad";

const HOUR = 3_600_000;

const NO_ACCESS = {
  scopes: [],
  events: [],
  egressHosts: [],
  domains: [],
  mcpUrl: null,
  blocks: [],
  actions: [],
  references: [],
  messageActions: [],
} as const;

const REQUESTER = { memberId: "member-fabia", name: "Fabia Brennan" };

const request = (
  requestId: string,
  overrides: Partial<ActivityPublishRequest> = {},
): ActivityPublishRequest => ({
  requestId,
  status: "pending",
  createdAt: new Date(STORY_NOW - 2 * HOUR),
  app: {
    id: "app-launchpad",
    slug: "launchpad-a1b2c3",
    name: PUBLISH_APP_NAME,
    description: "Plans launches and posts a checklist to the circle every morning.",
    iconAssetId: null,
    hosting: "reintersect",
    distribution: "private",
    publisherName: "Acme",
    sameWorkspace: true,
  },
  version: {
    id: `${requestId}-v3`,
    number: 3,
    playgroundUrl: "https://app.reintersect.com/dev/app-launchpad",
  },
  published: { id: `${requestId}-v2`, number: 2 },
  requester: REQUESTER,
  decision: null,
  access: NO_ACCESS,
  added: NO_ACCESS,
  removed: NO_ACCESS,
  installConfig: null,
  configuredKeys: [],
  missingEnv: [],
  workspaceInstall: "active",
  canDecide: true,
  ...overrides,
});

const REQUESTS: ReadonlyMap<string, ActivityPublishRequest> = new Map([
  ["publish-ready", request("publish-ready")],
  [
    "publish-review",
    request("publish-review", { added: { ...NO_ACCESS, scopes: ["conversations:read"] } }),
  ],
  [
    "publish-decided",
    request("publish-decided", {
      status: "approved",
      canDecide: false,
      decision: {
        by: { memberId: "member-theo", name: "Theo Walsh" },
        at: new Date(STORY_NOW - HOUR),
        publishedVersionNumber: 3,
      },
    }),
  ],
  ["publish-waiting", request("publish-waiting", { canDecide: false })],
]);

const publishItem = (id: string, subjectId: string): ActivityItemSource => ({
  id,
  subjectKind: "appPublishRequest",
  subjectId,
  hasOpenRequest: subjectId !== "publish-decided",
  reason: "appPublishRequested",
  postId: null,
  title: PUBLISH_APP_NAME,
  titleByMachine: false,
  primaryVerb: "approve",
  target: null,
  unread: true,
  lastEventAt: STORY_NOW - 3 * HOUR,
  reasonActor: {
    id: REQUESTER.memberId,
    user: { firstName: "Fabia", lastName: "Brennan", image: null },
  },
  circle: null,
  card: null,
});

export const PUBLISH_ROWS: ReadonlyArray<ActivityItemSource> = [
  publishItem(PUBLISH_READY_ID, "publish-ready"),
  publishItem(PUBLISH_REVIEW_ID, "publish-review"),
  publishItem(PUBLISH_DECIDED_ID, "publish-decided"),
  publishItem(PUBLISH_WAITING_ID, "publish-waiting"),
  publishItem(PUBLISH_LOADING_ID, "publish-slow"),
  publishItem(PUBLISH_FAILED_ID, "publish-broken"),
  publishItem(PUBLISH_MISSING_ID, "publish-gone"),
];

const found = (requestId: string) => {
  if (requestId === "publish-slow") return Effect.never;
  if (requestId === "publish-broken") return Effect.die("story: the request couldn't load");

  const current = REQUESTS.get(requestId);

  return current === undefined
    ? Effect.fail(new AppPublishRequestNotFoundError({ requestId }))
    : Effect.succeed(current);
};

const decided = (requestId: string, status: "approved" | "declined") =>
  Effect.map(found(requestId), (current) => ({
    ...current,
    status,
    canDecide: false,
    decision: {
      by: { memberId: STORY_VIEWER, name: "Kai Lindqvist" },
      at: new Date(),
      publishedVersionNumber: status === "approved" ? current.version.number : null,
    },
  }));

export const PUBLISH_RPC = {
  GetAppPublishRequest: ({ requestId }: { readonly requestId: string }) => found(requestId),
  ApproveAppPublishRequest: ({ requestId }: { readonly requestId: string }) =>
    decided(requestId, "approved"),
  DeclineAppPublishRequest: ({ requestId }: { readonly requestId: string }) =>
    decided(requestId, "declined"),
};
