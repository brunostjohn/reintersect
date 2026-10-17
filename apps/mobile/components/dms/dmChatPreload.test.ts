/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { dmCursorOf, dmSeedPage, dmSingleMessage, preloadDmChatOpen } from "./dmChatPreload";

jest.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    DM_MESSAGES_PAGE_SIZE: 100,
    getDmMessagesPageQuery: named("people.messagesPaginated"),
    queries: {
      people: {
        person: named("people.person"),
        conversation: named("people.conversation"),
        oneSingularMessage: named("people.oneSingularMessage"),
      },
      dmExtras: {
        pairState: named("dmExtras.pairState"),
        pairPromises: named("dmExtras.pairPromises"),
        pairPromisesClosedByReintersect: named("dmExtras.pairPromisesClosedByReintersect"),
        myFollowUps: named("dmExtras.myFollowUps"),
        moveRequests: named("dmExtras.moveRequests"),
      },
    },
  };
});
jest.mock("@/components/circleChat/circleChatPreload", () => ({ CIRCLE_CHAT_PRELOAD_TTL: "2m" }));

const PARTNER = "member-kai";

const PAGE_SIZE = 100;

type Zero = Parameters<typeof preloadDmChatOpen>[0]["zero"];

const fakeZero = () => {
  const cleanups: Array<jest.Mock> = [];
  const preload = jest.fn(() => {
    const cleanup = jest.fn();
    cleanups.push(cleanup);

    return { cleanup };
  });
  const materialize = jest.fn();
  const zero = { preload, materialize } as unknown as Zero;

  return {
    zero,
    preload,
    materialize,
    cleanups,
    preloaded: () => preload.mock.calls.map((call: ReadonlyArray<unknown>) => call[0]),
  };
};

describe("preloadDmChatOpen", () => {
  it("preloads the seed page the DM window adopts as its head", () => {
    const fake = fakeZero();

    preloadDmChatOpen({ zero: fake.zero, target: PARTNER });

    expect(fake.preloaded()).toContainEqual(dmSeedPage(PARTNER));
    expect(dmSeedPage(PARTNER)).toEqual({
      name: "people.messagesPaginated",
      args: { personId: PARTNER, dir: "backward", limit: PAGE_SIZE, start: null },
    });
  });

  it("preloads no pages around the newest message, because a bottom open reads only the head", () => {
    const fake = fakeZero();

    preloadDmChatOpen({ zero: fake.zero, target: PARTNER });
    const messagePages = fake
      .preloaded()
      .filter((query) => (query as { name: string }).name === "people.messagesPaginated");

    expect(messagePages).toEqual([dmSeedPage(PARTNER)]);
    expect(fake.materialize).not.toHaveBeenCalled();
  });

  it("preloads the promise and follow-up extras the messages render under them", () => {
    const fake = fakeZero();

    preloadDmChatOpen({ zero: fake.zero, target: PARTNER });
    const names = fake.preloaded().map((query) => (query as { name: string }).name);

    expect(names).toEqual(
      expect.arrayContaining([
        "dmExtras.pairPromises",
        "dmExtras.pairPromisesClosedByReintersect",
        "dmExtras.myFollowUps",
      ]),
    );
  });

  it("returns one handle per preload so the caller releases them all", () => {
    const fake = fakeZero();

    const handles = preloadDmChatOpen({ zero: fake.zero, target: PARTNER });
    for (const { cleanup } of handles) cleanup();

    expect(handles).toHaveLength(fake.cleanups.length);
    for (const cleanup of fake.cleanups) expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("keys a page by its cursor", () => {
    expect(dmCursorOf({ id: "dm-42", createdAt: 1_760_000_042_000 })).toEqual({
      id: "dm-42",
      createdAt: 1_760_000_042_000,
    });
    expect(dmSingleMessage({ partnerId: PARTNER, id: "dm-42" })).toEqual({
      name: "people.oneSingularMessage",
      args: { id: "dm-42", personId: PARTNER },
    });
  });
});
