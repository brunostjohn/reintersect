import { describe, expect, it } from "vitest";
import {
  activeCircleChatView,
  CIRCLE_CHAT_NAV_VIEWS,
  CIRCLE_CHAT_VIEWS,
  circleChatConversationsUrlFromLegacyView,
  circleChatSurfaceState,
  circleChatViewForRoute,
  circleChatViewPath,
  isCircleChatSurface,
  isCircleConversationRoute,
  paneConversationIdFrom,
} from "./circleViews";

const CHAT_CIRCLE = { kind: "chat", external: false, chatCapable: true } as const;

describe("circleChatViewPath", () => {
  it("opens Chat at the circle root and every other view under it", () => {
    expect(
      CIRCLE_CHAT_VIEWS.map((view) => circleChatViewPath({ teamSlug: "product", view })),
    ).toEqual([
      "/circles/product",
      "/circles/product/conversations",
      "/circles/product/board",
      "/circles/product/table",
      "/circles/product/app-streams",
    ]);
  });
});

describe("circleChatConversationsUrlFromLegacyView", () => {
  it("keeps board filters, pane state and the hash while selecting Board display", () => {
    const url = new URL(
      "https://app.reintersect.com/circles/product/board?tab=needsMe&status=doing&c=post-1#reply-2",
    );

    expect(
      circleChatConversationsUrlFromLegacyView({ url, teamSlug: "product", view: "board" }),
    ).toBe(
      "/circles/product/conversations?tab=needsMe&status=doing&c=post-1&display=board#reply-2",
    );
  });

  it("keeps table filters, pane state and the hash while selecting Table display", () => {
    const url = new URL(
      "https://app.reintersect.com/circles/product/table?tab=needsMe&status=doing&c=post-1&display=board#reply-2",
    );

    expect(
      circleChatConversationsUrlFromLegacyView({ url, teamSlug: "product", view: "table" }),
    ).toBe(
      "/circles/product/conversations?tab=needsMe&status=doing&c=post-1&display=table#reply-2",
    );
  });
});

describe("circleChat navigation views", () => {
  it("keeps Board and Table routable without showing them as separate navigation items", () => {
    expect(CIRCLE_CHAT_NAV_VIEWS).toEqual(["chat", "conversations", "apps"]);
    expect(CIRCLE_CHAT_VIEWS).toContain("board");
    expect(CIRCLE_CHAT_VIEWS).toContain("table");
  });
});

describe("circleChatViewForRoute", () => {
  it.each([
    ["/(app)/circles/[slug]", "chat"],
    ["/(app)/circles/[slug]/conversations", "conversations"],
    ["/(app)/circles/[slug]/board", "board"],
    ["/(app)/circles/[slug]/table", "table"],
    ["/(app)/circles/[slug]/app-streams", "apps"],
  ])("maps %s to the %s view", (routeId, view) => {
    expect(circleChatViewForRoute(routeId)).toBe(view);
  });

  it.each(["/(app)/circles/[slug]/conversation/[id]", "/(app)/circles/[slug]/slack", null])(
    "gives %s no view of its own",
    (routeId) => {
      expect(circleChatViewForRoute(routeId)).toBeUndefined();
    },
  );
});

describe("isCircleConversationRoute", () => {
  it("recognises the canonical conversation route", () => {
    expect(isCircleConversationRoute("/(app)/circles/[slug]/conversation/[id]")).toBe(true);
  });

  it.each([
    "/(app)/circles/[slug]",
    "/(app)/circles/[slug]/conversations",
    "/(app)/circles/[slug]/conversation/[id]/call/[callId]",
    null,
  ])("leaves %s alone", (routeId) => {
    expect(isCircleConversationRoute(routeId)).toBe(false);
  });
});

describe("activeCircleChatView", () => {
  it.each([
    ["/circles/product", "chat"],
    ["/circles/product/", "chat"],
    ["/circles/product/conversation/post_1", "chat"],
    ["/circles/product/conversations", "conversations"],
    ["/circles/product/board", "conversations"],
    ["/circles/product/table", "conversations"],
    ["/circles/product/app-streams", "apps"],
  ])("marks %s as %s", (pathname, view) => {
    expect(activeCircleChatView({ pathname, teamSlug: "product" })).toBe(view);
  });

  it.each(["/circles/product-two", "/circles/product-two/board", "/people/member_1"])(
    "marks nothing for %s",
    (pathname) => {
      expect(activeCircleChatView({ pathname, teamSlug: "product" })).toBeUndefined();
    },
  );
});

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
  it("stays on the board without waiting for the circle while the flag is off", () => {
    expect(circleChatSurfaceState({ flag: false, circle: undefined, settled: false })).toBe(
      "legacy",
    );
    expect(circleChatSurfaceState({ flag: false, circle: CHAT_CIRCLE, settled: true })).toBe(
      "legacy",
    );
  });

  it("waits for the flag before choosing the surface of a chat circle", () => {
    expect(circleChatSurfaceState({ flag: undefined, circle: undefined, settled: false })).toBe(
      "pending",
    );
    expect(circleChatSurfaceState({ flag: undefined, circle: CHAT_CIRCLE, settled: true })).toBe(
      "pending",
    );
  });

  it("keeps a posts-only circle on the board without waiting for the flag", () => {
    const posts = { ...CHAT_CIRCLE, kind: "posts" } as const;

    expect(circleChatSurfaceState({ flag: undefined, circle: posts, settled: false })).toBe(
      "legacy",
    );
    expect(
      circleChatSurfaceState({
        flag: undefined,
        circle: { ...posts, external: true },
        settled: false,
      }),
    ).toBe("legacy");
  });

  it("waits for the circle row before choosing a surface", () => {
    expect(circleChatSurfaceState({ flag: true, circle: undefined, settled: false })).toBe(
      "pending",
    );
  });

  it("falls back to the board when the circle row never arrives, whatever the flag", () => {
    expect(circleChatSurfaceState({ flag: true, circle: undefined, settled: true })).toBe("legacy");
    expect(circleChatSurfaceState({ flag: undefined, circle: undefined, settled: true })).toBe(
      "legacy",
    );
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

  it("keeps posts-only circles on the board", () => {
    expect(
      circleChatSurfaceState({
        flag: true,
        circle: { ...CHAT_CIRCLE, kind: "posts" },
        settled: true,
      }),
    ).toBe("legacy");
  });
});

describe("paneConversationIdFrom", () => {
  it("reads the conversation the pane should open", () => {
    expect(paneConversationIdFrom(new URL("https://app.test/circles/product/board?c=post_1"))).toBe(
      "post_1",
    );
  });

  it("treats a missing or empty param as no pane", () => {
    expect(
      paneConversationIdFrom(new URL("https://app.test/circles/product/board")),
    ).toBeUndefined();
    expect(
      paneConversationIdFrom(new URL("https://app.test/circles/product/board?c=")),
    ).toBeUndefined();
  });
});
