/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import {
  favouriteAgentChats,
  pinnedCircles,
  pinnedEntryIds,
  pinnedPeople,
  TAB_BAR_PIN_GROUP_LIMIT,
} from "@/lib/tabBar/pins";

const team = (id: string) => ({ id, slug: `slug-${id}`, name: `Circle ${id}`, emoji: "🌀" });

describe("pinnedCircles", () => {
  it("keeps pinned memberships with a circle, in pin order", () => {
    const circles = pinnedCircles([
      { pinPosition: "a2", team: team("second") },
      { pinPosition: null, team: team("unpinned") },
      { pinPosition: "a1", team: team("first") },
      { pinPosition: "a0", team: null },
    ]);

    expect(circles.map(({ id }) => id)).toEqual(["first", "second"]);
  });

  it("caps the group at the pin limit", () => {
    const memberships = Array.from({ length: 10 }, (_, index) => ({
      pinPosition: `a${index}`,
      team: team(`c${index}`),
    }));

    expect(pinnedCircles(memberships)).toHaveLength(TAB_BAR_PIN_GROUP_LIMIT);
  });
});

describe("pinnedPeople", () => {
  it("keeps people you pinned, in pin order", () => {
    const people = pinnedPeople([
      { id: "later", pinnedBy: { position: "b" } },
      { id: "never", pinnedBy: null },
      { id: "sooner", pinnedBy: { position: "a" } },
    ]);

    expect(people.map(({ id }) => id)).toEqual(["sooner", "later"]);
  });
});

describe("favouriteAgentChats", () => {
  it("keeps favourited agent chats in favourite order and skips circles and people", () => {
    const chats = favouriteAgentChats([
      { memberAgentConversation: { id: "chat-1", title: "Plan" } },
      { memberAgentConversation: null },
      { memberAgentConversation: { id: "chat-2", title: null } },
    ]);

    expect(chats.map(({ id }) => id)).toEqual(["chat-1", "chat-2"]);
  });
});

describe("pinnedEntryIds", () => {
  it("orders circles, then people, then agent chats", () => {
    expect(
      pinnedEntryIds({
        circles: [team("c1")],
        people: [{ id: "p1" }],
        agentChats: [{ id: "a1", title: null }],
      }),
    ).toEqual(["circle:c1", "person:p1", "agentChat:a1"]);
  });
});
