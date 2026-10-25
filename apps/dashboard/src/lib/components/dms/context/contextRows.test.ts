import type { PromiseSource } from "./contextRows";
import { Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  contextAgentChat,
  contextCall,
  contextCircle,
  contextDecision,
  contextPromises,
  contextSections,
  contextStatus,
  contextWaiting,
  isContextEmpty,
  waitingSideOf,
} from "./contextRows";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$lib/components/calls/callRecord", () => ({
  callTitle: (call: { title: string | null }, conversationTitle: string) =>
    call.title ?? conversationTitle,
  plainPostTitle: (title: unknown) => (typeof title === "string" ? title : "Untitled"),
}));

const VIEWER = "member-me";

const PARTNER = "member-alex";

const PAIR = { viewerId: VIEWER, partnerId: PARTNER };

const LAUNCH = { slug: "launch", name: "Launch", emoji: "🚀" };

const waitingRow = (memberIds: ReadonlyArray<string>) => ({
  id: "post-1",
  titleText: "Pricing page copy",
  titleSource: "machine" as const,
  lastMessageAt: 1_760_000_000_000,
  team: LAUNCH,
  members: memberIds.map((memberId) => ({ memberId })),
});

const promiseRow = (
  overrides: Partial<PromiseSource> & Pick<PromiseSource, "id">,
): PromiseSource => ({
  text: "Send the shortlist",
  dueAt: null,
  createdAt: 1_760_000_000_000,
  ownerMemberId: VIEWER,
  source: "dm",
  dmMessageId: null,
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedEvidenceMessageId: null,
  closedEvidenceSource: null,
  closedKind: null,
  movedFromDueAt: null,
  movedAt: null,
  counterparts: [{ memberId: PARTNER }],
  probable: false,
  ...overrides,
});

const promisesFor = (rows: ReadonlyArray<PromiseSource>) =>
  contextPromises(rows, { ...PAIR, circleSlugs: new Map([["team-launch", "launch"]]) });

const settled = { complete: true, failed: false, hasRows: false };

const pending = { complete: false, failed: false, hasRows: false };

describe("waitingSideOf", () => {
  it("reads who of the two owes a reply and ignores everyone else", () => {
    expect(waitingSideOf([VIEWER], PAIR)).toBe("viewer");
    expect(waitingSideOf([PARTNER, "member-other"], PAIR)).toBe("partner");
    expect(waitingSideOf([PARTNER, VIEWER], PAIR)).toBe("both");
    expect(waitingSideOf(["member-other"], PAIR)).toBeNull();
    expect(waitingSideOf([], PAIR)).toBeNull();
  });
});

describe("contextWaiting", () => {
  it("links to the conversation and keeps the machine title flag", () => {
    expect(Option.getOrNull(contextWaiting(waitingRow([VIEWER]), PAIR))).toEqual({
      id: "post-1",
      title: "Pricing page copy",
      machineTitle: true,
      side: "viewer",
      circle: { name: "Launch", emoji: "🚀" },
      lastMessageAt: 1_760_000_000_000,
      href: "/circles/launch/conversation/post-1",
    });
  });

  it("drops a row that waits on neither person or has no circle", () => {
    expect(Option.isNone(contextWaiting(waitingRow([]), PAIR))).toBe(true);
    expect(Option.isNone(contextWaiting({ ...waitingRow([VIEWER]), team: undefined }, PAIR))).toBe(
      true,
    );
  });
});

describe("contextDecision", () => {
  const row = {
    id: "decision-1",
    postId: "post-9",
    titleText: "Book the terrace venue",
    createdAt: 1_760_000_000_000,
    currentForPost: { team: LAUNCH },
  };

  it("links to the conversation that holds the Decision", () => {
    expect(Option.getOrNull(contextDecision(row))).toEqual({
      id: "decision-1",
      title: "Book the terrace venue",
      circle: { name: "Launch", emoji: "🚀" },
      decidedAt: 1_760_000_000_000,
      href: "/circles/launch/conversation/post-9",
    });
  });

  it("drops a Decision whose conversation did not load", () => {
    expect(Option.isNone(contextDecision({ ...row, currentForPost: undefined }))).toBe(true);
  });
});

describe("contextAgentChat", () => {
  it("marks whose chat it is and links to it", () => {
    const row = { id: "agent-1", memberId: PARTNER, title: null, lastMessageAt: 5 };

    expect(contextAgentChat(row, VIEWER)).toEqual({
      id: "agent-1",
      title: null,
      mine: false,
      lastMessageAt: 5,
      href: "/agents/agent-1",
    });
    expect(contextAgentChat({ ...row, memberId: VIEWER }, VIEWER).mine).toBe(true);
  });
});

describe("contextCall", () => {
  const base = { id: "call-1", status: "scheduled" as const, scheduledFor: 10, postId: null };

  it("sends a call between the two to the direct call page", () => {
    expect(contextCall({ ...base, title: null }, PARTNER)).toEqual({
      id: "call-1",
      live: false,
      scheduledFor: 10,
      title: null,
      circle: null,
      href: "/people/member-alex/call/call-1",
    });
  });

  it("sends a circle call to its card and names it after the call or the conversation", () => {
    const circleCall = {
      ...base,
      status: "live" as const,
      postId: "post-9",
      team: LAUNCH,
      post: { title: "Offsite venue" },
    };

    expect(contextCall({ ...circleCall, title: "Run-through" }, PARTNER)).toMatchObject({
      live: true,
      title: "Run-through",
      circle: { name: "Launch", emoji: "🚀" },
      href: "/circles/launch/conversation/post-9?call=call-1",
    });
    expect(contextCall({ ...circleCall, title: null }, PARTNER).title).toBe("Offsite venue");
  });
});

describe("contextPromises", () => {
  it("puts the soonest due first and undated promises last, oldest first", () => {
    const rows = [
      promiseRow({ id: "undated-new", createdAt: 30 }),
      promiseRow({ id: "later", dueAt: 200 }),
      promiseRow({ id: "undated-old", createdAt: 10 }),
      promiseRow({ id: "sooner", dueAt: 100 }),
    ];

    expect(promisesFor(rows).map(({ id }) => id)).toEqual([
      "sooner",
      "later",
      "undated-old",
      "undated-new",
    ]);
  });

  it("marks the viewer's own promises", () => {
    const [mine, theirs] = promisesFor([
      promiseRow({ id: "mine", dueAt: 1 }),
      promiseRow({ id: "theirs", dueAt: 2, ownerMemberId: PARTNER }),
    ]);

    expect(mine).toMatchObject({ mine: true, owner: { isViewer: true } });
    expect(theirs).toMatchObject({ mine: false, owner: { actorId: PARTNER, isViewer: false } });
  });

  it("keeps whether a guessed voice made the promise", () => {
    const [sure, guessed] = promisesFor([
      promiseRow({ id: "sure", dueAt: 1 }),
      promiseRow({ id: "guessed", dueAt: 2, ownerMemberId: PARTNER, probable: true }),
    ]);

    expect(sure?.probable).toBe(false);
    expect(guessed).toMatchObject({ mine: false, probable: true });
  });

  it.each([
    ["a direct message", { dmMessageId: "dm-7" }, "/people/member-alex#message-dm-7"],
    [
      "a circle chat message",
      { source: "circleChat" as const, chatMessageId: "comment-3", teamId: "team-launch" },
      "/circles/launch#chat-comment-3",
    ],
    [
      "a circle call",
      { source: "call" as const, callId: "call-2", teamId: "team-launch", postId: "post-9" },
      "/circles/launch/conversation/post-9?call=call-2",
    ],
    [
      "a call between the two",
      { source: "call" as const, callId: "call-3" },
      "/people/member-alex/call/call-3/summary",
    ],
  ])("links a promise made in %s to its source", (_name, overrides, href) => {
    expect(promisesFor([promiseRow({ id: "promise-1", ...overrides })])[0]?.href).toBe(href);
  });

  it.each([
    ["a direct message that is gone", {}],
    [
      "a circle the two do not share",
      { source: "circleChat" as const, chatMessageId: "comment-3", teamId: "team-other" },
    ],
    [
      "a circle call without its conversation",
      { source: "call" as const, callId: "call-2", teamId: "team-launch" },
    ],
  ])("leaves a promise from %s without a link", (_name, overrides) => {
    expect(promisesFor([promiseRow({ id: "promise-1", ...overrides })])[0]?.href).toBeNull();
  });

  it("reads an open promise as open, with nothing from Reintersect", () => {
    expect(promisesFor([promiseRow({ id: "promise-1" })])[0]).toMatchObject({
      state: "open",
      machine: null,
      citedHref: null,
      canReopen: true,
    });
  });

  it("keeps a promise Reintersect closed in the place its due date gives it", () => {
    const rows = [
      promiseRow({ id: "later", dueAt: 300 }),
      promiseRow({
        id: "closed",
        dueAt: 200,
        status: "done",
        statusChangedAt: 250,
        statusChangedById: "reintersect",
      }),
      promiseRow({ id: "sooner", dueAt: 100 }),
    ];

    expect(promisesFor(rows).map(({ id, state }) => [id, state])).toEqual([
      ["sooner", "open"],
      ["closed", "done"],
      ["later", "open"],
    ]);
  });

  it("links the line Reintersect cited in a direct message", () => {
    const [closed] = promisesFor([
      promiseRow({
        id: "promise-1",
        ownerMemberId: PARTNER,
        counterparts: [{ memberId: VIEWER }],
        dmMessageId: "dm-7",
        status: "done",
        statusChangedAt: 250,
        statusChangedById: "reintersect",
        closedEvidenceSource: "dm",
        closedEvidenceMessageId: "dm-9",
      }),
    ]);

    expect(closed).toMatchObject({
      state: "done",
      machine: { kind: "done", at: 250, cited: { source: "dm", messageId: "dm-9" } },
      citedHref: "/people/member-alex#message-dm-9",
      canReopen: true,
    });
  });

  it("links a cited circle message through the shared circle, or not at all", () => {
    const cited = {
      source: "circleChat" as const,
      chatMessageId: "comment-3",
      status: "dropped" as const,
      statusChangedAt: 250,
      statusChangedById: "reintersect",
      closedKind: "conditional" as const,
      closedEvidenceSource: "circleChat" as const,
      closedEvidenceMessageId: "comment-8",
    };
    const [shared, elsewhere] = promisesFor([
      promiseRow({ id: "shared", teamId: "team-launch", ...cited }),
      promiseRow({ id: "elsewhere", teamId: "team-other", ...cited }),
    ]);

    expect(shared).toMatchObject({
      state: "dropped",
      machine: { kind: "removed", reason: "conditional" },
      citedHref: "/circles/launch#chat-comment-8",
    });
    expect(elsewhere?.citedHref).toBeNull();
  });

  it("reads a re-dated promise as moved and links its own line", () => {
    const [moved] = promisesFor([
      promiseRow({
        id: "promise-1",
        dueAt: 300,
        dmMessageId: "dm-7",
        movedFromDueAt: 100,
        movedAt: 50,
      }),
    ]);

    expect(moved).toMatchObject({
      state: "open",
      machine: { kind: "moved", fromDueAt: 100, at: 50 },
      citedHref: "/people/member-alex#message-dm-7",
    });
  });
});

describe("contextCircle", () => {
  it("links a circle and has no counterpart unless it is connected", () => {
    expect(contextCircle({ id: "team-launch", ...LAUNCH })).toEqual({
      id: "team-launch",
      name: "Launch",
      emoji: "🚀",
      counterpart: null,
      href: "/circles/launch",
    });
  });
});

describe("contextSections", () => {
  const empty = {
    call: undefined,
    promises: [],
    externalPromises: [],
    waiting: [],
    decisions: [],
    agentChats: [],
    circles: [],
    memories: [],
  };

  it("is empty when nothing is shared", () => {
    expect(isContextEmpty(contextSections(empty, PAIR))).toBe(true);
  });

  it("resolves a circle promise through the shared circles and skips unusable rows", () => {
    const sections = contextSections(
      {
        ...empty,
        promises: [
          promiseRow({
            id: "promise-1",
            source: "circleChat",
            chatMessageId: "comment-3",
            teamId: "team-launch",
          }),
        ],
        waiting: [
          waitingRow([PARTNER]),
          { ...waitingRow([VIEWER]), id: "post-2", team: undefined },
        ],
        circles: [{ id: "team-launch", ...LAUNCH }],
        memories: [{ id: "memory-1", text: "Alex handles venues." }],
      },
      PAIR,
    );

    expect(sections.promises[0]?.href).toBe("/circles/launch#chat-comment-3");
    expect(sections.waiting.map(({ id, side }) => [id, side])).toEqual([["post-1", "partner"]]);
    expect(sections.memories).toEqual([{ id: "memory-1", text: "Alex handles venues." }]);
    expect(sections.call).toBeNull();
    expect(isContextEmpty(sections)).toBe(false);
  });

  it("shows an outside person's open promise to either of the pair", () => {
    const sections = contextSections(
      {
        ...empty,
        externalPromises: [
          {
            id: "person-promise-1",
            personId: "person-sam",
            text: "Send the revised quote",
            dueAt: null,
            probable: true,
            person: { name: "Sam Lee" },
            owedTo: { user: { name: "Alex Kim" } },
          },
          {
            id: "person-promise-2",
            personId: "person-gone",
            text: "Share the deck",
            dueAt: null,
            probable: false,
            person: undefined,
          },
        ],
      },
      PAIR,
    );

    expect(
      sections.externalPromises.map(({ id, ownerName, owedToName, probable }) => [
        id,
        ownerName,
        owedToName,
        probable,
      ]),
    ).toEqual([["person-promise-1", "Sam Lee", "Alex Kim", true]]);
    expect(isContextEmpty(sections)).toBe(false);
  });

  it("counts a lone next call as something to show", () => {
    const sections = contextSections(
      {
        ...empty,
        call: { id: "call-1", status: "live", title: null, scheduledFor: null, postId: null },
      },
      PAIR,
    );

    expect(isContextEmpty(sections)).toBe(false);
  });
});

describe("contextStatus", () => {
  it("stays loading until something has rows or everything is complete", () => {
    expect(contextStatus([pending, pending])).toBe("loading");
    expect(contextStatus([settled, pending])).toBe("loading");
    expect(contextStatus([settled, settled])).toBe("ready");
  });

  it("shows cached rows without waiting for the server", () => {
    expect(contextStatus([pending, { ...pending, hasRows: true }])).toBe("ready");
  });

  it("reports an error over anything else", () => {
    expect(
      contextStatus([
        { ...settled, hasRows: true },
        { ...pending, failed: true },
      ]),
    ).toBe("error");
  });
});
