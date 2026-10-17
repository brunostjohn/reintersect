/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { ActivityPromiseSource } from "./activityPromise";
import {
  activityPromiseOf,
  isPromisePastDue,
  promiseClosedLabel,
  promiseDueLabel,
  promiseRecipients,
  promiseRemovalReason,
} from "./activityPromise";

jest.mock("@reintersect/effect/schema", () => ({ CIRCLE_AGENT_ACTOR_ID: "agent" }));
jest.mock("@reintersect/database/circleChat", () => ({ isChatCapableCircle: () => true }));

const ME = "member-me";

const ADA = { id: "member-ada", user: { firstName: "Ada", lastName: "Byrne", image: null } };

const PROMISE: ActivityPromiseSource = {
  id: "promise-1",
  text: "Send the partner brief",
  dueAt: null,
  ownerMemberId: ME,
  status: "open",
  statusChangedAt: null,
  statusChangedById: null,
  closedKind: null,
  source: "dm",
  dmMessageId: "dm-1",
  chatMessageId: null,
  callId: null,
  teamId: null,
  postId: null,
  pairMemberAId: ME,
  pairMemberBId: ADA.id,
  owner: { id: ME, user: { firstName: "Me", lastName: null, image: null } },
  counterparts: [{ memberId: ADA.id, member: ADA }],
  team: null,
};

const noonOn = (day: number) => new Date(2026, 9, day, 12, 0).getTime();

describe("promiseDueLabel", () => {
  const now = noonOn(13);

  it("says today, tomorrow, or the day", () => {
    expect(promiseDueLabel(null, now)).toBeNull();
    expect(promiseDueLabel(noonOn(13) + 3_600_000, now)).toBe("Due today");
    expect(promiseDueLabel(noonOn(13) - 3_600_000, now)).toBe("Was due today");
    expect(promiseDueLabel(noonOn(14), now)).toBe("Due tomorrow");
    expect(promiseDueLabel(noonOn(16), now)).toMatch(/^Due \S+/);
    expect(promiseDueLabel(noonOn(10), now)).toMatch(/^Was due \S+/);
  });

  it("knows when a promise is past due", () => {
    expect(isPromisePastDue(now - 1, now)).toBe(true);
    expect(isPromisePastDue(now + 1, now)).toBe(false);
    expect(isPromisePastDue(null, now)).toBe(false);
  });
});

describe("activityPromiseOf", () => {
  it("is mine, open, and points back at the direct message it came from", () => {
    expect(activityPromiseOf(PROMISE, ME)).toMatchObject({
      state: "open",
      mine: true,
      to: [{ id: ADA.id, firstName: "Ada" }],
      href: { pathname: "/person/[id]", params: { id: ADA.id, message: "dm-1" } },
      closedByReintersect: null,
    });
  });

  it("points at the circle chat message or the call it came from", () => {
    expect(
      activityPromiseOf(
        { ...PROMISE, source: "circleChat", chatMessageId: "chat-1", team: { slug: "launch" } },
        ME,
      ).href,
    ).toEqual({ pathname: "/circle/[slug]", params: { slug: "launch", message: "chat-1" } });
    expect(activityPromiseOf({ ...PROMISE, source: "call", callId: "call-1" }, ME).href).toEqual({
      pathname: "/call/[callId]/summary",
      params: { callId: "call-1" },
    });
    expect(
      activityPromiseOf(
        { ...PROMISE, source: "call", callId: "call-1", teamId: "team-1", postId: "post-1" },
        ME,
      ).href,
    ).toEqual({ pathname: "/conversation/[id]", params: { id: "post-1", call: "call-1" } });
  });

  it("knows when Reintersect closed it, and why", () => {
    const removed = activityPromiseOf(
      {
        ...PROMISE,
        status: "dropped",
        statusChangedAt: 5,
        statusChangedById: "agent",
        closedKind: "joke",
      },
      ME,
    );

    expect(removed.state).toBe("dropped");
    expect(removed.closedByReintersect).toEqual({ kind: "removed", at: 5, reason: "joke" });
    expect(promiseClosedLabel({ kind: "done", at: 5 })).toBe("Reintersect marked this done");
    expect(promiseRemovalReason("joke")).toBe("It read as a joke.");
    expect(promiseRemovalReason(null)).toBe("It didn't read as a promise.");
    expect(
      activityPromiseOf(
        { ...PROMISE, status: "done", statusChangedAt: 5, statusChangedById: ME },
        ME,
      ).closedByReintersect,
    ).toBeNull();
  });
});

describe("promiseRecipients", () => {
  it("lists first names", () => {
    expect(promiseRecipients([{ id: "a", name: "Ada Byrne", firstName: "Ada", image: null }])).toBe(
      "Ada",
    );
  });
});
