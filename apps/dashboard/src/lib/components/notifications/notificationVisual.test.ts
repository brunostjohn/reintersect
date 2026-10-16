import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { getNotificationVisual, showsAppIcon } from "./notificationVisual";

describe("getNotificationVisual", () => {
  it("keeps an external reply author with an absolute avatar", () => {
    const visual = getNotificationVisual({
      avatar: null,
      data: {
        workflow: "new-post-activity",
        replyAuthors: [
          {
            id: "actor-external",
            kind: "external",
            firstName: "Aaron Boodman",
            avatar: "https://avatars.slack-edge.com/aaron.png",
          },
        ],
      },
    });

    expect(visual.replyAuthors).toEqual([
      {
        id: "actor-external",
        name: "Aaron Boodman",
        kind: "external",
        avatar: "https://avatars.slack-edge.com/aaron.png",
      },
    ]);
    expect(showsAppIcon(visual)).toBe(false);
  });

  it("normalizes post activity authors", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          workflowVariant: "multiple",
          replyAuthors: [
            { id: "member-1", firstName: "James", avatar: null },
            {
              id: "member-2",
              firstName: "Brendan",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        { id: "member-1", name: "James", kind: "member", avatar: undefined },
        {
          id: "member-2",
          name: "Brendan",
          kind: "member",
          avatar: "https://example.com/avatar.png",
        },
      ],
      workflow: "new-post-activity",
      workflowVariant: "multiple",
    });
  });

  it("uses a digested reply author's avatar", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            {
              id: "member-1",
              firstName: "Bruno",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        {
          id: "member-1",
          name: "Bruno",
          kind: "member",
          avatar: "https://example.com/avatar.png",
        },
      ],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("normalizes a single activity author", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            {
              id: "member-1",
              firstName: "James",
              lastName: "Example",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }).replyAuthors,
    ).toEqual([
      {
        id: "member-1",
        name: "James Example",
        kind: "member",
        avatar: "https://example.com/avatar.png",
      },
    ]);
  });

  it("preserves an author without an avatar for the Facehash fallback", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "member-1", firstName: "James", avatar: null }],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [{ id: "member-1", name: "James", kind: "member", avatar: undefined }],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("preserves total author cardinality when some avatars are missing", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [
            { id: "member-1", firstName: "James", avatar: null },
            {
              id: "member-2",
              firstName: "Brendan",
              avatar: "https://example.com/avatar.png",
            },
          ],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        { id: "member-1", name: "James", kind: "member", avatar: undefined },
        {
          id: "member-2",
          name: "Brendan",
          kind: "member",
          avatar: "https://example.com/avatar.png",
        },
      ],
      workflow: "new-post-activity",
      workflowVariant: undefined,
    });
  });

  it("treats an empty avatar as missing without dropping the author", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "member-1", firstName: "Bruno", avatar: "" }],
        },
      }).replyAuthors,
    ).toEqual([{ id: "member-1", name: "Bruno", kind: "member", avatar: undefined }]);
  });

  it("keeps an app reply author's kind", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "app-1", kind: "app", firstName: "GitHub", avatar: null }],
        },
      }).replyAuthors,
    ).toEqual([{ id: "app-1", name: "GitHub", kind: "app", avatar: undefined }]);
  });

  it("decodes an agent reply author exactly as the worker sends it", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          workflowVariant: "single",
          replyAuthors: [{ firstName: "Reintersect", id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" }],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [
        { id: CIRCLE_AGENT_ACTOR_ID, name: "Reintersect", kind: "agent", avatar: undefined },
      ],
      workflow: "new-post-activity",
      workflowVariant: "single",
    });
  });

  it("decodes a Slack-imported reply author", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          workflowVariant: "single",
          replyAuthors: [
            {
              id: "imported-1",
              kind: "imported",
              firstName: "Ada",
              avatar: "https://avatars.example/ada.png",
            },
          ],
        },
      }).replyAuthors,
    ).toEqual([
      {
        id: "imported-1",
        name: "Ada",
        kind: "imported",
        avatar: "https://avatars.example/ada.png",
      },
    ]);
  });

  it("keeps the agent in a stack of reply authors", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          workflowVariant: "multiple",
          replyAuthors: [
            { firstName: "Reintersect", id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" },
            { id: "member-1", kind: "member", firstName: "Ada", avatar: null },
            { id: "member-2", kind: "member", firstName: "Grace", avatar: null },
          ],
        },
      }).replyAuthors.map(({ kind }) => kind),
    ).toEqual(["agent", "member", "member"]);
  });

  it("still rejects a reply author with an unknown kind", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "new-post-activity",
          replyAuthors: [{ id: "bot-1", kind: "bot", firstName: "Bot" }],
        },
      }),
    ).toEqual({
      notificationAvatar: undefined,
      replyAuthors: [],
      workflow: undefined,
      workflowVariant: undefined,
    });
  });

  it("decodes a single app stream episode with its avatar", () => {
    expect(
      getNotificationVisual({
        avatar: "https://example.com/github.png",
        data: {
          workflow: "app-stream-activity",
          workflowVariant: "single",
          delivery: "instant",
          appStreamId: "stream-1",
          appStreamName: "GitHub",
          browserTag: "app-stream-activity:stream-1",
          conversations: [{ postId: "post-1", title: "Deploy failed" }],
        },
      }),
    ).toEqual({
      appStream: {
        avatar: { kind: "image", url: "https://example.com/github.png" },
        delivery: "instant",
        id: "stream-1",
        name: "GitHub",
      },
      notificationAvatar: "https://example.com/github.png",
      replyAuthors: [],
      workflow: "app-stream-activity",
      workflowVariant: "single",
    });
  });

  it("falls back to the app glyph for a digest episode without an avatar", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: {
          workflow: "app-stream-activity",
          workflowVariant: "multiple",
          delivery: "digest",
          appStreamId: "stream-1",
          appStreamName: "Deploys",
        },
      }).appStream,
    ).toEqual({
      avatar: { kind: "glyph" },
      delivery: "digest",
      id: "stream-1",
      name: "Deploys",
    });
  });

  it("leaves the app stream model empty for other workflows and malformed app data", () => {
    expect(
      getNotificationVisual({
        avatar: null,
        data: { workflow: "new-circle-post", appStreamId: "stream-1", appStreamName: "GitHub" },
      }).appStream,
    ).toBeUndefined();
    expect(
      getNotificationVisual({
        avatar: null,
        data: { workflow: "app-stream-activity", appStreamId: "stream-1", delivery: "instant" },
      }).appStream,
    ).toBeUndefined();
  });
});

describe("showsAppIcon", () => {
  const appStreamData = {
    workflow: "app-stream-activity",
    delivery: "instant",
    appStreamId: "stream-1",
    appStreamName: "GitHub",
  };
  const appReplyData = (avatar: string | null) => ({
    workflow: "new-post-activity",
    replyAuthors: [{ id: "app-1", kind: "app", firstName: "GitHub", avatar }],
  });

  it.each([
    ["an app stream without an avatar", null, appStreamData, true],
    ["an app stream with an avatar", "https://example.com/github.png", appStreamData, false],
    ["an app reply author without an avatar", null, appReplyData(null), true],
    ["an app reply author with an avatar", null, appReplyData("https://example.com/a.png"), false],
    [
      "an app reply with a notification avatar",
      "https://example.com/a.png",
      appReplyData(null),
      false,
    ],
    [
      "a member reply author without an avatar",
      null,
      { workflow: "new-post-activity", replyAuthors: [{ id: "member-1", firstName: "Ada" }] },
      false,
    ],
    [
      "an agent reply author",
      null,
      {
        workflow: "new-post-activity",
        replyAuthors: [{ firstName: "Reintersect", id: CIRCLE_AGENT_ACTOR_ID, kind: "agent" }],
      },
      false,
    ],
    ["another workflow without an avatar", null, { workflow: "new-circle-post" }, false],
  ])("for %s", (_label, avatar, data, expected) => {
    expect(showsAppIcon(getNotificationVisual({ avatar, data }))).toBe(expected);
  });
});

describe("integration block notifications", () => {
  it("reads the app behind the block for a rounded-square app icon", () => {
    const visual = getNotificationVisual({
      avatar: null,
      data: {
        workflow: "integration-block-notify",
        blockId: "block-1",
        appId: "app-1",
        appName: "Acme Deploys",
        appIconAssetId: "asset-1",
        circleId: "circle-1",
        postId: "post-1",
      },
    });

    expect(visual.integrationApp).toEqual({
      id: "app-1",
      name: "Acme Deploys",
      iconAssetId: "asset-1",
    });
    expect(showsAppIcon(visual)).toBe(false);
  });

  it("falls back to the app initial when the app has no icon", () => {
    const visual = getNotificationVisual({
      avatar: null,
      data: {
        workflow: "integration-block-notify",
        blockId: "block-1",
        appId: "app-1",
        appName: "Acme Deploys",
        appIconAssetId: null,
      },
    });

    expect(visual.integrationApp).toEqual({ id: "app-1", name: "Acme Deploys" });
    expect(visual.integrationApp?.iconAssetId).toBeUndefined();
  });
});
