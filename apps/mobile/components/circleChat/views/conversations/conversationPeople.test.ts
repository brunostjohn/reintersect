/// <reference types="jest" />

import { deterministicUlid } from "@reintersect/database/ulid";
import { readStateOf } from "@/components/circlesAll/circleStateFixtures";
import {
  CONVERSATIONS_PERSON_FILTER_LIMIT,
  chatReadAt,
  conversationsPeople,
  pickConversationsPeople,
} from "./conversationPeople";

jest.mock("@reintersect/zero/helpers", () =>
  jest.requireActual("@/components/chat/model/jestMocks").zeroHelpersMock(),
);

const member = (memberId: string, name: string) => ({
  memberId,
  member: { user: { id: `user-${memberId}`, name, firstName: name.split(" ")[0] ?? name } },
  ...readStateOf({ id: `tm-${memberId}` }),
});

describe("conversationsPeople", () => {
  it("puts the viewer first as You, then everyone else by name, once each", () => {
    const people = conversationsPeople({
      viewerId: "member-kai",
      members: [
        member("member-theo", "Theo Lindqvist"),
        member("member-kai", "Kai Brennan"),
        member("member-ada", "Ada Okafor"),
        member("member-theo", "Theo Lindqvist"),
      ],
    });

    expect(people.map(({ memberId, name }) => [memberId, name])).toEqual([
      ["member-kai", "You"],
      ["member-ada", "Ada Okafor"],
      ["member-theo", "Theo Lindqvist"],
    ]);
  });

  it("puts the most recently active members before quieter ones, then the rest by name", () => {
    const at = Date.parse("2026-10-09T09:00:00.000Z");
    const people = conversationsPeople({
      viewerId: "member-kai",
      members: [
        member("member-zed", "Zed Quiet"),
        { ...member("member-theo", "Theo Lindqvist"), lastVisitedAt: at - 60_000 },
        {
          ...member("member-ada", "Ada Okafor"),
          ...readStateOf({ id: "tm-ada", chatReadEntryId: deterministicUlid(at, "read") }),
        },
        member("member-bea", "Bea Quiet"),
      ],
    });

    expect(people.map(({ memberId }) => memberId)).toEqual([
      "member-ada",
      "member-theo",
      "member-bea",
      "member-zed",
    ]);
  });
});

describe("pickConversationsPeople", () => {
  const crowd = conversationsPeople({
    viewerId: "member-0",
    members: Array.from({ length: 300 }, (_, index) =>
      member(`member-${index}`, `Person ${String(index).padStart(3, "0")}`),
    ),
  });
  const outsider = { memberId: "member-x", name: "Xavier Outside", user: null };

  it("shows the top people before a search", () => {
    const picked = pickConversationsPeople({
      top: crowd,
      found: [],
      query: "",
      selected: undefined,
    });

    expect(picked).toHaveLength(CONVERSATIONS_PERSON_FILTER_LIMIT);
    expect(picked[0]?.name).toBe("You");
  });

  it("keeps the selected person in view when they fall outside the top", () => {
    const picked = pickConversationsPeople({
      top: crowd,
      found: [],
      query: "",
      selected: outsider,
    });

    expect(picked).toHaveLength(CONVERSATIONS_PERSON_FILTER_LIMIT + 1);
    expect(picked.at(-1)?.memberId).toBe("member-x");
  });

  it("doesn't repeat a selected person who is already in the top", () => {
    const top = crowd.slice(0, 3);

    expect(pickConversationsPeople({ top, found: [], query: "", selected: top[1] })).toEqual(top);
  });

  it("shows the server's matches once searching, prefix matches first", () => {
    const found = conversationsPeople({
      viewerId: "member-kai",
      members: [member("member-ann", "Joanna Ruiz"), member("member-anna", "Anna Berg")],
    });

    expect(
      pickConversationsPeople({ top: crowd, found, query: " ANN ", selected: outsider }).map(
        ({ memberId }) => memberId,
      ),
    ).toEqual(["member-anna", "member-ann"]);
    expect(
      pickConversationsPeople({ top: crowd, found: [], query: "nobody", selected: undefined }),
    ).toEqual([]);
  });

  it("keeps a match the server found by email even though the name doesn't contain the term", () => {
    const found = conversationsPeople({
      viewerId: "member-kai",
      members: [member("member-ada", "Ada Okafor")],
    });

    expect(
      pickConversationsPeople({ top: [], found, query: "ada@example.com", selected: undefined }),
    ).toHaveLength(1);
  });
});

describe("chatReadAt", () => {
  it("reads the time out of the stream watermark", () => {
    const at = Date.parse("2026-10-09T09:00:00.000Z");

    expect(chatReadAt(deterministicUlid(at, "watermark"))).toBe(at);
  });

  it("has no watermark for a member who never read the chat or a malformed id", () => {
    expect(chatReadAt(null)).toBeNull();
    expect(chatReadAt(undefined)).toBeNull();
    expect(chatReadAt("e0000000000.m1")).toBeNull();
  });
});
