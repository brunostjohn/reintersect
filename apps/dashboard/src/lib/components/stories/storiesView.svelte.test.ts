import { Option } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  resolveStoriesView,
  STORIES_TIMELINE_MIN_WIDTH_PX,
  storiesViewForWidth,
  storiesViewFrom,
  storiesViewStorageKey,
  useStoriesView,
  withStoriesView,
} from "./storiesView.svelte";

const mocks = vi.hoisted(() => ({
  capture: vi.fn(),
  goto: vi.fn(),
  userId: "user_kai",
}));

const live = $state({ url: new URL("https://app.reintersect.com/stories"), width: 0 });

vi.mock("$app/navigation", () => ({ goto: mocks.goto }));
vi.mock("$app/state", () => ({
  page: {
    get url() {
      return live.url;
    },
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));
vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ userId: mocks.userId }),
}));

const forUser = (userId: string) => {
  mocks.userId = userId;

  return useStoriesView(() => live.width);
};

const at = (search: string) => new URL(`https://app.reintersect.com/stories${search}`);

describe("storiesViewStorageKey", () => {
  it("keeps its own per-user key", () => {
    expect(storiesViewStorageKey("user_kai")).toBe(
      "reintersect::preferences::stories-view::user_kai",
    );
  });
});

describe("storiesViewFrom", () => {
  it("reads a known view and ignores anything else", () => {
    expect(storiesViewFrom(at("?view=list").searchParams)).toEqual(Option.some("list"));
    expect(storiesViewFrom(at("?view=timeline").searchParams)).toEqual(Option.some("timeline"));
    expect(storiesViewFrom(at("?view=board").searchParams)).toEqual(Option.none());
    expect(storiesViewFrom(at("").searchParams)).toEqual(Option.none());
  });
});

describe("withStoriesView", () => {
  it("sets the view and drops the hash while keeping other params", () => {
    expect(withStoriesView(at("?q=mobile#top"), "list").toString()).toBe(
      "https://app.reintersect.com/stories?q=mobile&view=list",
    );
  });
});

describe("storiesViewForWidth", () => {
  it("waits for a measured width, then picks the timeline from 48rem", () => {
    expect(storiesViewForWidth(0)).toEqual(Option.none());
    expect(storiesViewForWidth(STORIES_TIMELINE_MIN_WIDTH_PX - 1)).toEqual(Option.some("list"));
    expect(storiesViewForWidth(STORIES_TIMELINE_MIN_WIDTH_PX)).toEqual(Option.some("timeline"));
  });
});

describe("resolveStoriesView", () => {
  const fallback = () => Option.some("timeline" as const);

  it("prefers the URL, then the saved choice, then the width", () => {
    expect(
      resolveStoriesView({ param: Option.some("list"), saved: Option.some("timeline"), fallback }),
    ).toEqual(Option.some("list"));
    expect(
      resolveStoriesView({ param: Option.none(), saved: Option.some("list"), fallback }),
    ).toEqual(Option.some("list"));
    expect(resolveStoriesView({ param: Option.none(), saved: Option.none(), fallback })).toEqual(
      Option.some("timeline"),
    );
  });

  it("never asks for the width when the URL or a saved choice answers", () => {
    const widthFallback = vi.fn(() => Option.some("timeline" as const));

    resolveStoriesView({
      param: Option.none(),
      saved: Option.some("list"),
      fallback: widthFallback,
    });

    expect(widthFallback).not.toHaveBeenCalled();
  });
});

describe("useStoriesView", () => {
  beforeEach(() => {
    live.url = at("");
    live.width = 0;
  });

  it("stays unknown until the container is measured, then keeps its first answer", () => {
    const choice = forUser("user_measures");

    expect(choice.current).toBeUndefined();

    live.width = STORIES_TIMELINE_MIN_WIDTH_PX + 200;

    expect(choice.current).toBe("timeline");

    live.width = 400;

    expect(choice.current).toBe("timeline");
  });

  it("opens narrow containers on the list", () => {
    live.width = 500;

    expect(forUser("user_narrow").current).toBe("list");
  });

  it("lets the URL win over a saved choice", () => {
    forUser("user_link").choose("list");
    live.url = at("?view=timeline");

    expect(forUser("user_link").current).toBe("timeline");
  });

  it("remembers a toggle per person and reports it once", () => {
    live.width = STORIES_TIMELINE_MIN_WIDTH_PX + 200;

    const choice = forUser("user_toggles");

    choice.choose("list");
    choice.choose("list");

    expect(choice.current).toBe("list");
    expect(forUser("user_toggles").current).toBe("list");
    expect(forUser("user_someone_else").current).toBe("timeline");
    expect(mocks.capture).toHaveBeenCalledExactlyOnceWith("stories_view_changed", {
      view: "list",
    });
    expect(mocks.goto).not.toHaveBeenCalled();
  });

  it("rewrites a view the URL carries so the toggle sticks", () => {
    live.url = at("?view=timeline&q=mobile");

    forUser("user_shared_link").choose("list");

    const [call] = mocks.goto.mock.calls;

    expect(mocks.goto).toHaveBeenCalledOnce();
    expect(String(call?.[0])).toBe("https://app.reintersect.com/stories?view=list&q=mobile");
    expect(call?.[1]).toEqual({ replaceState: true, noScroll: true, keepFocus: true });
  });

  it("ignores a damaged saved value", () => {
    localStorage.setItem(storiesViewStorageKey("user_broken"), JSON.stringify("board"));
    live.width = 500;

    expect(forUser("user_broken").current).toBe("list");
  });
});
