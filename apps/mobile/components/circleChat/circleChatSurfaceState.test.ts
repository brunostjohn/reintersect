/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { circleChatSurfaceState, isCircleChatSurface } from "./circleChatSurfaceState";

const CHAT_CIRCLE = { kind: "chat", external: false, chatCapable: true } as const;

describe("isCircleChatSurface", () => {
  it("needs the flag, a chat circle and no other workspace in its connection", () => {
    expect(isCircleChatSurface({ flag: true, kind: "chat", chatCapable: true })).toBe(true);
    expect(isCircleChatSurface({ flag: false, kind: "chat", chatCapable: true })).toBe(false);
    expect(isCircleChatSurface({ flag: undefined, kind: "chat", chatCapable: true })).toBe(false);
    expect(isCircleChatSurface({ flag: true, kind: "posts", chatCapable: true })).toBe(false);
    expect(isCircleChatSurface({ flag: true, kind: undefined, chatCapable: true })).toBe(false);
    expect(isCircleChatSurface({ flag: true, kind: "chat", chatCapable: false })).toBe(false);
  });
});

describe("circleChatSurfaceState", () => {
  it("stays on the legacy feed while the flag is off", () => {
    expect(circleChatSurfaceState({ flag: false, circle: undefined, settled: false })).toBe(
      "legacy",
    );
    expect(circleChatSurfaceState({ flag: false, circle: CHAT_CIRCLE, settled: true })).toBe(
      "legacy",
    );
  });

  it("waits for the flag before choosing a surface", () => {
    expect(circleChatSurfaceState({ flag: undefined, circle: undefined, settled: false })).toBe(
      "pending",
    );
    expect(circleChatSurfaceState({ flag: undefined, circle: CHAT_CIRCLE, settled: true })).toBe(
      "pending",
    );
  });

  it("waits for the membership before choosing a surface", () => {
    expect(circleChatSurfaceState({ flag: true, circle: undefined, settled: false })).toBe(
      "pending",
    );
  });

  it("falls back to the legacy feed when the membership never arrives", () => {
    expect(circleChatSurfaceState({ flag: true, circle: undefined, settled: true })).toBe("legacy");
  });

  it("opens the chat from cached rows for an internal circle", () => {
    expect(circleChatSurfaceState({ flag: true, circle: CHAT_CIRCLE, settled: false })).toBe(
      "chat",
    );
  });

  it("waits for the server before opening an external circle that may be shared", () => {
    const external = { ...CHAT_CIRCLE, external: true };

    expect(circleChatSurfaceState({ flag: true, circle: external, settled: false })).toBe(
      "pending",
    );
    expect(circleChatSurfaceState({ flag: true, circle: external, settled: true })).toBe("chat");
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: { ...external, chatCapable: false },
        settled: true,
      }),
    ).toBe("legacy");
  });

  it("keeps posts-only circles on the legacy feed", () => {
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: { ...CHAT_CIRCLE, kind: "posts" },
        settled: true,
      }),
    ).toBe("legacy");
  });

  it("opens a posts circle's feed without waiting for the server", () => {
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: { ...CHAT_CIRCLE, kind: "posts", external: true },
        settled: false,
      }),
    ).toBe("legacy");
  });

  it("opens the feed from a listed posts circle before the membership or flag arrives", () => {
    expect(
      circleChatSurfaceState({
        flag: undefined,
        circle: undefined,
        listedKind: "posts",
        settled: false,
      }),
    ).toBe("legacy");
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: undefined,
        listedKind: "posts",
        settled: false,
      }),
    ).toBe("legacy");
  });

  it("waits for the membership when the listed circle is a chat", () => {
    expect(
      circleChatSurfaceState({ flag: true, circle: undefined, listedKind: "chat", settled: false }),
    ).toBe("pending");
  });

  it("prefers the membership's kind over the listed one", () => {
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: CHAT_CIRCLE,
        listedKind: "posts",
        settled: false,
      }),
    ).toBe("chat");
  });
});
