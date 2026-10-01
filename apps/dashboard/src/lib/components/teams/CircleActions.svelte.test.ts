import { cleanup, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CircleActionsTest from "./CircleActions.test.svelte";

const circle = vi.hoisted(() => ({ id: "team-1", visibility: "private" as "private" | "public" }));

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/state", () => ({ page: { url: new URL("https://app.test/circles/product") } }));

vi.mock("@reintersect/zero-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero-svelte")>()),
  usePrefetch: vi.fn(),
}));

vi.mock("@reintersect/zero", () => ({
  queries: { circles: { thisCircle: (args: unknown) => ({ name: "circles.thisCircle", args }) } },
  mutators: { teamMember: { setNotificationMode: (args: unknown) => ({ args }) } },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: () => ({ current: circle }),
  useZeroMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));

vi.mock("$lib/hooks", () => ({
  useAgentMemoryFeature: () => ({ current: true }),
  useCirclePermissions: () => ({ hasRole: () => true }),
}));

vi.mock("$lib/prefetches/useOrgMembersPrefetchIntent.svelte", () => ({
  useOrgMembersPrefetchIntent: () => ({ active: false, attach: () => () => undefined }),
}));

vi.mock("$lib/components/favourites/useFavourites.svelte", () => ({
  useFavourites: () => ({
    isFavourited: () => false,
    isTogglePending: () => false,
    canMove: () => false,
    toggle: vi.fn(),
    move: vi.fn(),
  }),
}));

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  circle.visibility = "private";
});

describe("CircleActions", () => {
  it.each<"dropdown" | "contextMenu">(["dropdown", "contextMenu"])(
    "offers no memory entry in the %s while the memory feature is on",
    async (menu) => {
      render(CircleActionsTest, { props: { menu } });

      expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
      expect(menuItem("Edit circle")).toBeTruthy();
      expect(menuItem("Add members")).toBeTruthy();
      expect(menuItem("Leave circle")).toBeTruthy();
      expect(menuItem("Circle memory")).toBeNull();
      expect(screen.queryByText("Circle memory")).toBeNull();
    },
  );
});
