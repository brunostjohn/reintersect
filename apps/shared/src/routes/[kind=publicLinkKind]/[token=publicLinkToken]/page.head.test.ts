import type { PublicLinkPageState } from "$lib/publicLinks/types";
import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import { PUBLIC_LINK_THEME_COLOR } from "$lib/publicLinks/meta";
import { PUBLIC_LINK_STORY_FIXTURES } from "$lib/publicLinks/publicLinkStoryFixture";
import PublicLinkRouteHost from "./PublicLinkRouteHost.test.svelte";

const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const SHARE_ORIGIN = "https://shared.reintersect.com";

const page = vi.hoisted(() => ({
  url: new URL("https://shared.reintersect.com/post/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA"),
  params: { kind: "post", token: "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA" },
  state: {},
}));

vi.mock("$app/state", () => ({ page }));

const renderPage = (state: PublicLinkPageState) =>
  render(PublicLinkRouteHost, {
    props: {
      data: {
        state,
        shareOrigin: SHARE_ORIGIN,
        pagePath: `/post/${TOKEN}`,
        embedPath: `/embed/post/${TOKEN}`,
        oembedUrl: `${SHARE_ORIGIN}/oembed`,
        backendUrl: "https://api.reintersect.com",
      },
      params: { kind: "post", token: TOKEN },
    },
  });

const headOf = (state: PublicLinkPageState) => renderPage(state).head;

const themeColorsOf = (head: string) =>
  (head.match(/<meta\s[^>]*>/gu) ?? [])
    .filter((tag) => tag.includes('name="theme-color"'))
    .map((tag) => /content="([^"]*)"/u.exec(tag)?.[1]);

describe("public link page head", () => {
  it("names the theme colour once on a snapshot", () => {
    expect(themeColorsOf(headOf({ _tag: "Ready", link: PUBLIC_LINK_STORY_FIXTURES.post }))).toEqual(
      [PUBLIC_LINK_THEME_COLOR],
    );
  });

  it.each([
    { _tag: "Missing" },
    { _tag: "Unavailable", reason: "upstream" },
  ] satisfies PublicLinkPageState[])("names the theme colour once on the $_tag page", (state) => {
    expect(themeColorsOf(headOf(state))).toEqual([PUBLIC_LINK_THEME_COLOR]);
  });

  it("names the theme colour once on a passport", () => {
    expect(
      themeColorsOf(headOf({ _tag: "Ready", link: PUBLIC_LINK_STORY_FIXTURES.passport })),
    ).toEqual([PUBLIC_LINK_THEME_COLOR]);
  });
});

describe("public passport page on the server", () => {
  it("sends the invitation and attribution, and leaves the canvas stage to the browser", () => {
    const { body } = renderPage({ _tag: "Ready", link: PUBLIC_LINK_STORY_FIXTURES.passport });

    expect(body).toContain('data-testid="public-passport"');
    expect(body).toContain('data-testid="connect-viewer-conversion-banner"');
    expect(body).toContain(m.public_links_viewer_attribution());
    expect(body).not.toContain("<canvas");
    expect(body).not.toContain('data-testid="public-link-masthead"');
  });
});
