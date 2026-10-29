/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityEntry } from "./types";
import { Option } from "effect";
import {
  activityChatLanding,
  activityRoute,
  activityTarget,
  activityVerbAction,
  focusedActivityEntry,
} from "./activityHref";

jest.mock("@reintersect/database/circleChat", () => ({ isChatCapableCircle: () => true }));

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
  phase: null,
  title: "Launch-week tangle",
  titleByMachine: false,
  verb: "reply",
  target: "message-1",
  unread: true,
  needsYou: true,
  requestVerbs: [],
  summary: null,
  unavailable: false,
  deleted: false,
  lastEventAt: 1000,
};

const ADA = { id: "member-ada", name: "Ada Byrne", firstName: "Ada", image: null };

const routeOf = (entry: ActivityEntry) => Option.getOrNull(activityRoute(entry));

describe("activityRoute", () => {
  it("opens the circle a member was added to and previews a publish request", () => {
    expect(routeOf({ ...CHAT_MESSAGE, subjectKind: "circle", subjectId: "circle-2" })).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "launch", activity: "item-2" },
    });
    expect(
      activityTarget({ ...CHAT_MESSAGE, subjectKind: "appPublishRequest", subjectId: "r-1" }),
    ).toEqual({ kind: "preview" });
  });

  it("opens a conversation by its subject when the row carries no post id", () => {
    expect(
      routeOf({ ...CHAT_MESSAGE, subjectKind: "conversation", subjectId: "post-9", postId: null }),
    ).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-9", replyId: "message-1", activity: "item-2" },
    });
  });

  it("opens the circle chat at a message that isn't filed", () => {
    expect(routeOf(CHAT_MESSAGE)).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "launch", message: "message-1", activity: "item-2" },
    });
  });

  it("lands the conversation pane on the message once it is filed", () => {
    expect(routeOf({ ...CHAT_MESSAGE, postId: "post-7" })).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-7", replyId: "message-1", activity: "item-2" },
    });
  });

  it("keeps a filed message in a posts-only circle in the circle", () => {
    expect(
      routeOf({ ...CHAT_MESSAGE, postId: "post-7", circle: { ...CIRCLE, chat: false } }),
    ).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "launch", message: "message-1", activity: "item-2" },
    });
  });

  it("has nowhere to go for a chat message whose circle can't be read", () => {
    expect(routeOf({ ...CHAT_MESSAGE, circle: null })).toBeNull();
  });

  it("lands a conversation on its target reply, and on the top without one", () => {
    const conversation = {
      ...CHAT_MESSAGE,
      subjectKind: "conversation" as const,
      subjectId: "post-7",
      postId: "post-7",
      target: "reply-9",
    };

    expect(routeOf(conversation)).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-7", replyId: "reply-9", activity: "item-2" },
    });
    expect(routeOf({ ...conversation, target: null })).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-7", activity: "item-2" },
    });
    expect(routeOf({ ...conversation, circle: null })).toBeNull();
  });

  it("opens a direct message at its message", () => {
    const dm = { ...CHAT_MESSAGE, subjectKind: "dm" as const, subjectId: "member-ada" };

    expect(routeOf({ ...dm, circle: null, target: "dm-3" })).toEqual({
      pathname: "/person/[id]",
      params: { id: "member-ada", message: "dm-3", activity: "item-2" },
    });
    expect(routeOf({ ...dm, target: null })).toEqual({
      pathname: "/person/[id]",
      params: { id: "member-ada", activity: "item-2" },
    });
  });

  it("opens an agent chat", () => {
    expect(routeOf({ ...CHAT_MESSAGE, subjectKind: "agentChat", subjectId: "chat-1" })).toEqual({
      pathname: "/agent/[id]",
      params: { id: "chat-1", activity: "item-2" },
    });
  });

  it("opens a call in its conversation, and a recap on the recap", () => {
    const call = {
      ...CHAT_MESSAGE,
      subjectKind: "call" as const,
      subjectId: "call-1",
      postId: "post-7",
      reason: "callLive" as const,
    };

    expect(routeOf(call)).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-7", call: "call-1", activity: "item-2" },
    });
    expect(routeOf({ ...call, reason: "callSummary" })).toEqual({
      pathname: "/call/[callId]/summary",
      params: { callId: "call-1", activity: "item-2" },
    });
    expect(routeOf({ ...call, postId: null })).toBeNull();
  });

  it("sends integrations, app streams and move requests to the screens that handle them", () => {
    expect(routeOf({ ...CHAT_MESSAGE, subjectKind: "integration", subjectId: "int-1" })).toEqual({
      pathname: "/settings/integrations",
      params: { activity: "item-2" },
    });
    expect(routeOf({ ...CHAT_MESSAGE, subjectKind: "appStream", subjectId: "stream-1" })).toEqual({
      pathname: "/circle/[slug]/app-streams",
      params: { slug: "launch", stream: "stream-1", activity: "item-2" },
    });
    const move = { ...CHAT_MESSAGE, subjectKind: "moveRequest" as const, subjectId: "move-1" };

    expect(routeOf({ ...move, actor: ADA })).toEqual({
      pathname: "/person/[id]",
      params: { id: "member-ada", activity: "item-2" },
    });
    expect(routeOf(move)).toBeNull();
  });

  it("opens a story on the web, since the app has no story screen yet", () => {
    const story = {
      ...CHAT_MESSAGE,
      subjectKind: "story" as const,
      subjectId: "story-pricing",
      circle: null,
      reason: "storyUpdated" as const,
    };

    expect(routeOf(story)).toEqual({
      pathname: "/web",
      params: { path: "/stories/story-pricing" },
    });
    expect(routeOf({ ...story, reason: "mentioned", actor: ADA })).toEqual({
      pathname: "/web",
      params: { path: "/stories/story-pricing" },
    });
    expect(activityTarget(story)).toMatchObject({ kind: "route" });
  });
});

describe("activityTarget", () => {
  it("opens a promise you made in the promise sheet, and previews someone else's", () => {
    const promise = { ...CHAT_MESSAGE, subjectKind: "promise" as const, circle: null };

    expect(activityTarget({ ...promise, reason: "promiseDue" })).toEqual({ kind: "promise" });
    expect(activityTarget({ ...promise, reason: "promiseOverdue" })).toEqual({ kind: "promise" });
    expect(activityTarget({ ...promise, reason: "promiseTheirs" })).toEqual({ kind: "preview" });
  });

  it("pushes anything with a route", () => {
    expect(activityTarget(CHAT_MESSAGE)).toMatchObject({ kind: "route" });
  });

  it("opens calls, integrations, apps, circles and move requests in the detail sheet", () => {
    expect(activityTarget({ ...CHAT_MESSAGE, subjectKind: "circle" })).toEqual({
      kind: "detail",
      href: { pathname: "/circle/[slug]", params: { slug: "launch", activity: "item-2" } },
    });
    expect(activityTarget({ ...CHAT_MESSAGE, subjectKind: "moveRequest", actor: null })).toEqual({
      kind: "detail",
      href: null,
    });
    expect(
      activityTarget({ ...CHAT_MESSAGE, subjectKind: "integration", unavailable: true }),
    ).toMatchObject({ kind: "route" });
  });
});

describe("activityChatLanding", () => {
  const landingOf = (entry: ActivityEntry) => Option.getOrNull(activityChatLanding(entry));

  it("preloads the circle chat at the message when the row opens the chat", () => {
    expect(landingOf(CHAT_MESSAGE)).toEqual({
      kind: "message",
      teamId: "circle-2",
      messageId: "message-1",
    });
  });

  it("preloads nothing when the row opens a pane, a posts circle or no circle", () => {
    expect(landingOf({ ...CHAT_MESSAGE, postId: "post-7" })).toBeNull();
    expect(landingOf({ ...CHAT_MESSAGE, circle: { ...CIRCLE, chat: false } })).toBeNull();
    expect(landingOf({ ...CHAT_MESSAGE, circle: null })).toBeNull();
    expect(
      landingOf({ ...CHAT_MESSAGE, subjectKind: "conversation", postId: "post-7" }),
    ).toBeNull();
  });
});

describe("activityVerbAction", () => {
  const call = {
    ...CHAT_MESSAGE,
    subjectKind: "call" as const,
    subjectId: "call-1",
    postId: "post-7",
    verb: "join" as const,
  };

  it("joins a call in a circle", () => {
    expect(activityVerbAction(call)).toEqual({
      kind: "join",
      call: { callId: "call-1", postId: "post-7", teamSlug: "launch" },
    });
  });

  it("offers nothing when the screen already is the verb's destination", () => {
    expect(activityVerbAction({ ...call, verb: "readRecap" })).toBeNull();
    expect(activityVerbAction({ ...call, postId: null })).toBeNull();
    expect(activityVerbAction({ ...CHAT_MESSAGE, subjectKind: "dm", verb: "join" })).toBeNull();
  });
});

describe("focusedActivityEntry", () => {
  const conversation: ActivityEntry = {
    ...CHAT_MESSAGE,
    subjectKind: "conversation",
    subjectId: "post-7",
    postId: "post-7",
    target: "reply-latest",
  };

  it("opens the source at the message the link cites", () => {
    const focused = focusedActivityEntry(conversation, {
      _tag: "stream",
      position: { streamKind: "conversation", streamId: "post-7", key: "01JEVENT" },
      target: "reply-cited",
    });

    expect(routeOf(focused)).toEqual({
      pathname: "/conversation/[id]",
      params: { id: "post-7", replyId: "reply-cited", activity: "item-2" },
    });
    expect(
      routeOf(
        focusedActivityEntry(
          { ...CHAT_MESSAGE, circle: { ...CIRCLE, chat: false } },
          { _tag: "occurrence", occurrenceKey: "mention:message-2", target: "message-2" },
        ),
      ),
    ).toEqual({
      pathname: "/circle/[slug]",
      params: { slug: "launch", message: "message-2", activity: "item-2" },
    });
  });

  it("opens the source at the top when the cited occurrence has no message", () => {
    expect(
      routeOf(
        focusedActivityEntry(conversation, { _tag: "occurrence", occurrenceKey: "status:c-1" }),
      ),
    ).toEqual({ pathname: "/conversation/[id]", params: { id: "post-7", activity: "item-2" } });
  });

  it("keeps the row's own target without a focus", () => {
    expect(focusedActivityEntry(conversation, null)).toBe(conversation);
  });
});
