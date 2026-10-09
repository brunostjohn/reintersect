import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ErrorPage from "./+error.svelte";

const page = vi.hoisted(() => ({
  status: 404,
  url: new URL("https://shared.reintersect.com/"),
  params: {},
  error: null,
}));

vi.mock("$app/state", () => ({ page }));

const TOKEN = "q3Vb8Zp1-xY_4mT0wLr9sKc2dNe7hJa5uGf6iOo8PzE";

const renderError = (pathname: string, status: number) => {
  page.url = new URL(pathname, "https://shared.reintersect.com");
  page.status = status;

  return render(ErrorPage).body.replaceAll(/<!--[\s\S]*?-->/gu, "");
};

afterEach(() => {
  page.status = 404;
  page.url = new URL("https://shared.reintersect.com/");
});

describe("shared error page", () => {
  it("answers a malformed embed link with the card's own missing state", () => {
    const body = renderError("/embed/post/short", 404);

    expect(body).toContain("data-embed-card");
    expect(body).toContain(m.public_links_viewer_missing_title());
    expect(body).not.toMatch(/<h1[\s>]/u);
  });

  it("keeps a broken embed load inside the card", () => {
    const body = renderError(`/embed/chat/${TOKEN}`, 500);

    expect(body).toContain("data-embed-card");
    expect(body).toContain(m.public_links_viewer_failed_title());
    expect(body).not.toMatch(/<h1[\s>]/u);
  });

  it("gives a malformed page link the full-page missing state", () => {
    const body = renderError("/post/short", 404);

    expect(body).not.toContain("data-embed-card");
    expect(body).toMatch(/<h1[\s>]/u);
    expect(body).toContain(m.public_links_viewer_missing_title());
  });
});
