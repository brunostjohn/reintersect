import type { AgentAppPreviewsResult } from "@reintersect/zero";
import { describe, expect, it } from "vitest";
import {
  STORY_BUILD_MESSAGE_ID,
  STORY_DEPLOY_GATE,
  STORY_EARLIER_MESSAGE_ID,
  STORY_FREEZE_NOTICE,
  STORY_STANDUP_POLL,
  storyInstalls,
  storyPreviewRows,
} from "./appTabStoryFixtures";
import { conversationAppsOf } from "./conversationApps";

const installs = storyInstalls([
  { app: STORY_DEPLOY_GATE, versionNumber: 4 },
  { app: STORY_STANDUP_POLL, versionNumber: 2 },
]);

describe("conversationAppsOf", () => {
  it("has no apps when the conversation has no app preview", () => {
    expect(conversationAppsOf({ previews: [], installs })).toStrictEqual({
      previews: [],
      apps: [],
    });
  });

  it("lists an app as soon as one preview of it is ready, named from the dev install", () => {
    const previews = storyPreviewRows([
      { app: STORY_DEPLOY_GATE, versionNumber: 3, messageId: STORY_BUILD_MESSAGE_ID, minute: 1 },
    ]);

    expect(conversationAppsOf({ previews, installs })).toStrictEqual({
      previews: [
        {
          appId: STORY_DEPLOY_GATE.id,
          assistantMessageId: STORY_BUILD_MESSAGE_ID,
          createdAt: Date.UTC(2026, 9, 17, 9, 1),
          stepIndex: 0,
          partIndex: 1,
        },
      ],
      apps: [
        {
          appId: STORY_DEPLOY_GATE.id,
          name: STORY_DEPLOY_GATE.name,
          iconAssetId: null,
          iconTransformedAt: null,
        },
      ],
    });
  });

  it("leaves out apps without the viewer's dev install and previews that failed", () => {
    const [failed] = storyPreviewRows([
      { app: STORY_DEPLOY_GATE, versionNumber: 1, messageId: STORY_BUILD_MESSAGE_ID, minute: 1 },
    ]);
    const previews = [
      ...storyPreviewRows([
        {
          app: STORY_FREEZE_NOTICE,
          versionNumber: 1,
          messageId: STORY_BUILD_MESSAGE_ID,
          minute: 2,
        },
      ]),
      {
        ...failed,
        preview: {
          type: "tool-ShowAppPreview",
          toolCallId: "call-failed",
          state: "output-available",
          output: { status: "failed", reason: "not-found" },
        },
      },
    ] as unknown as AgentAppPreviewsResult;

    expect(conversationAppsOf({ previews, installs })).toStrictEqual({ previews: [], apps: [] });
  });

  it("orders apps most recent first, once each, and keeps previews oldest first", () => {
    const previews = storyPreviewRows([
      { app: STORY_DEPLOY_GATE, versionNumber: 4, messageId: STORY_BUILD_MESSAGE_ID, minute: 5 },
      { app: STORY_STANDUP_POLL, versionNumber: 2, messageId: STORY_BUILD_MESSAGE_ID, minute: 3 },
      { app: STORY_DEPLOY_GATE, versionNumber: 3, messageId: STORY_EARLIER_MESSAGE_ID, minute: 1 },
    ]);

    const { apps, previews: ordered } = conversationAppsOf({ previews, installs });

    expect(apps.map(({ appId }) => appId)).toStrictEqual([
      STORY_DEPLOY_GATE.id,
      STORY_STANDUP_POLL.id,
    ]);
    expect(
      ordered.map(({ assistantMessageId, partIndex }) => [assistantMessageId, partIndex]),
    ).toStrictEqual([
      [STORY_EARLIER_MESSAGE_ID, 1],
      [STORY_BUILD_MESSAGE_ID, 3],
      [STORY_BUILD_MESSAGE_ID, 5],
    ]);
  });
});
