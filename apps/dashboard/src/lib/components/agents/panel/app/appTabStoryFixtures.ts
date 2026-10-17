import type { AgentAppPreviewsResult, MyAppInstallsResult } from "@reintersect/zero";
import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
import { Array } from "effect";
import {
  STORY_DEV_MANIFEST,
  STORY_DEV_NO_PROPS_MANIFEST,
  STORY_DEV_SINGLE_BLOCK_MANIFEST,
} from "$lib/components/apps/playground/devStoryFixtures";

export const STORY_APP_CONVERSATION_ID = "conversation-story";

export const STORY_BUILD_MESSAGE_ID = "message-story-build";

export const STORY_EARLIER_MESSAGE_ID = "message-story-earlier";

export interface StoryApp {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly manifest: IntegrationManifest;
}

export const STORY_DEPLOY_GATE: StoryApp = {
  id: "app-deploy-gate",
  name: "Deploy Gate",
  slug: "deploy-gate",
  manifest: STORY_DEV_MANIFEST,
};

export const STORY_STANDUP_POLL: StoryApp = {
  id: "app-standup-poll",
  name: "Standup Poll",
  slug: "standup-poll",
  manifest: STORY_DEV_SINGLE_BLOCK_MANIFEST,
};

export const STORY_FREEZE_NOTICE: StoryApp = {
  id: "app-freeze-notice",
  name: "Deploy Freeze Notice",
  slug: "freeze-notice",
  manifest: STORY_DEV_NO_PROPS_MANIFEST,
};

export const storyInstallId = ({ id }: StoryApp) => `install-${id}`;

const storyVersionId = ({ id }: StoryApp, versionNumber: number) =>
  `version-${id}-${versionNumber}`;

const rawManifest = ({ name, slug, manifest }: StoryApp) => ({
  schemaVersion: 1,
  name,
  slug,
  hosting: "reintersect",
  scopes: [],
  egressHosts: [],
  domains: [],
  env: [],
  blocks: Array.map(manifest.blocks, (block) => ({
    ...block,
    reopenable: false,
    state: { type: "object" },
    inputs: {},
    sections: [],
    actions: [],
  })),
  references: manifest.references,
  messageActions: [],
  events: [],
});

export interface StoryInstallOptions {
  readonly app: StoryApp;
  readonly versionNumber: number;
}

const storyInstall = ({ app, versionNumber }: StoryInstallOptions) => ({
  id: storyInstallId(app),
  appId: app.id,
  versionId: storyVersionId(app, versionNumber),
  kind: "DevMember",
  status: "Active",
  memberId: "member-story",
  organizationId: "organization-story",
  createdAt: Date.UTC(2026, 9, 17, 9),
  app: { id: app.id, name: app.name, iconAssetId: null, iconTransformedAt: null },
  version: {
    id: storyVersionId(app, versionNumber),
    number: versionNumber,
    manifest: rawManifest(app),
  },
});

export const storyInstalls = (installs: ReadonlyArray<StoryInstallOptions>) =>
  Array.map(installs, storyInstall) as unknown as MyAppInstallsResult;

export interface StoryPreviewOptions extends StoryInstallOptions {
  readonly messageId: string;
  readonly minute: number;
}

const storyPreviewRow = ({ app, versionNumber, messageId, minute }: StoryPreviewOptions) => {
  const toolCallId = `call-${app.id}-${versionNumber}`;
  const versionId = storyVersionId(app, versionNumber);

  return {
    id: `${messageId}:${minute}`,
    conversationId: STORY_APP_CONVERSATION_ID,
    assistantMessageId: messageId,
    segmentId: `segment-${messageId}`,
    partIndex: minute,
    stepIndex: 0,
    type: "tool-ShowAppPreview",
    toolCallId,
    hidden: false,
    preview: {
      type: "tool-ShowAppPreview",
      toolCallId,
      state: "output-available",
      input: { appId: app.id, versionId },
      output: {
        status: "ready",
        appId: app.id,
        appName: app.name,
        versionId,
        versionNumber,
        playgroundUrl: `https://app.reintersect.com/dev/${app.id}?version=${versionId}`,
        environmentUrl: `https://app.reintersect.com/settings/developer/apps/${app.id}/environment`,
      },
      hasDetail: true,
    },
    segment: {
      id: `segment-${messageId}`,
      kind: "chain",
      createdAt: Date.UTC(2026, 9, 17, 9, minute),
    },
  };
};

export const storyPreviewRows = (previews: ReadonlyArray<StoryPreviewOptions>) =>
  Array.map(previews, storyPreviewRow) as unknown as AgentAppPreviewsResult;
