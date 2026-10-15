import { cleanup, render, screen, waitFor } from "@testing-library/svelte";
import { createRawSnippet } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Layout from "./+layout.svelte";

const fake = vi.hoisted(() => ({
  role: "member" as string | undefined,
  route: "/(app)/settings/circle/[slug]/members",
  external: false,
  stale: false,
  complete: true,
  prefetches: [] as Array<() => { queries: unknown }>,
  goto: vi.fn(),
}));

vi.mock("$app/navigation", () => ({ goto: fake.goto }));
vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));
vi.mock("$app/state", () => ({
  page: {
    route: {
      get id() {
        return fake.route;
      },
    },
    state: {},
  },
}));
vi.mock("@reintersect/zero", () => ({
  CIRCLE_MEMBERS_PAGE_SIZE: 50,
  getCircleMembersPageQuery: (args: unknown) => args,
  queries: { circles: { findBySlug: () => "circle", myCircles: () => "sidebar" } },
}));
vi.mock("@reintersect/zero-svelte", () => ({
  usePrefetch: (getOptions: () => { queries: unknown }) => fake.prefetches.push(getOptions),
}));
vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => string) => ({
    stale: false,
    complete: true,
    current:
      query() === "circle" ? { id: "circle-1", slug: "design", external: fake.external } : [],
  }),
}));
vi.mock("$lib/hooks", () => ({
  useCirclePermissions: () => ({
    query: {
      stale: fake.stale,
      complete: fake.complete,
      current: fake.role ? { teamId: "circle-1", role: fake.role } : undefined,
    },
  }),
}));
vi.mock("$lib/hooks/useCircleChatFlag.svelte", () => ({
  useCircleChatFlag: () => ({ flagValue: true }),
}));
vi.mock("$lib/stores/appStartup.svelte", () => ({ useAppStartupReady: vi.fn() }));
vi.mock("$lib/components/ui/settings/parts/circle", () => ({ CircleSettingsSkeleton: vi.fn() }));

const renderLayout = () =>
  render(Layout, {
    params: { slug: "design" },
    data: { slug: "design" },
    children: createRawSnippet(() => ({ render: () => "<p>Member directory</p>" })),
  });

beforeEach(() => {
  fake.role = "member";
  fake.route = "/(app)/settings/circle/[slug]/members";
  fake.external = false;
  fake.stale = false;
  fake.complete = true;
  fake.prefetches.length = 0;
  fake.goto.mockClear();
});

afterEach(cleanup);

describe("circle settings member access", () => {
  it.each([false, true])("lets a normal member open the directory (external: %s)", (external) => {
    fake.external = external;
    renderLayout();

    expect(screen.getByText("Member directory")).toBeDefined();
    expect(fake.goto).not.toHaveBeenCalled();
  });

  it.each(["general", "access", "connections", "webhooks"])(
    "keeps %s restricted to admins",
    async (section) => {
      fake.route = `/(app)/settings/circle/[slug]/${section}`;
      renderLayout();

      expect(screen.queryByText("Member directory")).toBeNull();
      expect(fake.prefetches[0]?.().queries).toBeUndefined();
      await waitFor(() =>
        expect(fake.goto).toHaveBeenCalledWith("/circles/design", expect.anything()),
      );
    },
  );

  it("rejects someone without circle membership", async () => {
    fake.role = undefined;
    renderLayout();

    expect(screen.queryByText("Member directory")).toBeNull();
    await waitFor(() => expect(fake.goto).toHaveBeenCalled());
  });

  it("preserves admin access", () => {
    fake.role = "admin";
    fake.route = "/(app)/settings/circle/[slug]/access";
    renderLayout();

    expect(screen.getByText("Member directory")).toBeDefined();
  });
});

describe("circle settings member preload", () => {
  it.each([
    "",
    "/members",
    "/memory",
    "/emoji",
    "/notifications",
    "/statuses",
    "/general",
    "/access",
    "/connections",
    "/webhooks",
    "/integrations",
  ])("warms the first member page on authorized entry to %s", (suffix) => {
    fake.role = "admin";
    fake.route = `/(app)/settings/circle/[slug]${suffix}`;
    renderLayout();

    expect(fake.prefetches.map((read) => read().queries)).toEqual([
      {
        circleSlug: "design",
        excludeSelf: true,
        dir: "backward",
        limit: 50,
        start: null,
      },
    ]);
  });

  it.each(["stale", "loading"])("does not warm while membership is %s", (state) => {
    fake.stale = state === "stale";
    fake.complete = state !== "loading";
    renderLayout();

    expect(fake.prefetches[0]?.().queries).toBeUndefined();
  });
});
