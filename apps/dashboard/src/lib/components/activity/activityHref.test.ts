import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import {
  activityFocusHash,
  activityFullHref,
  activityHash,
  activityOpenTarget,
  activityPageHref,
  feedPostOf,
  hasLiveHost,
} from "./activityHref";

const CIRCLE = {
  id: "circle-2",
  name: "Launch-week tangle",
  emoji: "🚀",
  slug: "launch",
  chat: true,
};

const CHAT_MESSAGE: ActivityEntry = {
  id: "item-2",
  subjectKind: "chatMessage",
  subjectId: "message-1",
  reason: "repliedToYou",
  actor: null,
  agentKind: null,
  circle: CIRCLE,
  postId: null,
  refiledPostId: null,
  phase: null,
  title: "Launch-week tangle",
  titleByMachine: false,
  verb: "reply",
  target: "message-1",
  unread: true,
  needsYou: false,
  requestVerbs: [],
  streamKey: null,
  summary: null,
  unavailable: false,
  deleted: false,
  snoozed: false,
  lastEventAt: 1000,
};

describe("activityHash", () => {
  it("lands the circle chat on a message that isn't filed", () => {
    expect(activityHash(CHAT_MESSAGE)).toBe("#chat-message-1");
  });

  it("lands the conversation on the message once it is filed", () => {
    expect(activityHash({ ...CHAT_MESSAGE, postId: "post-7" })).toBe("#reply-message-1");
  });

  it("lands a chat message even when the item has no target", () => {
    expect(activityHash({ ...CHAT_MESSAGE, target: null })).toBe("#chat-message-1");
  });

  it("lands a conversation on its target reply and a direct message on its message", () => {
    expect(
      activityHash({
        ...CHAT_MESSAGE,
        subjectKind: "conversation",
        subjectId: "post-7",
        postId: "post-7",
        target: "reply-9",
      }),
    ).toBe("#reply-reply-9");
    expect(
      activityHash({
        ...CHAT_MESSAGE,
        subjectKind: "dm",
        subjectId: "member-ada",
        circle: null,
        target: "dm-3",
      }),
    ).toBe("#message-dm-3");
    expect(activityHash({ ...CHAT_MESSAGE, subjectKind: "call", target: null })).toBe("");
  });
});

describe("activityFocusHash", () => {
  const CONVERSATION: ActivityEntry = {
    ...CHAT_MESSAGE,
    subjectKind: "conversation",
    subjectId: "post-7",
    postId: "post-7",
    target: "reply-latest",
  };

  it("lands on the message the link cites instead of the row's latest target", () => {
    expect(
      activityFocusHash(CONVERSATION, {
        _tag: "stream",
        position: { streamKind: "conversation", streamId: "post-7", key: "01JEVENT" },
        target: "reply-cited",
      }),
    ).toBe("#reply-reply-cited");
    expect(
      activityFocusHash(
        { ...CONVERSATION, subjectKind: "dm", subjectId: "member-ada", circle: null },
        { _tag: "occurrence", occurrenceKey: "0001:dm-3", target: "dm-3" },
      ),
    ).toBe("#message-dm-3");
    expect(
      activityFocusHash(
        { ...CHAT_MESSAGE, postId: "post-7" },
        { _tag: "occurrence", occurrenceKey: "mention:message-2", target: "message-2" },
      ),
    ).toBe("#reply-message-2");
  });

  it("opens the source at the top when the cited occurrence has no message", () => {
    expect(
      activityFocusHash(CONVERSATION, { _tag: "occurrence", occurrenceKey: "status:change-1" }),
    ).toBe("");
    expect(
      activityFocusHash(CHAT_MESSAGE, { _tag: "occurrence", occurrenceKey: "block:block-1" }),
    ).toBe("#chat-message-1");
  });
});

describe("hasLiveHost", () => {
  it("shows the real thing for a chat message whenever its circle is known", () => {
    expect(hasLiveHost(CHAT_MESSAGE)).toBe(true);
    expect(hasLiveHost({ ...CHAT_MESSAGE, postId: "post-7" })).toBe(true);
    expect(hasLiveHost({ ...CHAT_MESSAGE, circle: null })).toBe(false);
  });

  it("opens a decision in its conversation", () => {
    const decision = { ...CHAT_MESSAGE, subjectKind: "decision" as const, postId: "post-7" };

    expect(hasLiveHost(decision)).toBe(true);
    expect(hasLiveHost({ ...decision, postId: null })).toBe(false);
  });

  it("opens a posts-only circle's conversation as its post, never as a chat pane", () => {
    const postsOnly = { ...CIRCLE, chat: false };
    const conversation = {
      ...CHAT_MESSAGE,
      subjectKind: "conversation" as const,
      subjectId: "post-7",
      postId: "post-7",
      circle: postsOnly,
    };

    expect(hasLiveHost({ ...CHAT_MESSAGE, circle: postsOnly })).toBe(false);
    expect(hasLiveHost(conversation)).toBe(true);
    expect(hasLiveHost({ ...conversation, circle: CIRCLE })).toBe(true);
    expect(feedPostOf(conversation)).toEqual({ circle: postsOnly, postId: "post-7" });
    expect(feedPostOf({ ...conversation, postId: null })).toEqual({
      circle: postsOnly,
      postId: "post-7",
    });
    expect(feedPostOf({ ...CHAT_MESSAGE, postId: "post-7", circle: postsOnly })).toEqual({
      circle: postsOnly,
      postId: "post-7",
    });
    expect(feedPostOf({ ...conversation, circle: CIRCLE })).toBeNull();
  });

  it("opens a promise you made, and leaves someone else's promise as a preview", () => {
    const promise = { ...CHAT_MESSAGE, subjectKind: "promise" as const, circle: null };

    expect(hasLiveHost({ ...promise, reason: "promiseDue" })).toBe(true);
    expect(hasLiveHost({ ...promise, reason: "promiseOverdue" })).toBe(true);
    expect(hasLiveHost({ ...promise, reason: "promiseTheirs" })).toBe(false);
  });
});

const STORY: ActivityEntry = {
  ...CHAT_MESSAGE,
  subjectKind: "story",
  subjectId: "story-pricing",
  reason: "storyUpdated",
  circle: null,
  verb: null,
  target: null,
};

describe("activityFullHref", () => {
  it("opens the circle chat at the message", () => {
    expect(activityFullHref(CHAT_MESSAGE)).toBe("/circles/launch#chat-message-1");
    expect(activityFullHref({ ...CHAT_MESSAGE, circle: null })).toBeNull();
  });

  it("opens a story on its own page, whatever brought it here", () => {
    expect(activityFullHref(STORY)).toBe("/stories/story-pricing");
    expect(activityFullHref({ ...STORY, reason: "mentioned", needsYou: true })).toBe(
      "/stories/story-pricing",
    );
  });
});

describe("activityPageHref", () => {
  it("sends a story straight to its page instead of a preview", () => {
    expect(activityPageHref(STORY)).toBe("/stories/story-pricing");
    expect(hasLiveHost(STORY)).toBe(false);
  });

  it("keeps every other item in the Activity detail", () => {
    expect(activityPageHref(CHAT_MESSAGE)).toBeNull();
    expect(
      activityPageHref({ ...CHAT_MESSAGE, subjectKind: "call", subjectId: "call-1" }),
    ).toBeNull();
  });
});

describe("activityFullHref for circle and publish request subjects", () => {
  it("opens the circle the member was added to and the publish review", () => {
    expect(activityFullHref({ ...CHAT_MESSAGE, subjectKind: "circle", subjectId: CIRCLE.id })).toBe(
      "/circles/launch",
    );
    expect(
      activityFullHref({
        ...CHAT_MESSAGE,
        subjectKind: "appPublishRequest",
        subjectId: "request-1",
        circle: null,
      }),
    ).toBe("/apps/install?publish=request-1");
  });
});

describe("activityOpenTarget", () => {
  it("names where each kind opens", () => {
    const FABIA = { id: "member-fabia", name: "Fabia Brennan", firstName: "Fabia", image: null };

    expect(activityOpenTarget(CHAT_MESSAGE)?.label).toBe(m.activity_open_message());
    expect(
      activityOpenTarget({ ...CHAT_MESSAGE, subjectKind: "dm", subjectId: "member-fabia" }),
    ).toStrictEqual({
      href: "/people/member-fabia#message-message-1",
      label: m.activity_open_dm(),
    });
    expect(
      activityOpenTarget({ ...CHAT_MESSAGE, subjectKind: "integration", subjectId: "slack" }),
    ).toStrictEqual({
      href: "/settings/workspace/integrations",
      label: m.activity_open_settings(),
    });
    expect(
      activityOpenTarget({
        ...CHAT_MESSAGE,
        subjectKind: "appStream",
        subjectId: "stream-1",
      }),
    ).toStrictEqual({
      href: "/circles/launch/app-streams?stream=stream-1",
      label: m.activity_open_app(),
    });
    expect(
      activityOpenTarget({ ...CHAT_MESSAGE, subjectKind: "moveRequest", actor: FABIA }),
    ).toStrictEqual({ href: "/people/member-fabia", label: m.activity_open_dm() });
    expect(
      activityOpenTarget({ ...CHAT_MESSAGE, subjectKind: "moveRequest", actor: null }),
    ).toBeNull();
  });

  it("opens a call's recap once there is one to read", () => {
    const call: ActivityEntry = {
      ...CHAT_MESSAGE,
      subjectKind: "call",
      subjectId: "call-1",
      postId: "post-1",
    };

    expect(activityOpenTarget({ ...call, reason: "callSoon" })?.label).toBe(m.activity_open_call());
    expect(activityOpenTarget({ ...call, reason: "callSummary" })?.label).toBe(
      m.activity_open_recap(),
    );
  });
});
