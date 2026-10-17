/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import {
  circleChatSettingsState,
  circleKindEditable,
  circleKindOptions,
} from "./circleChatSettingsState";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/circleChat"),
);

const CHAT_TEAM = { kind: "chat", chatCapable: true } as const;
const POSTS_TEAM = { kind: "posts", chatCapable: true } as const;

describe("circleChatSettingsState", () => {
  it("waits for the flag and the membership before choosing", () => {
    expect(circleChatSettingsState({ flag: undefined, team: CHAT_TEAM, settled: true })).toBe(
      "pending",
    );
    expect(circleChatSettingsState({ flag: true, team: undefined, settled: false })).toBe(
      "pending",
    );
  });

  it("has nothing to offer while the flag is off or the circle can't be a chat", () => {
    expect(circleChatSettingsState({ flag: false, team: CHAT_TEAM, settled: true })).toBe(
      "unavailable",
    );
    expect(circleChatSettingsState({ flag: true, team: undefined, settled: true })).toBe(
      "unavailable",
    );
    expect(
      circleChatSettingsState({
        flag: true,
        team: { kind: "chat", chatCapable: false },
        settled: true,
      }),
    ).toBe("unavailable");
  });

  it("follows the circle's kind once it can be a chat", () => {
    expect(circleChatSettingsState({ flag: true, team: CHAT_TEAM, settled: true })).toBe("chat");
    expect(circleChatSettingsState({ flag: true, team: POSTS_TEAM, settled: true })).toBe("posts");
  });
});

describe("circleKindEditable", () => {
  it("shows the switch for chat-capable circles and for circles a connection locks", () => {
    expect(circleKindEditable({ state: "chat", kindLock: undefined })).toBe(true);
    expect(circleKindEditable({ state: "posts", kindLock: undefined })).toBe(true);
    expect(circleKindEditable({ state: "unavailable", kindLock: "posts" })).toBe(true);
    expect(circleKindEditable({ state: "unavailable", kindLock: undefined })).toBe(false);
    expect(circleKindEditable({ state: "pending", kindLock: undefined })).toBe(false);
  });
});

describe("circleKindOptions", () => {
  it("offers both kinds when nothing locks the circle", () => {
    expect(circleKindOptions({ kind: "chat", lockedKind: undefined })).toEqual([
      { kind: "chat", selected: true, blocked: false, lockedKind: undefined },
      { kind: "posts", selected: false, blocked: false, lockedKind: undefined },
    ]);
  });

  it("blocks the other kind and explains the lock on it", () => {
    expect(circleKindOptions({ kind: "chat", lockedKind: "chat" })).toEqual([
      { kind: "chat", selected: true, blocked: false, lockedKind: undefined },
      { kind: "posts", selected: false, blocked: true, lockedKind: "chat" },
    ]);
    expect(circleKindOptions({ kind: "posts", lockedKind: "posts" })).toEqual([
      { kind: "chat", selected: false, blocked: true, lockedKind: "posts" },
      { kind: "posts", selected: true, blocked: false, lockedKind: undefined },
    ]);
  });
});
