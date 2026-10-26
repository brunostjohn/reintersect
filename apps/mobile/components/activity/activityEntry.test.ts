/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityItemSource } from "./activityEntry";
import {
  activityEntryNamedBySubject,
  activityEntryOf,
  isOwnPromiseItem,
  namesCircleBesideTitle,
} from "./activityEntry";

jest.mock("@reintersect/database/circleChat", () =>
  jest.requireActual("../../../../packages/database/src/circleChat/connected"),
);

const ROW: ActivityItemSource = {
  id: "item-1",
  subjectKind: "conversation",
  subjectId: "post-1",
  reason: "waitingOnYou",
  postId: "post-1",
  title: null,
  titleByMachine: true,
  primaryVerb: "reply",
  target: "reply-9",
  unread: true,
  hasOpenRequest: true,
  summary: "Ada asked about the enterprise tier.",
  lastEventAt: 2000,
  reasonActor: { id: "member-ada", user: { firstName: "Ada", lastName: "Byrne", image: null } },
  circle: { id: "circle-1", name: "Backend", emoji: "🛠️", slug: "backend" },
  card: {
    titleText: "Public API rate limits",
    phase: "waiting",
    engaged: true,
    circleStatus: null,
  },
};

describe("activityEntryOf", () => {
  it("reads what each open request asks for, and nothing from a malformed list", () => {
    expect(
      activityEntryOf({
        ...ROW,
        openRequests: [
          { identity: "a", mode: "exact", verb: "reply" },
          { identity: "b", mode: "exact", verb: null },
        ],
      }).requestVerbs,
    ).toEqual(["reply", null]);
    expect(activityEntryOf({ ...ROW, openRequests: "broken" }).requestVerbs).toEqual([]);
    expect(activityEntryOf(ROW).requestVerbs).toEqual([]);
  });

  it("carries read state, the open request, the summary and visibility", () => {
    expect(activityEntryOf(ROW)).toMatchObject({
      unread: true,
      needsYou: true,
      summary: "Ada asked about the enterprise tier.",
      unavailable: false,
      deleted: false,
    });
    expect(activityEntryOf({ ...ROW, summary: " ", unavailableAt: 5, deletedAt: 6 })).toMatchObject(
      { summary: null, unavailable: true, deleted: true },
    );
  });

  it("names the actor, the circle and the conversation phase", () => {
    expect(activityEntryOf(ROW)).toMatchObject({
      actor: { id: "member-ada", name: "Ada Byrne", firstName: "Ada", image: null },
      agentKind: null,
      circle: { id: "circle-1", name: "Backend", emoji: "🛠️", slug: "backend", chat: true },
      phase: "waiting",
      verb: "reply",
      target: "reply-9",
    });
  });

  it("leaves the phase out until the conversation is engaged", () => {
    const fresh = (engaged: boolean) =>
      activityEntryOf({
        ...ROW,
        card: {
          titleText: "Flaky checkout test",
          phase: "discussing",
          engaged,
          circleStatus: null,
        },
      }).phase;

    expect(fresh(false)).toBeNull();
    expect(fresh(true)).toBe("discussing");
  });

  it("falls back to the card title when the item has none", () => {
    expect(activityEntryOf(ROW).title).toBe("Public API rate limits");
    expect(activityEntryOf({ ...ROW, title: "Pinned title" }).title).toBe("Pinned title");
  });

  it("leaves the actor out when the member has no visible name", () => {
    const entry = activityEntryOf({
      ...ROW,
      reasonActor: { id: "member-ghost", user: { firstName: "", lastName: null } },
    });

    expect(entry.actor).toBeNull();
  });

  it("carries the agent kind of an agent chat", () => {
    const entry = activityEntryOf({
      ...ROW,
      subjectKind: "agentChat",
      subjectId: "chat-1",
      agentKind: "codex",
    });

    expect(entry.agentKind).toBe("codex");
  });

  it("keeps circle, card and actor empty for a direct message", () => {
    const entry = activityEntryOf({
      ...ROW,
      subjectKind: "dm",
      subjectId: "member-ada",
      postId: null,
      circle: null,
      card: null,
      reasonActor: null,
    });

    expect(entry).toMatchObject({ circle: null, phase: null, actor: null, title: null });
  });
});

const PRODUCT = { id: "circle-2", name: "Launch-week tangle", emoji: "🚀", slug: "launch" };

const CHAT_MESSAGE: ActivityItemSource = {
  ...ROW,
  id: "item-2",
  subjectKind: "chatMessage",
  subjectId: "message-1",
  reason: "repliedToYou",
  postId: null,
  title: "",
  titleByMachine: false,
  target: "message-1",
  circle: null,
  card: null,
};

describe("activityEntryOf for a chat message", () => {
  it("is titled by its circle while the message isn't filed", () => {
    const entry = activityEntryOf({
      ...CHAT_MESSAGE,
      message: { postId: null, team: PRODUCT, post: null },
    });

    expect(entry).toMatchObject({
      circle: PRODUCT,
      postId: null,
      phase: null,
      title: "Launch-week tangle",
      titleByMachine: false,
    });
    expect(namesCircleBesideTitle(entry)).toBe(false);
  });

  it("takes the title, phase and conversation of where the message is filed now", () => {
    const entry = activityEntryOf({
      ...CHAT_MESSAGE,
      message: { postId: "post-7", team: PRODUCT, post: { team: PRODUCT } },
      relatedCard: {
        titleText: "Weekly planning call moved to Tuesday at 10am",
        titleSource: "machine",
        phase: "discussing",
        engaged: true,
        circleStatus: null,
      },
    });

    expect(entry).toMatchObject({
      circle: PRODUCT,
      postId: "post-7",
      phase: "discussing",
      title: "Weekly planning call moved to Tuesday at 10am",
      titleByMachine: true,
    });
    expect(namesCircleBesideTitle(entry)).toBe(true);
  });

  it("reads the item's own card while the message sits in the item's conversation", () => {
    const entry = activityEntryOf({
      ...CHAT_MESSAGE,
      postId: "post-7",
      card: {
        titleText: "Pricing page copy",
        titleSource: "human",
        phase: "agreed",
        engaged: true,
      },
      message: { postId: "post-7", team: PRODUCT, post: { team: PRODUCT } },
    });

    expect(entry).toMatchObject({
      postId: "post-7",
      phase: "agreed",
      title: "Pricing page copy",
      titleByMachine: false,
    });
  });

  it("ignores the item's card once the message is filed into another conversation", () => {
    const entry = activityEntryOf({
      ...CHAT_MESSAGE,
      postId: "post-1",
      card: {
        titleText: "Pricing page copy",
        titleSource: "human",
        phase: "agreed",
        engaged: true,
      },
      message: { postId: "post-7", team: PRODUCT, post: { team: PRODUCT } },
    });

    expect(entry).toMatchObject({ postId: "post-7", title: "Launch-week tangle" });
  });

  it("uses the circle stored on the item when the message can't be read", () => {
    const entry = activityEntryOf({ ...CHAT_MESSAGE, circle: PRODUCT, message: null });

    expect(entry).toMatchObject({ circle: PRODUCT, postId: null, title: "Launch-week tangle" });
  });

  it("has no title only when neither the message nor a circle is known", () => {
    expect(activityEntryOf({ ...CHAT_MESSAGE, message: null }).title).toBeNull();
  });

  it("follows a message back out of a conversation", () => {
    const entry = activityEntryOf({
      ...CHAT_MESSAGE,
      postId: "post-stale",
      message: { postId: null, team: PRODUCT, post: null },
    });

    expect(entry.postId).toBeNull();
  });
});

describe("activityEntryOf titles", () => {
  it("treats an empty stored title as missing", () => {
    expect(activityEntryOf({ ...ROW, title: "" }).title).toBe("Public API rate limits");
  });
});

describe("activityEntryOf circles", () => {
  const BACKEND = { id: "circle-1", name: "Backend", emoji: "🛠️", slug: "backend" };

  it("knows a posts-only circle has no chat", () => {
    const postsOnly = activityEntryOf({ ...ROW, circle: { ...BACKEND, kind: "posts" } });
    const chat = activityEntryOf({ ...ROW, circle: { ...BACKEND, kind: "chat" } });

    expect(postsOnly.circle?.chat).toBe(false);
    expect(chat.circle?.chat).toBe(true);
  });

  const connectedTo = (partner: { readonly kind: string; readonly chatChannelKind?: string }) => ({
    ...BACKEND,
    kind: "chat",
    connectPeer: {
      id: "peer-own",
      connection: {
        peers: [
          { id: "peer-own", kind: "reintersect", status: "active" },
          { id: "peer-partner", status: "active", ...partner },
        ],
      },
    },
  });

  it("knows a circle shared live with another workspace has chat", () => {
    const connected = connectedTo({ kind: "reintersect" });

    expect(activityEntryOf({ ...ROW, circle: connected }).circle?.chat).toBe(true);
  });

  it("knows a circle connected to a Discord forum has no chat", () => {
    const connected = connectedTo({ kind: "discord", chatChannelKind: "forum" });

    expect(activityEntryOf({ ...ROW, circle: connected }).circle?.chat).toBe(false);
  });
});

describe("activityEntryNamedBySubject", () => {
  const PROMISE_ROW: ActivityItemSource = {
    ...ROW,
    subjectKind: "promise",
    subjectId: "promise-1",
    reason: "promiseDue",
    postId: null,
    title: "Send the brief",
    circle: null,
    card: null,
  };

  it("uses the promise's live text, and keeps the stored title until it loads", () => {
    const entry = activityEntryOf(PROMISE_ROW);

    expect(
      activityEntryNamedBySubject(entry, { promiseText: "Send Fabia the partner brief" }).title,
    ).toBe("Send Fabia the partner brief");
    expect(activityEntryNamedBySubject(entry, {}).title).toBe("Send the brief");
  });

  it("names a move request after the conversation and its circle", () => {
    const entry = activityEntryOf({
      ...PROMISE_ROW,
      subjectKind: "moveRequest",
      subjectId: "move-1",
      reason: "moveRequested",
      title: "",
    });
    const named = activityEntryNamedBySubject(entry, {
      moveRequest: {
        title: "Postgres pool sizing",
        team: { id: "circle-1", name: "Backend", emoji: "🛠️", slug: "backend", kind: "chat" },
      },
    });

    expect(entry.title).toBeNull();
    expect(named).toMatchObject({
      title: "Postgres pool sizing",
      circle: { name: "Backend", chat: true },
    });
  });
});

describe("isOwnPromiseItem", () => {
  it("only counts promises the member made", () => {
    expect(isOwnPromiseItem({ subjectKind: "promise", reason: "promiseDue" })).toBe(true);
    expect(isOwnPromiseItem({ subjectKind: "promise", reason: "promiseOverdue" })).toBe(true);
    expect(isOwnPromiseItem({ subjectKind: "promise", reason: "promiseTheirs" })).toBe(false);
    expect(isOwnPromiseItem({ subjectKind: "conversation", reason: "promiseDue" })).toBe(false);
  });
});
