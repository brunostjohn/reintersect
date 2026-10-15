import { CIRCLE_MEMBERS_PAGE_SIZE, getCircleMembersPageQuery } from "@reintersect/zero";
import { cleanup, render, screen, within } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CircleSettingsOverview from "./CircleSettingsOverview.svelte";

interface NamedQuery {
  query: { queryName: string };
  args: unknown;
}

const fake = vi.hoisted(() => ({
  pageLength: 2,
  joinedAt: 1 as number | null,
  stale: false,
  complete: true,
  queries: [] as NamedQuery[],
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (getQuery: () => NamedQuery | undefined) => {
    const query = getQuery();
    if (query) fake.queries.push(query);

    if (query?.query.queryName === "circles.findBySlug") {
      return {
        stale: false,
        complete: true,
        current: { id: "circle-1", slug: "design", name: "Design", visibility: "public" },
      };
    }
    if (query?.query.queryName === "circles.memberPage") {
      return {
        stale: fake.stale,
        complete: fake.complete,
        current: Array.from({ length: fake.pageLength }, (_, id) => ({ id, joinedAt: 1 })),
      };
    }

    return { stale: false, complete: true, current: [] };
  },
}));
vi.mock("$lib/hooks", () => ({
  useCirclePermissions: () => ({
    query: {
      stale: false,
      complete: true,
      current: { teamId: "circle-1", role: "member", joinedAt: fake.joinedAt },
    },
    hasRole: () => false,
  }),
  useAgentMemoryFeature: () => ({ current: false }),
  useMemoryExtrasFeature: () => ({ current: false }),
}));
vi.mock("@reintersect/tiptap-svelte", () => ({ useOptionalCustomEmojiAdapter: () => undefined }));
vi.mock("$lib/components/circleChat/settings", () => ({
  useCircleChatSettings: () => ({ state: "posts" }),
}));
vi.mock("$lib/components/connect/useConnectFlag.svelte", () => ({
  useConnectFlag: () => ({ flagValue: false }),
}));
vi.mock("$lib/prefetches/settings/useSettingsRoutePrefetch.svelte", () => ({
  useSettingsRoutePrefetch: vi.fn(),
}));
vi.mock("$lib/components/ui/settings/settingsNavigation", () => ({
  navigateWithinSettings: vi.fn(),
}));
vi.mock("./CircleSettingsDangerZone.svelte", () => ({ default: vi.fn() }));

beforeEach(() => {
  fake.pageLength = 2;
  fake.joinedAt = 1;
  fake.stale = false;
  fake.complete = true;
  fake.queries.length = 0;
});
afterEach(cleanup);

const membersRow = () => within(screen.getByRole("link", { name: /^Members/ }));

describe("circle overview member count", () => {
  it.each([
    [0, "1"],
    [2, "3"],
    [49, "50"],
    [50, "50+"],
  ])("renders %s other members as %s including the joined self row", (length, count) => {
    fake.pageLength = Number(length);
    render(CircleSettingsOverview, { slug: "design" });

    expect(membersRow().getByText(String(count))).toBeDefined();
    expect(
      fake.queries.find((query) => query.query.queryName === "circles.memberPage")?.args,
    ).toEqual(
      getCircleMembersPageQuery({
        circleSlug: "design",
        excludeSelf: true,
        dir: "backward",
        limit: CIRCLE_MEMBERS_PAGE_SIZE,
        start: null,
      }).args,
    );
    expect(fake.queries.some((query) => query.query.queryName === "circles.members")).toBe(false);
  });

  it("does not count an unjoined self row", () => {
    fake.joinedAt = null;
    render(CircleSettingsOverview, { slug: "design" });

    expect(membersRow().getByText("2")).toBeDefined();
  });

  it.each(["stale", "loading"])("hides the count while the page is %s", (state) => {
    fake.stale = state === "stale";
    fake.complete = state !== "loading";
    render(CircleSettingsOverview, { slug: "design" });

    expect(membersRow().queryByText("3")).toBeNull();
  });
});
