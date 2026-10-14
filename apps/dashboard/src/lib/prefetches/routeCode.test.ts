import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { preloadRouteCode } from "./routeCode";

const { preloadCode } = vi.hoisted(() => ({
  preloadCode: vi.fn<(href: string) => Promise<void>>(() => Promise.resolve()),
}));

vi.mock("$app/navigation", () => ({ preloadCode }));
vi.mock("$lib/whenIdle", () => ({
  whenIdle: (run: () => void) => {
    run();
    return () => undefined;
  },
}));

beforeEach(() => {
  preloadCode.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("loads one route's code once per session whatever its parameters", () => {
  preloadRouteCode({ route: "/settings/circle/[slug]", href: "/settings/circle/design" });
  preloadRouteCode({ route: "/settings/circle/[slug]", href: "/settings/circle/sales" });
  preloadRouteCode({ route: "/settings/profile", href: "/settings/profile" });

  expect(preloadCode.mock.calls).toEqual([["/settings/circle/design"], ["/settings/profile"]]);
});

test("tries a route again after its code failed to load", async () => {
  preloadCode.mockRejectedValueOnce(new Error("offline"));

  preloadRouteCode({ route: "/people/[id]", href: "/people/member-1" });
  await vi.waitFor(() => expect(preloadCode).toHaveBeenCalledOnce());
  await Promise.resolve();
  preloadRouteCode({ route: "/people/[id]", href: "/people/member-2" });

  expect(preloadCode.mock.calls).toEqual([["/people/member-1"], ["/people/member-2"]]);
});
